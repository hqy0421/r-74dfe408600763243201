import { validate } from "./document.mjs";

export const PAGE_LIMIT = 16;
const rowKey = /^[a-zA-Z0-9_-]{1,48}$/;

export function lessonId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), number =>
    number.toString(16).padStart(2, "0")).join("");
}

function require(condition, message) {
  if (!condition) throw new Error(message);
}

export function oneLine(value, label, limit, optional = false) {
  require(typeof value === "string" && !/[\u0000-\u001f\u007f]/u.test(value), label + "需在同一行填写。");
  const clean = value.trim();
  require((optional || clean.length > 0) && clean.length <= limit, label + "最多 " + limit + " 字。");
  return clean;
}

export function newLesson({ title, topic = "", minutes, teacher = "", note = "" }) {
  require(Number.isInteger(minutes) && minutes >= 5 && minutes <= 120, "课时须为 5 至 120 分钟的整数。");
  return {
    version: 1,
    title: oneLine(title, "课题", 72),
    topic: oneLine(topic, "主题", 36, true),
    teacher: oneLine(teacher, "制版教师", 36, true),
    minutes,
    note: oneLine(note, "课前准备", 180, true),
    pages: [],
  };
}

export function validateLesson(raw) {
  require(raw?.version === 1, "未知教材工作夹格式。");
  const lesson = newLesson(raw);
  require(Array.isArray(raw.pages) && raw.pages.length <= PAGE_LIMIT, "工作夹页数超限。");
  const identities = new Set();
  for (const item of raw.pages) {
    require(item && typeof item.id === "string" && rowKey.test(item.id) && !identities.has(item.id), "触读页身份无效。");
    const page = validate(item.document);
    const label = oneLine(item.label, "页标签", 60);
    const summary = oneLine(item.summary, "课中提示", 180, true);
    lesson.pages.push({ id: item.id, label, summary, document: structuredClone(page) });
    identities.add(item.id);
  }
  return lesson;
}

export function savePage(lesson, id, label, summary, document) {
  const clean = validateLesson(lesson);
  const position = clean.pages.findIndex(item => item.id === id);
  const next = { id, label, summary, document };
  if (position < 0) clean.pages.push(next);
  else clean.pages[position] = next;
  return validateLesson(clean);
}

export function removePage(lesson, id) {
  const clean = validateLesson(lesson);
  const remaining = clean.pages.filter(item => item.id !== id);
  require(remaining.length !== clean.pages.length, "找不到要移出的页面。");
  return { ...clean, pages: remaining };
}

export function movePage(lesson, id, offset) {
  const clean = validateLesson(lesson);
  require(offset === -1 || offset === 1, "每次移动一页。");
  const source = clean.pages.findIndex(item => item.id === id);
  require(source >= 0, "找不到要移动的页面。");
  const target = source + offset;
  if (target < 0 || target >= clean.pages.length) return clean;
  const [page] = clean.pages.splice(source, 1);
  clean.pages.splice(target, 0, page);
  return clean;
}
