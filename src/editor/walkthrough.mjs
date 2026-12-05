import { buildScene } from "../geometry/scene.mjs";
import { createGuide, GUIDE_LIMIT, itemsFor, reorderGuide, updateGuide, validateGuide } from "../model/walkthrough.mjs";
import { classroomSheet, guidePreview } from "../output/walkthrough.mjs";
import { action, dataTable, download, input, labeled, node, panel } from "./widgets.mjs";

export class WalkthroughDesk {
  constructor(dialog, doc) {
    this.dialog = dialog;
    this.doc = doc;
    this.scene = buildScene(doc);
    this.guide = createGuide(doc);
    this.selected = null;
    this.position = -1;
    this.dirty = false;
    const top = panel(dialog, "课堂讲解", "由教师选择讲解顺序，画板可突出当前正在介绍的凸线、触符和盲文。",
      () => { if (this.canReplace()) dialog.close(); });
    const cancel = event => { if (!this.canReplace()) event.preventDefault(); };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", () => dialog.removeEventListener("cancel", cancel), { once: true });
    const head = node("div", undefined, { class: "actions" });
    const file = input("file", "", { accept: ".json,application/json" });
    file.addEventListener("change", () => this.read(file));
    head.append(labeled("重开讲解单", file), action("保存讲解单 JSON", () => this.save()),
      action("导出课堂说明", () => this.export()));
    this.notice = node("p", undefined, { class: "ft-tool-notice", role: "status" });
    const shell = node("div", undefined, { class: "teaching-layout" });
    const screen = node("div");
    this.graph = node("div", undefined, { class: "press-sheet teaching-graph" });
    this.step = node("p", undefined, { class: "step-status", "aria-live": "polite" });
    const playback = node("div", undefined, { class: "actions" });
    this.start = action("从第一项开始", () => this.show(0), "primary");
    this.back = action("上一项", () => this.show(this.position - 1));
    this.next = action("下一项", () => this.show(this.position + 1));
    this.reset = action("回到名单", () => this.show(-1));
    playback.append(this.start, this.back, this.next, this.reset);
    screen.append(this.graph, this.step, playback);
    const configuration = node("div");
    this.fields = node("div");
    this.rows = node("div");
    configuration.append(this.fields, this.rows);
    shell.append(screen, configuration);
    dialog.replaceChildren(top, head, this.notice, shell);
    this.redraw();
  }

  canReplace() {
    return !this.dirty || confirm("讲解顺序还有修改未保存，要继续吗？");
  }

  redraw() {
    this.edit();
    this.drawRows();
    this.show(this.position);
  }

  edit() {
    if (!this.doc.objects.length) {
      this.fields.replaceChildren(node("p", "请在画板添加图元后再安排讲解。"));
      return;
    }
    const form = node("form", undefined, { class: "ft-form-row" });
    const object = node("select", undefined, { "aria-label": "讲解图元" });
    for (const one of this.doc.objects) object.append(new Option(one.name, one.id));
    const own = input("text", "", { maxlength: 70, required: true });
    const script = input("text", "", { maxlength: 200 });
    const load = () => {
      const saved = this.guide.steps.find(item => item.object === object.value);
      const original = this.doc.objects.find(item => item.id === object.value);
      own.value = saved?.name ?? original.name;
      script.value = saved?.instruction ?? "";
    };
    object.value = this.selected ?? this.doc.objects[0].id;
    object.addEventListener("change", load);
    load();
    const save = node("button", "登记讲解步骤", { type: "submit" });
    form.append(labeled("图元", object), labeled("步骤名称", own), labeled("课堂提示", script), save);
    form.addEventListener("submit", event => {
      event.preventDefault();
      this.apply(() => updateGuide(this.guide, this.doc,
        { object: object.value, name: own.value, instruction: script.value }), object.value);
    });
    this.fields.replaceChildren(form);
  }

  apply(operation, id) {
    try {
      this.guide = operation();
      this.selected = id;
      this.dirty = true;
      this.redraw();
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }

  drawRows() {
    const data = itemsFor(this.guide, this.doc);
    if (!data.length) {
      this.rows.replaceChildren(node("p", "按课堂顺序登记讲解步骤。"));
      return;
    }
    this.rows.replaceChildren(dataTable(["顺序", "步骤", "类型", "操作"], data.map((item, index) => {
      const use = action(item.name, () => {
        this.selected = item.object;
        this.edit();
        this.show(index);
      });
      const commands = node("div", undefined, { class: "actions" });
      const earlier = action("上移", () => this.apply(() => reorderGuide(this.guide, this.doc, item.object, -1), item.object));
      const later = action("下移", () => this.apply(() => reorderGuide(this.guide, this.doc, item.object, 1), item.object));
      earlier.disabled = index === 0;
      later.disabled = index === data.length - 1;
      commands.append(earlier, later, action("删去", () => this.apply(() =>
        ({ ...this.guide, steps: this.guide.steps.filter(row => row.object !== item.object) }), null)));
      return [index + 1, use, item.kind, commands];
    })));
  }

  show(position) {
    const items = itemsFor(this.guide, this.doc);
    this.position = Math.max(-1, Math.min(items.length - 1, position));
    const active = items[this.position];
    this.graph.innerHTML = guidePreview(this.doc, active?.object, this.scene);
    const message = active ? (this.position + 1) + " / " + items.length + " · " + active.name + " · " + active.text :
      "共 " + items.length + " 个步骤，最多 " + GUIDE_LIMIT + " 个。";
    this.step.replaceChildren(node("strong", message));
    if (active?.instruction) this.step.append(node("span", active.instruction));
    this.start.disabled = !items.length;
    this.back.disabled = this.position < 1;
    this.next.disabled = this.position < 0 || this.position >= items.length - 1;
    this.reset.disabled = this.position < 0;
  }

  async read(field) {
    const file = field.files[0];
    field.value = "";
    if (!file || !this.canReplace()) return;
    if (file.size > 48_000) {
      this.notice.textContent = "讲解单文件太大。";
      return;
    }
    try {
      this.guide = validateGuide(JSON.parse(await file.text()), this.doc);
      this.position = -1;
      this.selected = null;
      this.dirty = false;
      this.redraw();
      this.notice.textContent = "已打开 " + file.name + "。";
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }

  save() {
    download(JSON.stringify(this.guide, null, 2) + "\n", "application/json", "fairtouch-guide.json");
    this.dirty = false;
    this.notice.textContent = "已下载讲解单。";
  }

  export() {
    try {
      download(classroomSheet(this.doc, this.guide), "text/html", "fairtouch-classroom.html");
    } catch (error) {
      this.notice.textContent = error.message;
    }
  }
}
