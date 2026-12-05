import { pressPlan } from "../model/press.mjs";

// Constants describe the physical print face in millimetres.
const radius = .75;
const baseline = 37;

function stroke(x, y, endX, endY, width, label) {
  return { kind: "line", x, y, endX, endY, width, label };
}

function dot(x, y, label) {
  return { kind: "dot", x, y, radius, label };
}

function ticks(left, top) {
  const parts = [
    stroke(left, top, left + 50, top, .32, "横尺"),
    stroke(left, top, left, top + 50, .32, "纵尺"),
  ];
  for (let n = 0; n <= 50; n += 5) {
    const size = n % 10 === 0 ? 3 : 1.5;
    parts.push(stroke(left + n, top, left + n, top - size, .32, "横刻度"));
    parts.push(stroke(left, top + n, left - size, top + n, .32, "纵刻度"));
  }
  return parts;
}

function netLines(from, y, length, spacing) {
  const separation = spacing + 1.2;
  return [
    stroke(from, y, from + length, y, 1.2, "试压凸线一"),
    stroke(from, y + separation, from + length, y + separation, 1.2, "试压凸线二"),
  ];
}

function dots(from, y, width, spacing) {
  const separation = spacing + radius * 2;
  const cycle = Math.max(7, separation + 3);
  const result = [];
  for (let x = from; x + separation < from + width; x += cycle) {
    result.push(dot(x, y, "试压凸点"), dot(x + separation, y, "试压凸点"));
  }
  return result;
}

export function coupon(raw) {
  const plan = pressPlan(raw);
  const { width, height } = plan.paper;
  const length = Math.min(55, width / 2 - 14);
  const step = (height - 94 - plan.bands.at(-1)) / (plan.bands.length - 1);
  const groups = plan.bands.map((gap, index) => {
    const top = baseline + 45 + index * step;
    return { gap, top, bars: netLines(12, top, length, gap), dots: dots(width / 2 + 8, top + 3, length, gap) };
  });
  return { plan, metric: ticks(14, 20), groups };
}
