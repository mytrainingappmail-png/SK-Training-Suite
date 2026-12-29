import jsPDF from "jspdf";
// The "-pro" fork, not plain html2canvas: this app's Tailwind v4 stylesheet
// uses oklch() for its color palette, which plain html2canvas can't parse
// (throws "unsupported color function" and aborts capture) — the fork adds
// support for oklch/lab/color-mix, otherwise a drop-in-identical API.
import html2canvas from "html2canvas-pro";

// Renders a DOM node (the script reader's content area, watermark and
// all) to a canvas and slices it across as many A4 pages as needed —
// the standard html2canvas+jsPDF recipe. No prior PDF precedent existed
// in this codebase (everything else uses window.print() or isn't a real
// PDF at all — see the SVG-certificate export), so this is the first.
// The capture cannot cut shapes out (CSS clip-path), so for the PDF the cut shapes of a diagram are redrawn as SVG.
function redrawCutShapes(original: HTMLElement, clone: HTMLElement) {
  const copies = clone.querySelectorAll<HTMLElement>("[data-shape]");
  original.querySelectorAll<HTMLElement>("[data-shape]").forEach((shape, i) => {
    const paint = getComputedStyle(shape, "::before");
    const cut = paint.clipPath.match(/^polygon\((.*)\)$/);
    const copy = copies[i];
    if (!cut || !copy) return;
    const svg = clone.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
    const { offsetWidth: w, offsetHeight: h } = shape;
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.cssText = "position:absolute;left:0;top:0";
    const points = cut[1].split(",").map((p) => p.trim().split(/\s+/).map((v, j) => (v.endsWith("%") ? parseFloat(v) : (parseFloat(v) / (j ? h : w)) * 100)).join(",")).join(" ");
    const polygon = clone.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "polygon");
    polygon.setAttribute("points", points);
    polygon.setAttribute("fill", shape.style.getPropertyValue("--sh"));
    polygon.setAttribute("fill-opacity", paint.opacity);
    svg.appendChild(polygon);
    copy.style.setProperty("--sh", "transparent");
    copy.insertBefore(svg, copy.firstChild);
  });
}

export function captureForPdf(element: HTMLElement): Promise<HTMLCanvasElement> {
  return html2canvas(element, { scale: 2, useCORS: true, backgroundColor: "#ffffff", onclone: (_doc: Document, clone: HTMLElement) => { writeVideoAddresses(clone); return redrawCutShapes(element, clone); } });
}

/** A PDF cannot play a video, so each player is written as its address. */
function writeVideoAddresses(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.video-link-player').forEach((box) => {
    const line = box.ownerDocument.createElement('p');
    line.textContent = `▶ Video: ${box.getAttribute('data-video-url') ?? ''}`;
    line.style.wordBreak = 'break-all';
    box.replaceWith(line);
  });
}

export async function exportElementAsPdf(element: HTMLElement, filename: string): Promise<void> {
  const canvas = await captureForPdf(element);

  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  const imgWidth = pageWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;

  const imgData = canvas.toDataURL("image/png");

  let heightLeft = imgHeight;
  let position = 0;

  pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
  heightLeft -= pageHeight;

  while (heightLeft > 0) {
    position -= pageHeight;
    pdf.addPage();
    pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;
  }

  pdf.save(filename);
}
