// Pictures with a see-through background must stay PNG (or WebP): saved as JPEG the see-through part turns black.

export function hasTransparency(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

export function canvasHasTransparency(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  return !!ctx && hasTransparency(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}

/** A pasted or dropped picture, made small enough to store without changing its shape or losing its transparency. */
export async function shrinkPicture(file: File, maxSide = 1600): Promise<File> {
  if (/gif|svg/i.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const png = canvasHasTransparency(canvas);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, png ? 'image/png' : 'image/jpeg', 0.86));
    if (!blob || (scale === 1 && file.size <= blob.size)) return file;
    return new File([blob], `pasted-${Date.now()}.${png ? 'png' : 'jpg'}`, { type: blob.type });
  } catch {
    return file;
  }
}
