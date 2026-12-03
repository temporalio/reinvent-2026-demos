export type FaceBox = [number, number, number, number];

export function validFaceBoxes(value: unknown): FaceBox[] {
  if (!Array.isArray(value)) return [];
  return value.filter((box): box is FaceBox => Array.isArray(box) && box.length === 4 &&
    box.every((v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) &&
    box[0] < box[2] && box[1] < box[3]);
}

export function selectedFaceBoxes(boxes: FaceBox[], selected: Set<number>): FaceBox[] {
  return boxes.filter((_, index) => selected.has(index));
}

/** Build a single reference image from only the face rectangles the visitor chose. */
export function createFaceReference(image: HTMLImageElement, boxes: FaceBox[], selected: Set<number>, canvas: HTMLCanvasElement = document.createElement('canvas')): string {
  const faces = selectedFaceBoxes(boxes, selected);
  if (!faces.length) throw new Error('Select at least one face.');
  const cell = 256;
  const columns = Math.min(8, Math.ceil(Math.sqrt(faces.length)));
  const rows = Math.ceil(faces.length / columns);
  canvas.width = columns * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare the selected faces.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  faces.forEach(([x0, y0, x1, y1], index) => {
    const sx = x0 * image.naturalWidth, sy = y0 * image.naturalHeight;
    const sw = (x1 - x0) * image.naturalWidth, sh = (y1 - y0) * image.naturalHeight;
    const scale = Math.min(cell / sw, cell / sh);
    const w = sw * scale, h = sh * scale;
    const dx = (index % columns) * cell + (cell - w) / 2;
    const dy = Math.floor(index / columns) * cell + (cell - h) / 2;
    ctx.drawImage(image, sx, sy, sw, sh, dx, dy, w, h);
    boxes.forEach(([ox0, oy0, ox1, oy1], other) => {
      if (selected.has(other)) return;
      const left = Math.max(x0, ox0), top = Math.max(y0, oy0);
      const right = Math.min(x1, ox1), bottom = Math.min(y1, oy1);
      if (left < right && top < bottom) {
        ctx.fillRect(dx + (left - x0) * image.naturalWidth * scale,
          dy + (top - y0) * image.naturalHeight * scale,
          (right - left) * image.naturalWidth * scale, (bottom - top) * image.naturalHeight * scale);
      }
    });
  });
  return canvas.toDataURL('image/jpeg', .9);
}

/** Select faces at least 30% as large as the largest detected face. */
export function prominentFaceIndexes(boxes: FaceBox[], directions: string[] = []): Set<number> {
  const areas = boxes.map(([x0, y0, x1, y1]) => (x1 - x0) * (y1 - y0));
  const largest = Math.max(0, ...areas);
  const prominent = areas.flatMap((area, index) => largest > 0 && area >= largest * .3 ? [index] : []);
  const facing = prominent.filter(index => directions[index] === 'toward');
  return new Set(facing.length ? facing : prominent);
}
