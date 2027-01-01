// Content pictures are made light before they are stored: saved as WebP, never made bigger, never cropped, and
// see-through parts stay see-through. When that would not save much (or the browser cannot write WebP) the picture is
// kept exactly as chosen. Logos, app icons and certificate art are NOT passed through here.

const QUALITY = 0.9;              // high, so small writing inside a poster stays sharp
export const LIGHT_MAX_SIDE = 2000;
const MIN_SAVING = 0.15;

export function lightSize(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Only PNG and JPEG: a GIF moves, an SVG is already small and a WebP is already light. */
export function canLighten(type: string): boolean {
  return /^image\/(png|jpe?g)$/i.test(type);
}

export function worthKeeping(originalBytes: number, lightBytes: number): boolean {
  return lightBytes > 0 && lightBytes <= originalBytes * (1 - MIN_SAVING);
}

export function lightName(name: string): string {
  return `${name.replace(/\.[^.]*$/, '') || 'picture'}.webp`;
}

export async function lightPicture(file: File, maxSide = LIGHT_MAX_SIDE): Promise<File> {
  if (!canLighten(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const size = lightSize(bmp.width, bmp.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) { bmp.close(); return file; }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, size.width, size.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', QUALITY));
    // a browser that cannot write WebP hands back a PNG instead: keep the original then
    if (!blob || blob.type !== 'image/webp' || !worthKeeping(file.size, blob.size)) return file;
    return new File([blob], lightName(file.name), { type: 'image/webp' });
  } catch {
    return file;
  }
}
