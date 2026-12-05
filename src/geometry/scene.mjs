import { ANCHORS, anchorPoint, DOTS, symbolEdge } from "../model/document.mjs";

const point = (x, y) => ({ x, y });
const capsule = (a, b, radius) => ({ a, b, radius });

export function braille(cells, x, y) {
  const ink = [];
  for (const [index, mask] of cells.entries()) {
    for (let bit = 0; bit < 6; bit++) {
      if (!(mask & (1 << bit))) continue;
      const centre = point(x + index * DOTS.advance + Math.floor(bit / 3) * DOTS.pitch, y + (bit % 3) * DOTS.pitch);
      ink.push(capsule(centre, centre, DOTS.diameter / 2));
    }
  }
  return ink;
}

function lineInk({ points, width, pattern }) {
  const radius = width / 2;
  const ink = [];
  const on = 4;
  const period = 8;
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (pattern === "solid") {
      ink.push(capsule(a, b, radius));
      continue;
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const at = distance => point(a.x + (b.x - a.x) * distance / length, a.y + (b.y - a.y) * distance / length);
    for (let start = Math.floor(travelled / period) * period; start < travelled + length; start += period) {
      const left = Math.max(start - travelled, 0);
      const right = Math.min(start + on - travelled, length);
      if (right > left) ink.push(capsule(at(left), at(right), radius));
    }
    travelled += length;
  }
  return ink;
}

function symbolInk(shape, x, y, size) {
  const edge = symbolEdge(size);
  if (shape === "cross") {
    return [capsule(point(x - edge, y), point(x + edge, y), 0.65),
      capsule(point(x, y - edge), point(x, y + edge), 0.65)];
  }
  const xs = shape === "triangle" ? [[0, -1], [1, 0.85], [-1, 0.85]]
    : shape === "square" ? [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      : Array.from({ length: 24 }, (_, i) => [Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12)]);
  const outline = xs.map(([dx, dy]) => point(x + dx * edge, y + dy * edge));
  return outline.map((p, i) => capsule(p, outline[(i + 1) % outline.length], 0.65));
}

export function bounds(ink) {
  if (!ink.length) return null;
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const { a, b, radius } of ink) {
    box.left = Math.min(box.left, a.x - radius, b.x - radius);
    box.right = Math.max(box.right, a.x + radius, b.x + radius);
    box.top = Math.min(box.top, a.y - radius, b.y - radius);
    box.bottom = Math.max(box.bottom, a.y + radius, b.y + radius);
  }
  return box;
}

function group(id, name, kind, ink, placement) {
  return { id, name, kind, ink, bounds: bounds(ink), placement };
}

export function buildScene(doc) {
  const groups = doc.objects.map(object => {
    const { id, name, kind, x, y } = object;
    if (kind === "line") {
      const bindEnds = [];
      if (object.binds?.start) bindEnds.push(object.points[0]);
      if (object.binds?.end) bindEnds.push(object.points[object.points.length - 1]);
      return { ...group(id, name, kind, lineInk(object), object.points[0]), bindEnds };
    }
    const ink = kind === "braille" ? braille(object.cells, x, y) : symbolInk(object.shape, x, y, object.size);
    const built = group(id, name, kind, ink, point(x, y));
    if (kind === "symbol") {
      built.anchors = Object.keys(ANCHORS[object.shape]).map(key =>
        ({ key, ...anchorPoint(object.shape, x, y, object.size, key) }));
    }
    return built;
  });
  const { height, margin } = doc.paper;
  const captions = [];
  for (const [index, entry] of doc.legend.entries()) {
    const y = height - margin - 6 - (doc.legend.length - index - 1) * 12;
    const x = margin + 5;
    const id = "legend:" + entry.shape;
    groups.push(group(id + ":symbol", entry.label + "图例触符", "legend-symbol", symbolInk(entry.shape, x, y, 7), point(x, y)));
    groups.push(group(id + ":braille", entry.label + "图例盲文", "legend-braille",
      braille(entry.cells, x + 12, y - 2.5), point(x + 12, y)));
    captions.push({ x: x + 9, y: y - 4.3, label: entry.label });
  }
  return { paper: doc.paper, groups, captions };
}
