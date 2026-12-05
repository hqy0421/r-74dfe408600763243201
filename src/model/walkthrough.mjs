import { formatCells, SHAPE_LABELS, validate } from "./document.mjs";
import { oneLine } from "./lesson.mjs";

export const GUIDE_LIMIT = 24;

function require(ok, message) {
  if (!ok) throw new Error(message);
}

function sequenceLength(points) {
  return points.slice(1).reduce((sum, point, index) => {
    const before = points[index];
    return sum + Math.hypot(point.x - before.x, point.y - before.y);
  }, 0);
}

export function teachingFacts(doc, object) {
  if (object.kind === "braille") {
    return { text: object.cells.length + " 个盲文方 · 点号 " + formatCells(object.cells), kind: "盲文" };
  }
  if (object.kind === "symbol") {
    const legend = doc.legend.find(row => row.shape === object.shape);
    const meaning = legend ? " · 图例 " + legend.label + " · 点号 " + formatCells(legend.cells) : " · 未设图例";
    return { text: SHAPE_LABELS[object.shape] + " · " + object.size + " mm" + meaning, kind: "触符" };
  }
  return {
    text: (object.pattern === "solid" ? "实凸线" : "断续凸线") + " · " + object.points.length + " 个折点 · 全长 " +
      sequenceLength(object.points).toFixed(1) + " mm · 宽 " + object.width + " mm",
    kind: "凸线",
  };
}

export function createGuide(doc) {
  const source = validate(doc);
  return { version: 1, page: source.title, steps: [] };
}

export function validateGuide(draft, doc) {
  validate(doc);
  require(draft?.version === 1 && draft.page === doc.title, "讲解单属于另一张触读页。");
  require(Array.isArray(draft.steps) && draft.steps.length <= GUIDE_LIMIT, "讲解单步数超限。");
  const used = new Set();
  const steps = draft.steps.map(item => {
    const object = doc.objects.find(value => value.id === item.object);
    require(object && !used.has(item.object), "讲解单中的图元缺失，或重复出现。");
    used.add(item.object);
    return { object: object.id, name: oneLine(item.name, "步骤名称", 70),
      instruction: oneLine(item.instruction, "讲解提示", 200, true) };
  });
  return { version: 1, page: doc.title, steps };
}

export function updateGuide(draft, doc, step) {
  const clean = validateGuide(draft, doc);
  const found = clean.steps.findIndex(entry => entry.object === step.object);
  if (found < 0) clean.steps.push(step);
  else clean.steps[found] = step;
  return validateGuide(clean, doc);
}

export function reorderGuide(draft, doc, selected, offset) {
  const clean = validateGuide(draft, doc);
  const index = clean.steps.findIndex(item => item.object === selected);
  require((offset === 1 || offset === -1) && index >= 0, "请选择要调整的步骤。");
  const target = index + offset;
  if (0 <= target && target < clean.steps.length) {
    const [picked] = clean.steps.splice(index, 1);
    clean.steps.splice(target, 0, picked);
  }
  return clean;
}

export function itemsFor(draft, doc) {
  const index = new Map(doc.objects.map(object => [object.id, object]));
  return validateGuide(draft, doc).steps.map(item => ({ ...item, ...teachingFacts(doc, index.get(item.object)) }));
}
