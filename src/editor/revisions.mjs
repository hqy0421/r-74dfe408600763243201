import { buildScene } from "../geometry/scene.mjs";
import { differences, revisionGuide, revisionImage } from "../output/revisions.mjs";
import { compareDrafts } from "../preflight/revisions.mjs";
import { decodeDraft } from "../storage/drafts.mjs";
import { action, dataTable, download, input, labeled, node, panel } from "./widgets.mjs";

export class RevisionDesk {
  constructor(dialog, current) {
    this.dialog = dialog;
    this.current = current;
    this.previous = null;
    this.report = null;
    this.active = null;
    this.file = "";
    this.reading = 0;
    const top = panel(dialog, "触读页改版对照", "读取先前一份工作稿，复核实际凸痕和印前问题的变化。");
    const tools = node("div", undefined, { class: "actions" });
    const field = input("file", "", { accept: ".json,application/json" });
    field.addEventListener("change", () => this.open(field));
    this.save = action("导出改版报告", () => this.export());
    this.save.disabled = true;
    this.changedOnly = node("input", undefined, { type: "checkbox", checked: "true" });
    this.changedOnly.addEventListener("change", () => this.drawTable());
    tools.append(labeled("上一份工作稿", field), labeled("只看有变化的图元", this.changedOnly), this.save);
    this.status = node("p", undefined, { class: "ft-tool-notice", role: "status" });
    const art = node("div", undefined, { class: "revision-views" });
    this.left = node("div");
    this.right = node("div");
    art.append(this.left, this.right);
    this.table = node("div");
    this.issues = node("div");
    dialog.replaceChildren(top, tools, this.status, art, this.table, this.issues);
    this.refreshArt();
  }

  async open(field) {
    const file = field.files[0];
    field.value = "";
    if (!file) return;
    const selected = ++this.reading;
    try {
      if (file.size > 2_000_000) throw new Error("工作稿文件过大。");
      const previous = decodeDraft(await file.text());
      if (selected !== this.reading) return;
      const report = compareDrafts(previous, this.current);
      this.previous = previous;
      this.report = report;
      this.file = file.name;
      this.active = null;
      this.status.textContent = "已比较" + this.file + "与画板当前页。";
      this.save.disabled = false;
      this.refreshArt();
      this.drawTable();
      this.drawIssues();
    } catch (error) {
      if (selected === this.reading) this.status.textContent = error.message;
    }
  }

  painted(doc, scene, lane, warned) {
    const chart = node("div", undefined, { class: "press-sheet revision-art" });
    chart.innerHTML = revisionImage(doc, scene, lane, this.active, warned);
    const caption = doc.paper.width + " × " + doc.paper.height + " mm · 净距 " + doc.rules.gap + " mm";
    return [node("h3", doc.title), node("p", caption), chart];
  }

  refreshArt() {
    if (!this.report) {
      this.left.replaceChildren(node("p", "打开旧工作稿以比较。"));
      this.right.replaceChildren(...this.painted(this.current, buildScene(this.current), "after", null));
      return;
    }
    const { before, after, notes } = this.report;
    this.left.replaceChildren(...this.painted(this.previous, before, "before", null));
    this.right.replaceChildren(...this.painted(this.current, after, "after",
      new Set(notes.added.flatMap(issue => issue.ids))));
  }

  drawTable() {
    if (!this.report) return;
    const visible = this.report.groups.filter(group => !this.changedOnly.checked || group.difference !== "unchanged");
    const values = visible.map(row => {
      const control = action(row.name, () => {
        this.active = row.id;
        this.refreshArt();
      });
      return [control, differences[row.difference], row.oldMarks ?? "—", row.newMarks ?? "—"];
    });
    this.table.replaceChildren(node("h3", "版面图元变动"), values.length ?
      dataTable(["图元", "状态", "原凸痕数", "当前凸痕数"], values) : node("p", "没有需要列出的图元变动。"));
  }

  drawIssues() {
    const { notes } = this.report;
    const details = [
      ...notes.added.map(issue => ["新增", issue]),
      ...notes.improved.map(issue => ["已修正", issue]),
      ...notes.pending.map(item => ["仍待处理", item.after]),
    ];
    const values = details.map(([state, issue]) => [state, issue.message]);
    this.issues.replaceChildren(node("h3", "校查结果变动"), values.length ?
      dataTable(["状态", "结果"], values) : node("p", "两份稿件均通过校查。"));
  }

  export() {
    if (this.report) download(revisionGuide(this.report), "text/html", "fairtouch-revision-report.html");
  }
}
