import { lessonId, validateLesson } from "../model/lesson.mjs";

const KEY = "fairtouch.lessons.v1";
const LIMIT = 12;
const STORAGE_LIMIT = 2_400_000;
const FILE_LIMIT = 1_900_000;

function validDate(date) {
  return typeof date === "string" && Number.isFinite(Date.parse(date));
}

export function encodeLesson(lesson) {
  return JSON.stringify(validateLesson(lesson), null, 2) + "\n";
}

export function decodeLesson(text) {
  if (typeof text !== "string" || text.length > FILE_LIMIT) throw new Error("教材工作夹文件太大。");
  return validateLesson(JSON.parse(text.replace(/^\uFEFF/u, "")));
}

export function lessonShelf(storage) {
  function read() {
    const data = storage.getItem(KEY);
    if (data === null) return [];
    if (data.length > STORAGE_LIMIT) throw new Error("本机教材架超过存储上限。");
    const document = JSON.parse(data);
    if (document?.version !== 1 || !Array.isArray(document.entries) || document.entries.length > LIMIT) {
      throw new Error("本机教材架不可读取。");
    }
    const seen = new Set();
    return document.entries.map(row => {
      if (typeof row.id !== "string" || !/^[a-z0-9-]{1,48}$/u.test(row.id) ||
        seen.has(row.id) || !validDate(row.updated) || !Number.isInteger(row.revision) || row.revision <= 0) {
        throw new Error("教材架条目缺少有效的登记信息。");
      }
      seen.add(row.id);
      return { id: row.id, updated: row.updated, revision: row.revision, lesson: validateLesson(row.lesson) };
    });
  }

  function write(entries) {
    if (entries.length > LIMIT) throw new Error("本机最多放 12 份教材，请先导出并移出一份。");
    const content = JSON.stringify({ version: 1, entries });
    if (content.length > STORAGE_LIMIT) throw new Error("本机教材架空间不足，请先导出并移出旧工作夹。");
    storage.setItem(KEY, content);
  }

  return {
    list() {
      return read().sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id));
    },
    save(lesson, item) {
      const checked = validateLesson(lesson);
      const entries = read();
      const index = item ? entries.findIndex(entry => entry.id === item.id) : -1;
      if (item && (index < 0 || entries[index].revision !== item.revision)) {
        throw new Error("另一页已经改动教材，请重新打开再继续。");
      }
      const next = {
        id: item?.id ?? lessonId(),
        revision: (item?.revision ?? 0) + 1,
        updated: new Date().toISOString(), lesson: checked,
      };
      if (index < 0) entries.push(next);
      else entries[index] = next;
      write(entries);
      return next;
    },
    remove(item) {
      const entries = read();
      const index = entries.findIndex(entry => entry.id === item.id && entry.revision === item.revision);
      if (index < 0) throw new Error("教材已经改动，请重新打开再移出。");
      entries.splice(index, 1);
      write(entries);
    },
  };
}
