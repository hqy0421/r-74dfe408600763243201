import { validate } from "../model/document.mjs";

export const DRAFT_KEY = "fairtouch.draft.v1";
const MAX_FILE_CHARS = 500_000;

export function encodeDraft(doc) {
  return JSON.stringify(validate(doc), null, 2) + "\n";
}

export function decodeDraft(text) {
  if (text.length > MAX_FILE_CHARS) throw new Error("工作稿文件太大。");
  return validate(JSON.parse(text.replace(/^\uFEFF/u, "")));
}

export function readDraft(storage) {
  const text = storage.getItem(DRAFT_KEY);
  return text === null ? null : decodeDraft(text);
}

export function writeDraft(storage, doc) {
  storage.setItem(DRAFT_KEY, encodeDraft(doc));
}

export class History {
  #past = [];
  #future = [];

  constructor(doc) {
    this.current = validate(doc);
  }

  get canUndo() { return this.#past.length > 0; }
  get canRedo() { return this.#future.length > 0; }

  commit(doc) {
    const next = validate(doc);
    if (JSON.stringify(next) === JSON.stringify(this.current)) return false;
    this.#past.push(this.current);
    if (this.#past.length > 60) this.#past.shift();
    this.#future = [];
    this.current = next;
    return true;
  }

  undo() {
    if (!this.canUndo) return false;
    this.#future.push(this.current);
    this.current = this.#past.pop();
    return true;
  }

  redo() {
    if (!this.canRedo) return false;
    this.#past.push(this.current);
    this.current = this.#future.pop();
    return true;
  }
}
