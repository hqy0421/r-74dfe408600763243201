import { margins, measureGroups } from "../geometry/measure.mjs";
import { buildScene } from "../geometry/scene.mjs";
import { measurementGuide, measurementSvg } from "../output/measure.mjs";
import { action, dataTable, download, labeled, node, panel } from "./widgets.mjs";

const dim = sample => sample.toFixed(2);

export class MeasureDesk {
  constructor(dialog, source) {
    this.dialog = dialog;
    this.source = source;
    this.doc = null;
    this.scene = null;
    this.result = null;
    const top = panel(dialog, "检查版面实距", "选择两个凸痕图元，核对实际相邻边和它们离纸边的距离。");
    const controls = node("div", undefined, { class: "ft-form-row" });
    this.first = node("select", undefined, { "aria-label": "第一个图元" });
    this.second = node("select", undefined, { "aria-label": "第二个图元" });
    const actions = node("div", undefined, { class: "actions" });
    this.recheck = action("重新测量", () => this.refresh(), "primary");
    this.export = action("导出量距报告", () => this.save());
    actions.append(this.recheck, this.export);
    controls.append(labeled("第一个图元", this.first), labeled("第二个图元", this.second), actions);
    this.message = node("p", undefined, { class: "ft-tool-notice", role: "status" });
    const center = node("div", undefined, { class: "measurement-layout" });
    this.art = node("div", undefined, { class: "press-sheet measurement-art" });
    this.detail = node("div");
    center.append(this.art, this.detail);
    for (const input of [this.first, this.second]) input.addEventListener("change", () => this.calculate());
    dialog.replaceChildren(top, controls, this.message, center);
    this.refresh();
  }

  refresh() {
    this.doc = this.source();
    this.scene = buildScene(this.doc);
    const groups = this.scene.groups.filter(item => item.bounds);
    for (const [index, input] of [this.first, this.second].entries()) {
      const old = input.value;
      input.replaceChildren(...groups.map(group => new Option(group.name, group.id)));
      if (groups.some(group => group.id === old)) input.value = old;
      else if (groups.length > index) input.selectedIndex = index;
      input.disabled = groups.length < 2;
    }
    this.calculate();
  }

  calculate() {
    try {
      this.result = measureGroups(this.doc, this.first.value, this.second.value);
      this.show();
      this.export.disabled = false;
    } catch (error) {
      this.result = null;
      this.export.disabled = true;
      this.art.replaceChildren();
      this.detail.replaceChildren();
      this.message.textContent = error.message;
    }
  }

  show() {
    const measure = this.result;
    this.art.innerHTML = measurementSvg(this.doc.title, measure);
    const required = dim(measure.required) + " mm";
    const observed = (measure.gap < 0 ? "相交，估算重合 " : "净距 ") + dim(Math.abs(measure.gap)) + " mm";
    this.message.textContent = observed + " · " +
      (measure.separated ? "达到 " : "低于 ") + required + " 的要求。";
    const values = [measure.a, measure.b].map(item => {
      const limits = margins(item, this.scene.paper);
      return [item.name, dim(limits.spanX), dim(limits.spanY),
        dim(limits.left), dim(limits.top), dim(limits.right), dim(limits.bottom)];
    });
    this.detail.replaceChildren(node("h3", "图元尺寸和纸边距离"),
      dataTable(["名称", "宽", "高", "左", "上", "右", "下"], values),
      node("p", "数值使用毫米，线框是测量标记。"));
  }

  save() {
    if (this.result) download(measurementGuide(this.doc.title, this.result), "text/html", "fairtouch-measurement.html");
  }
}
