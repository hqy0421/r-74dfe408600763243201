import { lessonId, movePage, newLesson, PAGE_LIMIT, removePage, savePage } from "../model/lesson.mjs";
import { lessonGuide } from "../output/lesson.mjs";
import { inspectLesson } from "../preflight/lesson.mjs";
import { decodeLesson, encodeLesson } from "../storage/lessons.mjs";
import { action, dataTable, download, input, labeled, node, panel } from "./widgets.mjs";

const at = time => new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" }).format(new Date(time));

export class LessonDesk {
  constructor(dialog, shelf, source, activate) {
    this.dialog = dialog;
    this.shelf = shelf;
    this.source = source;
    this.activate = activate;
    this.entry = null;
    this.lesson = null;
    this.changed = false;
    this.searching = "";
    this.focusedPage = null;
    this.reading = 0;

    const heading = panel(dialog, "本机教材架", "将触读页按授课次序放入同一工作夹，最后可导出教案和实际印面。",
      () => { if (this.canClose()) dialog.close(); });
    const cancel = event => {
      if (!this.canClose()) event.preventDefault();
    };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", () => dialog.removeEventListener("cancel", cancel), { once: true });
    this.caption = node("p", undefined, { role: "status", class: "ft-tool-notice" });
    const top = node("div", undefined, { class: "actions" });
    const open = input("file", "", { accept: ".json,application/json" });
    open.addEventListener("change", () => this.read(open));
    top.append(action("新建教材", () => this.newLesson()), labeled("导入教材工作夹", open));
    const columns = node("div", undefined, { class: "shelf-layout" });
    const left = node("section", undefined, { "aria-label": "本机教材" });
    const search = input("search", "", { placeholder: "按课题或主题查找" });
    search.addEventListener("input", () => {
      this.searching = search.value.trim().toLocaleLowerCase();
      this.updateShelf();
    });
    this.shelfView = node("div", undefined, { class: "shelf-list" });
    left.append(labeled("查找", search), this.shelfView);
    this.detail = node("section", undefined, { "aria-label": "教材工作夹" });
    columns.append(left, this.detail);
    dialog.replaceChildren(heading, this.caption, top, columns);
    this.updateShelf();
    this.paint();
  }

  canClose() {
    return !this.changed || confirm("还有教材修改未保存。直接关闭会丢弃本次修改，继续吗？");
  }

  canReplace() {
    return !this.changed || confirm("保留的教材不会被覆盖，当前未保存的修改会丢弃。继续打开吗？");
  }

  tell(message) {
    this.caption.textContent = message;
  }

  updateShelf() {
    let found;
    try {
      found = this.shelf.list();
    } catch (error) {
      this.tell(error.message);
      return;
    }
    const rows = found.filter(item =>
      (item.lesson.title + " " + item.lesson.topic).toLocaleLowerCase().includes(this.searching));
    this.shelfView.replaceChildren();
    for (const item of rows) {
      const row = node("article");
      const read = action(item.lesson.title, () => this.load(item));
      read.setAttribute("aria-pressed", String(item.id === this.entry?.id));
      row.append(read, node("small", item.lesson.pages.length + " 页 · " + at(item.updated)));
      this.shelfView.append(row);
    }
    if (!rows.length) this.shelfView.append(node("p", "这里还没有符合条件的教材。"));
  }

  newLesson() {
    if (!this.canReplace()) return;
    this.entry = null;
    this.lesson = newLesson({ title: this.source().title.slice(0, 72), minutes: 40 });
    this.focusedPage = null;
    this.changed = true;
    this.paint();
    this.updateShelf();
  }

  load(entry) {
    if (!this.canReplace()) return;
    this.entry = entry;
    this.lesson = structuredClone(entry.lesson);
    this.focusedPage = null;
    this.changed = false;
    this.paint();
    this.updateShelf();
    this.tell("已打开" + entry.lesson.title + "。");
  }

  async read(field) {
    const key = ++this.reading;
    const file = field.files[0];
    field.value = "";
    if (!file || !this.canReplace()) return;
    if (file.size > 2_000_000) {
      this.tell("教材文件太大。");
      return;
    }
    try {
      const data = decodeLesson(await file.text());
      if (this.reading !== key) return;
      this.lesson = data;
      this.entry = null;
      this.focusedPage = null;
      this.changed = true;
      this.paint();
      this.updateShelf();
      this.tell("已载入" + file.name + "，保存后在本机教材架可见。");
    } catch (error) {
      if (this.reading === key) this.tell(error.message);
    }
  }

  metadata() {
    const row = node("div", undefined, { class: "ft-form-row" });
    for (const [key, label, limit] of [
      ["title", "课题", 72], ["topic", "主题", 36], ["teacher", "制版教师", 36],
      ["minutes", "课时分钟", 120], ["note", "课前准备", 180],
    ]) {
      const options = key === "minutes" ? { min: 5, max: limit, step: 1 } : { maxlength: limit };
      const control = input(key === "minutes" ? "number" : "text", this.lesson[key], options);
      control.addEventListener("input", () => {
        this.lesson[key] = key === "minutes" ? control.valueAsNumber : control.value;
        this.changed = true;
      });
      row.append(labeled(label, control));
    }
    return row;
  }

  editPage() {
    const active = this.lesson.pages.find(page => page.id === this.focusedPage);
    const row = node("div", undefined, { class: "ft-form-row" });
    const name = input("text", active?.label ?? this.source().title.slice(0, 60), { maxlength: 60 });
    const note = input("text", active?.summary ?? "", { maxlength: 180 });
    row.append(labeled("页标签", name), labeled("课中提示", note));
    const controls = node("div", undefined, { class: "actions" });
    const useCurrent = (id, content) => {
      this.change(() => savePage(this.lesson, id, name.value, note.value, content), id,
        "已记录触读页。保存教材后可重开。");
    };
    if (active) {
      controls.append(action("更新页说明", () => useCurrent(active.id, active.document)),
        action("用画板当前页替换", () => useCurrent(active.id, this.source())));
    }
    const add = action("把画板页另存一页", () => useCurrent(lessonId(), this.source()), "primary");
    add.disabled = this.lesson.pages.length >= PAGE_LIMIT;
    controls.append(add);
    row.append(controls);
    return row;
  }

  change(operation, id, message) {
    try {
      this.lesson = operation();
      this.focusedPage = id;
      this.changed = true;
      this.paint();
      this.tell(message);
    } catch (error) {
      this.tell(error.message);
    }
  }

  select(id) {
    this.focusedPage = id;
    this.paint();
  }

  showPages() {
    const view = node("div");
    if (!this.lesson.pages.length) {
      view.append(node("p", "可以把当前画板另存为工作夹的第一页。"));
      return view;
    }
    const report = inspectLesson(this.lesson);
    const data = this.lesson.pages.map((item, index) => {
      const status = report.pages[index];
      const control = action(item.label, () => this.select(item.id));
      control.setAttribute("aria-pressed", String(item.id === this.focusedPage));
      const buttons = node("div", undefined, { class: "actions page-tools" });
      const earlier = action("上移", () => this.change(() => movePage(this.lesson, item.id, -1), item.id, "已调整页序。"));
      earlier.disabled = index === 0;
      const later = action("下移", () => this.change(() => movePage(this.lesson, item.id, 1), item.id, "已调整页序。"));
      later.disabled = index >= this.lesson.pages.length - 1;
      const remove = action("移出", () => {
        if (confirm("从此教材移出“" + item.label + "”？")) {
          this.change(() => removePage(this.lesson, item.id), null, "已从教材移出该页。");
        }
      });
      const open = action("送到画板", () => {
        if (this.canClose() && this.activate(structuredClone(item.document))) this.dialog.close();
      });
      buttons.append(earlier, later, open, remove);
      return [index + 1, control, status.paper.width + " × " + status.paper.height,
        status.issues.length ? status.issues.length + " 项" : "通过", buttons];
    });
    view.append(dataTable(["顺序", "触读页", "毫米", "校查", "操作"], data));
    const active = report.pages.find(item => item.id === this.focusedPage);
    if (active?.issues.length) {
      view.append(node("h3", "所选页的校查结果"));
      const list = node("ul");
      for (const issue of active.issues) list.append(node("li", issue.message));
      view.append(list);
    }
    return view;
  }

  paint() {
    this.detail.replaceChildren();
    if (!this.lesson) {
      this.detail.append(node("p", "打开一本教材，或用画板上的页面开始教材。"));
      return;
    }
    const commands = node("div", undefined, { class: "actions" });
    commands.append(action("保存到教材架", () => this.save(), "primary"),
      action("导出 JSON", () => this.export()), action("导出教案", () => this.teach("guide")),
      action("导出印面", () => this.teach("sheets")));
    if (this.entry) commands.append(action("移出教材架", () => this.drop()));
    this.detail.append(this.metadata(), commands);
    try {
      this.detail.append(this.showPages(), this.editPage());
    } catch (error) {
      this.detail.append(this.editPage());
      this.tell(error.message);
    }
  }

  save() {
    try {
      this.entry = this.shelf.save(this.lesson, this.entry);
      this.lesson = structuredClone(this.entry.lesson);
      this.changed = false;
      this.tell("已保存“" + this.lesson.title + "”。");
      this.paint();
      this.updateShelf();
    } catch (error) {
      this.tell(error.message);
    }
  }

  drop() {
    if (!this.entry || !confirm("移出本机教材“" + this.entry.lesson.title + "”？")) return;
    try {
      this.shelf.remove(this.entry);
      this.entry = this.lesson = null;
      this.changed = false;
      this.updateShelf();
      this.paint();
      this.tell("已移出本机教材架。");
    } catch (error) {
      this.tell(error.message);
    }
  }

  export() {
    try {
      download(encodeLesson(this.lesson), "application/json", "fairtouch-lesson.json");
    } catch (error) {
      this.tell(error.message);
    }
  }

  teach(mode) {
    try {
      download(lessonGuide(this.lesson, mode), "text/html", mode === "guide" ? "teacher-guide.html" : "embossing-pages.html");
    } catch (error) {
      this.tell(error.message);
    }
  }
}
