import { oneLine } from "./lesson.mjs";

function between(value, minimum, maximum, field) {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(field + "应在 " + minimum + " 至 " + maximum + " 之间。");
  }
  return value;
}

export function pressPlan(value) {
  if (!value || value.version !== 1) throw new Error("试压卡格式未知。");
  const stock = oneLine(value.stock, "用纸", 52);
  const machine = oneLine(value.machine, "出样设备", 52);
  const paper = {
    width: between(value.paper.width, 120, 297, "纸宽"),
    height: between(value.paper.height, 145, 420, "纸高"),
  };
  const rule = between(value.rule, 0.1, 3, "允许量尺误差");
  const bands = value.bands;
  if (!Array.isArray(bands) || bands.length < 2 || bands.length > 5) {
    throw new Error("选择两至五组净距。");
  }
  const gaps = bands.map(value => between(value, 0.5, 12, "试压净距"));
  for (let index = 1; index < gaps.length; index++) {
    if (gaps[index] <= gaps[index - 1]) throw new Error("试压净距须依次增大。");
  }
  if (paper.height < 94 + gaps.at(-1) + 18 * (gaps.length - 1)) {
    throw new Error("纸高不足以保留这些试压组之间的空白。");
  }
  return { version: 1, stock, machine, paper, rule, bands: gaps };
}

export function newTrial(plan, inspector) {
  return {
    version: 1,
    inspector: oneLine(inspector, "校阅人", 42),
    started: new Date().toISOString(),
    plan: pressPlan(plan),
    ruler: null, notes: {},
    concluded: null,
  };
}

function requireEditable(report) {
  if (report.concluded) throw new Error("已完成的试压记录不能修改。");
}

export function recordRuler(trial, horizontal, vertical) {
  requireEditable(trial);
  const h = between(horizontal, 25, 75, "横向实测");
  const v = between(vertical, 25, 75, "纵向实测");
  return { ...trial, ruler: { horizontal: h, vertical: v } };
}

const judgements = ["distinguish", "unclear", "broken"];
const types = ["line", "dots"];

export function observeCoupon(trial, gap, type, result, note) {
  requireEditable(trial);
  const config = trial.plan;
  if (!config.bands.includes(gap) || !types.includes(type) || !judgements.includes(result)) {
    throw new Error("选择已印出的试压组和触读结果。");
  }
  const value = { gap, type, result, note: oneLine(note, "触读备注", 140, result === "distinguish") };
  return { ...trial, notes: { ...trial.notes, [type + ":" + gap]: value } };
}

export function reviewTrial(trial) {
  const { ruler, notes, plan } = trial;
  const pending = [];
  const test = types.map(kind => {
    const rows = plan.bands.map(gap => {
      const entry = notes[kind + ":" + gap];
      if (!entry) pending.push({ type: kind, gap });
      return entry ?? { type: kind, gap, result: "missing", note: "" };
    });
    const usable = rows.filter(item => item.result === "distinguish").map(item => item.gap);
    const unreliable = rows.some((row, index) => row.result === "distinguish" &&
      rows.slice(index + 1).some(item => item.result === "unclear" || item.result === "broken"));
    return { rows, kind, minimum: usable.length ? Math.min(...usable) : null, unreliable };
  });
  const errors = ruler ? { horizontal: ruler.horizontal - 50, vertical: ruler.vertical - 50 } : null;
  const allowed = value => Math.abs(value) <= plan.rule + 1e-8;
  const scale = errors ? allowed(errors.horizontal) && allowed(errors.vertical) : false;
  return { test, pending, errors, scale, canConclude: ruler !== null && pending.length === 0 };
}

export function finishTrial(trial) {
  requireEditable(trial);
  if (!reviewTrial(trial).canConclude) throw new Error("先核对两把尺和每组试压结果。");
  return { ...trial, concluded: new Date().toISOString() };
}

export function validateTrial(raw) {
  if (!raw || raw.version !== 1) throw new Error("未知试压记录。");
  let trial = newTrial(raw.plan, raw.inspector);
  if (!Number.isFinite(Date.parse(raw.started))) throw new Error("试压时间不正确。");
  trial = { ...trial, started: raw.started };
  if (raw.ruler !== null) trial = recordRuler(trial, raw.ruler.horizontal, raw.ruler.vertical);
  if (!raw.notes || Array.isArray(raw.notes) || typeof raw.notes !== "object") {
    throw new Error("缺少试压条目。");
  }
  for (const [key, row] of Object.entries(raw.notes)) {
    if (key !== row.type + ":" + row.gap) throw new Error("试压条目身份有误。");
    trial = observeCoupon(trial, row.gap, row.type, row.result, row.note);
  }
  if (raw.concluded !== null) {
    if (!Number.isFinite(Date.parse(raw.concluded))) throw new Error("签收时间不正确。");
    trial = { ...finishTrial(trial), concluded: raw.concluded };
  }
  return trial;
}
