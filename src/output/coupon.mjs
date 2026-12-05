import { coupon } from "../geometry/coupon.mjs";
import { reviewTrial, validateTrial } from "../model/press.mjs";
import { escapeText } from "./svg.mjs";

const short = value => Number(value.toFixed(4));
const text = (x, y, value) => '<text x="' + short(x) + '" y="' + short(y) +
  '" fill="#40544b" font-size="3.3">' + escapeText(value) + "</text>";

function mark(item) {
  const { x, y } = item;
  if (item.kind === "dot") {
    return '<circle cx="' + short(x) + '" cy="' + short(y) + '" r="' + short(item.radius) + '"/>';
  }
  return '<line x1="' + short(x) + '" y1="' + short(y) + '" x2="' + short(item.endX) +
    '" y2="' + short(item.endY) + '" stroke-width="' + short(item.width) + '"/>';
}

export function couponSvg(raw, labels = false) {
  const card = coupon(raw);
  const { width, height } = card.plan.paper;
  const w = short(width);
  const h = short(height);
  const guides = labels ? [
    '<rect width="100%" height="100%" fill="#fff"/>',
    text(10, 9, card.plan.stock + " · " + card.plan.machine),
    text(35, 17, "横向 50 mm"),
    text(18, 55, "纵向 50 mm"),
    text(12, 77, "成对凸线"),
    text(width / 2 + 8, 77, "成对凸点"),
    ...card.groups.map(row => text(12, row.top - 3.5, row.gap + " mm")),
  ].join("") : "";
  const lines = [...card.metric, ...card.groups.flatMap(row => [...row.bars, ...row.dots])];
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + 'mm" height="' + h +
    'mm" viewBox="0 0 ' + w + " " + h + '"><title>试压和量尺卡</title>' + guides +
    '<g fill="#1c2522" stroke="#1c2522" stroke-linecap="round">' + lines.map(mark).join("") + "</g></svg>";
}

const names = { line: "凸线", dots: "凸点", distinguish: "能分开", unclear: "粘连", broken: "压凸不全", missing: "待测" };

function cell(value) {
  const data = typeof value === "string" && /^[=+@-]/u.test(value) ? "'" + value : value;
  return typeof data === "number" ? String(data) : '"' + String(data ?? "").replaceAll('"', '""') + '"';
}

export function couponReport(raw) {
  const trial = validateTrial(raw);
  const report = reviewTrial(trial);
  const head = ["纸材", "设备", "校阅人", "横尺 mm", "纵尺 mm", "类型", "净距 mm", "结果", "备注", "确认时间"];
  const test = report.test.flatMap(group => group.rows.map(row => [
    trial.plan.stock, trial.plan.machine, trial.inspector, trial.ruler?.horizontal, trial.ruler?.vertical,
    names[row.type], row.gap, names[row.result], row.note, trial.concluded,
  ]));
  return "\uFEFF" + [head, ...test].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
