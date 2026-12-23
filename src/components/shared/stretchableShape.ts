/** A drawn shape is a small inline SVG. Without this attribute it would only grow evenly; with it, it can be made thin, long or fat. */
export function stretchableShape(src: string): string {
  const prefix = 'data:image/svg+xml,';
  if (!src.startsWith(prefix)) return src;
  const svg = decodeURIComponent(src.slice(prefix.length));
  if (/preserveAspectRatio=/.test(svg)) return src;
  return prefix + encodeURIComponent(svg.replace('<svg ', '<svg preserveAspectRatio="none" '));
}
