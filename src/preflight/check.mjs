const EPSILON = 1e-7;

function dot(a, b) { return a.x * b.x + a.y * b.y; }
function subtract(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
function determinant(a, b) { return a.x * b.y - a.y * b.x; }

export function pointSegmentDistance(p, a, b) {
  const v = subtract(b, a);
  const delta = subtract(p, a);
  const length2 = dot(v, v);
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, dot(delta, v) / length2));
  return Math.hypot(delta.x - t * v.x, delta.y - t * v.y);
}

export function clearance(first, second) {
  const { a, b } = first;
  const { a: c, b: d } = second;
  const ab = subtract(b, a);
  const cd = subtract(d, c);
  const det = determinant(ab, cd);
  if (det !== 0) {
    const ac = subtract(c, a);
    const t = determinant(ac, cd) / det;
    const u = determinant(ac, ab) / det;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return -first.radius - second.radius;
  }
  const raw = Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
  return raw - first.radius - second.radius;
}

function separated(a, b, gap) {
  return a.right + gap <= b.left || b.right + gap <= a.left
    || a.bottom + gap <= b.top || b.bottom + gap <= a.top;
}

function inkBounds({ a, b, radius }) {
  return {
    left: Math.min(a.x, b.x) - radius,
    right: Math.max(a.x, b.x) + radius,
    top: Math.min(a.y, b.y) - radius,
    bottom: Math.max(a.y, b.y) + radius
  };
}

function gapBetween(a, b, gap) {
  let minGap = gap;
  for (const one of a) {
    for (const two of b) {
      if (!separated(one.box, two.box, minGap)) {
        minGap = Math.min(minGap, Math.max(0, clearance(one.mark, two.mark)));
        if (minGap < EPSILON) return 0;
      }
    }
  }
  return minGap;
}

export function inspectPage(doc, scene) {
  const { width, height, margin } = scene.paper;
  const issues = [];
  for (const group of scene.groups) {
    if (!group.bounds) {
      issues.push({ code: "empty", ids: [group.id], message: group.name + "没有凸点。" });
      continue;
    }
    const { left, right, top, bottom } = group.bounds;
    if (Math.min(left, top) + EPSILON < margin || right - EPSILON > width - margin || bottom - EPSILON > height - margin) {
      issues.push({ code: "margin", ids: [group.id], message: group.name + "伸入页边留白。" });
    }
  }
  const registered = new Set(doc.legend.map(entry => entry.shape));
  for (const object of doc.objects) {
    if (object.kind === "symbol" && !registered.has(object.shape))
      issues.push({ code: "legend", ids: [object.id], message: object.name + "缺少对应图例。" });
  }

  const groups = scene.groups.filter(group => group.bounds)
    .map(group => ({ ...group, marks: group.ink.map(mark => ({ mark, box: inkBounds(mark) })) }));
  const gap = doc.rules.gap;
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j];
      if (separated(a.bounds, b.bounds, gap)) continue;
      const distance = gapBetween(a.marks, b.marks, gap);
      if (distance + EPSILON < gap) {
        issues.push({ code: "gap", ids: [a.id, b.id], distance,
          message: a.name + "与" + b.name + "净距 " + distance.toFixed(2) + " 毫米，需至少 " + gap + " 毫米。" });
      }
    }
  }
  return issues;
}
