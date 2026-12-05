export const SHAPES = ["ring", "triangle", "cross", "square"];
export const SHAPE_LABELS = { ring: "圆环", triangle: "三角", cross: "十字", square: "方框" };
export const LIMITS = { objects: 150, cells: 40, vertices: 24 };
export const DOTS = { diameter: 1.5, pitch: 2.5, advance: 6 };

export function validate(doc) {
  const fail = message => { throw new Error(message); };
  const number = (value, lo, hi) => Number.isFinite(value) && value >= lo && value <= hi;
  const label = value => typeof value === "string" && value.trim().length > 0 && value.length <= 80
    && !/[\u0000-\u001f]/u.test(value);
  const cells = value => Array.isArray(value) && value.length >= 1 && value.length <= LIMITS.cells
    && Array.from(value).every(mask => Number.isInteger(mask) && mask >= 0 && mask <= 63);
  const position = value => number(value, -1000, 1000);
  if (doc?.version !== 1 || !label(doc.title)) fail("工作稿版本或标题无效。");
  const { paper, rules, objects, legend } = doc;
  if (!number(paper?.width, 60, 297) || !number(paper?.height, 60, 420)
      || !number(paper?.margin, 2, Math.min(paper.width, paper.height) / 4)) fail("纸张尺寸或页边无效。");
  if (!number(rules?.gap, 0.5, 15)) fail("净距须为 0.5 至 15 毫米。");
  if (!Array.isArray(objects) || objects.length > LIMITS.objects) fail("图元数量超限。");
  const ids = new Set();
  for (const object of objects) {
    if (!object || !/^[a-zA-Z0-9_-]{1,48}$/u.test(object.id ?? "") || typeof object.id !== "string"
        || ids.has(object.id) || !label(object.name)) fail("图元身份或名称无效。");
    ids.add(object.id);
    if (object.kind === "braille") {
      if (!position(object.x) || !position(object.y) || !cells(object.cells)) fail("盲文单元或位置无效。");
    } else if (object.kind === "line") {
      if (!number(object.width, 0.6, 4) || !["solid", "dashed"].includes(object.pattern)
          || !Array.isArray(object.points) || object.points.length < 2 || object.points.length > LIMITS.vertices
          || !Array.from(object.points).every(point => position(point?.x) && position(point?.y))) fail("凸线宽度、线型或折点无效。");
      if (object.points.some((point, i) => {
        const next = object.points[i + 1];
        return next && Math.hypot(point.x - next.x, point.y - next.y) < 0.5;
      })) fail("相邻折点须至少相隔 0.5 毫米。");
    } else if (object.kind === "symbol") {
      if (!position(object.x) || !position(object.y) || !SHAPES.includes(object.shape)
          || !number(object.size, 4, 32)) fail("触符形状、尺寸或位置无效。");
    } else fail("未知图元类型。");
  }
  const seen = new Set();
  if (!Array.isArray(legend) || legend.length > SHAPES.length) fail("图例数量无效。");
  for (const entry of legend) {
    if (!SHAPES.includes(entry?.shape) || seen.has(entry.shape) || !label(entry.label) || !cells(entry.cells))
      fail("图例形状、名称或盲文无效，同一触符只用一个条目。");
    seen.add(entry.shape);
  }
  return doc;
}

export function replaceObject(doc, id, replacement) {
  if (!doc.objects.some(object => object.id === id)) throw new Error("找不到图元。");
  const objects = doc.objects.flatMap(object => object.id !== id ? [object] : replacement ? [replacement] : []);
  return validate({ ...doc, objects });
}

export function translate(object, dx, dy) {
  const move = point => ({
    x: Math.round((point.x + dx) * 100) / 100,
    y: Math.round((point.y + dy) * 100) / 100
  });
  if (object.kind === "line") return { ...object, points: object.points.map(move) };
  return { ...object, ...move(object) };
}

export function parseCells(text) {
  return text.trim().split(/\s+/u).map(cell => {
    if (cell === "0") return 0;
    if (!/^[1-6]+$/u.test(cell) || new Set(cell).size !== cell.length)
      throw new Error("每个单元请填不重复的点号 1–6，空单元填 0。");
    return [...cell].reduce((mask, digit) => mask | (1 << (Number(digit) - 1)), 0);
  });
}

export function formatCells(cells) {
  return cells.map(mask => Array.from({ length: 6 }, (_, i) => mask & (1 << i) ? i + 1 : "")
    .join("") || "0").join(" ");
}
