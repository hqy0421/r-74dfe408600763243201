import { clearance } from "../preflight/check.mjs";
import { buildScene } from "./scene.mjs";

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

function at(point, direction, amount) {
  return { x: point.x + direction.x * amount, y: point.y + direction.y * amount };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function project(point, from, end) {
  const axis = sub(end, from);
  const size = dot(axis, axis);
  const amount = size ? Math.min(1, Math.max(0, dot(sub(point, from), axis) / size)) : 0;
  return at(from, axis, amount);
}

function centers(one, other) {
  const { a, b } = one;
  const { a: c, b: d } = other;
  const first = sub(b, a);
  const second = sub(d, c);
  const det = cross(first, second);
  if (det !== 0) {
    const offset = sub(c, a);
    const t = cross(offset, second) / det;
    const u = cross(offset, first) / det;
    if (0 <= t && t <= 1 && 0 <= u && u <= 1) {
      const boundary = at(a, first, t);
      return [boundary, boundary];
    }
  }
  const choices = [[a, project(a, c, d)], [b, project(b, c, d)],
    [project(c, a, b), c], [project(d, a, b), d]];
  return choices.reduce((nearest, next) =>
    distance(...next) < distance(...nearest) ? next : nearest);
}

function nearestInk(a, b) {
  let nearest = null;
  for (const one of a.ink) {
    for (const two of b.ink) {
      const gap = clearance(one, two);
      if (nearest === null || gap < nearest.gap) nearest = { one, two, gap };
    }
  }
  if (!nearest) throw new Error("所选图元没有可测量的凸痕。");
  return nearest;
}

function contacts(one, two) {
  const [left, right] = centers(one, two);
  const span = distance(left, right);
  if (!span) return [left, right];
  const direction = sub(right, left);
  return [at(left, direction, Math.min(1, one.radius / span)),
    at(right, direction, -Math.min(1, two.radius / span))];
}

export function measureGroups(doc, first, second) {
  const scene = buildScene(doc);
  const a = scene.groups.find(group => group.id === first);
  const b = scene.groups.find(group => group.id === second);
  if (!a?.bounds || !b?.bounds || a === b) throw new Error("请选择两个有凸痕的不同图元。");
  const match = nearestInk(a, b);
  return {
    a: { id: a.id, name: a.name, bounds: a.bounds },
    b: { id: b.id, name: b.name, bounds: b.bounds },
    required: doc.rules.gap,
    gap: match.gap,
    separated: match.gap >= doc.rules.gap - 1e-7,
    sample: contacts(match.one, match.two),
    scene,
  };
}

export function margins(group, page) {
  if (!group.bounds) return null;
  const { width, height } = page;
  const { left, top, right, bottom } = group.bounds;
  return { left, top, right: width - right, bottom: height - bottom,
    spanX: right - left, spanY: bottom - top };
}
