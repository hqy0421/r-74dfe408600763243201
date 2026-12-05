import { finishTrial, newTrial, observeCoupon, recordRuler, reviewTrial, validateTrial } from "../model/press.mjs";
import { couponReport, couponSvg } from "../output/coupon.mjs";
import { action, dataTable, download, input, labeled, node, panel } from "./widgets.mjs";

const names = { line: "凸线", dots: "凸点", distinguish: "能分开", unclear: "粘连", broken: "压凸不全", missing: "待测" };

const fmt = number => number.toFixed(2) + " mm";

export class PressDesk {
  constructor(dialog, current) {
    this.dialog = dialog;
    this.current = current;
    this.trial = null;
    this.dirty = false;
    const header = panel(dialog, "试压与量尺", "用试卡验证纸材和压凸效果。试卡可按毫米测量，记录由现场完成。",
      () => { if (this.canClose()) dialog.close(); });
    const cancel = event => {
      if (!this.canClose()) event.preventDefault();
    };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", () => dialog.removeEventListener("cancel", cancel), { once: true });
    const tools = node("div", undefined, { class: "ft-form-row" });
    const page = current();
    const count = String(Math.max(120, page.paper.width));
    this.inputs = {
      stock: input("text", "教学压凸纸", { maxlength: 52 }),
      machine: input("text", "", { maxlength: 52 }),
      inspector: input("text", "", { maxlength: 42 }),
      width: input("number", count, { min: 120, max: 297, step: "any" }),
      height: input("number", Math.max(175, page.paper.height), { min: 145, max: 420, step: "any" }),
      rule: input("number", ".5", { min: "0.1", max: 3, step: "any" }),
      bands: input("text", "1.5 2.5 4.0", { placeholder: "用空格分隔" }),
    };
    const labels = { stock: "纸材", machine: "设备", inspector: "校阅人", width: "纸宽 mm",
      height: "纸高 mm", rule: "量尺容差 mm", bands: "净距组 mm" };
    for (const [key, field] of Object.entries(this.inputs)) tools.append(labeled(labels[key], field));
    const attachments = node("div", undefined, { class: "actions" });
    const resume = input("file", "", { accept: ".json,application/json" });
    resume.addEventListener("change", () => this.open(resume));
    attachments.append(action("生成试压卡", () => this.start(), "primary"), labeled("重开试压记录", resume));
    this.caption = node("p", undefined, { role: "status", class: "ft-tool-notice" });
    const columns = node("div", undefined, { class: "press-work" });
    const picture = node("section", undefined, { "aria-label": "试压卡预览" });
    this.diagram = node("div", undefined, { class: "press-sheet" });
    const exports = node("div", undefined, { class: "actions" });
    this.printButton = action("下载试压 SVG", () => this.print());
    this.saveButton = action("保存记录 JSON", () => this.save());
    this.csvButton = action("导出测量表 CSV", () => this.export());
    exports.append(this.printButton, this.saveButton, this.csvButton);
    picture.append(this.diagram, exports);
    this.observation = node("section", undefined, { "aria-label": "试压测量" });
    columns.append(picture, this.observation);
    dialog.replaceChildren(header, tools, attachments, this.caption, columns);
    this.redraw();
  }

  canClose() {
    return !this.dirty || confirm("试压记录还未下载保存，继续会丢弃本次填写，仍继续吗？");
  }

  start() {
    if (!this.canClose()) return;
    const values = this.inputs;
    try {
      const bands = values.bands.value.trim().split(/[\s,，]+/u).map(Number);
      this.trial = newTrial({ version: 1, stock: values.stock.value, machine: values.machine.value,
        paper: { width: values.width.valueAsNumber, height: values.height.valueAsNumber },
        rule: values.rule.valueAsNumber, bands }, values.inspector.value);
      this.dirty = true;
      this.redraw();
      this.caption.textContent = "可以下载实际尺寸的试压卡，印好再填写。";
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  async open(field) {
    const file = field.files[0];
    field.value = "";
    if (!file || !this.canClose()) return;
    if (file.size > 200_000) {
      this.caption.textContent = "试压记录文件太大。";
      return;
    }
    try {
      const trial = validateTrial(JSON.parse(await file.text()));
      this.trial = trial;
      this.dirty = false;
      this.redraw();
      this.caption.textContent = "已打开 " + file.name + "。";
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  change(operation, label) {
    try {
      this.trial = operation();
      this.dirty = true;
      this.redraw();
      this.caption.textContent = label;
    } catch (error) {
      this.caption.textContent = error.message;
    }
  }

  rulerForm(report) {
    const form = node("form", undefined, { class: "ft-form-row" });
    const hx = input("number", this.trial.ruler?.horizontal, { min: 25, max: 75, step: "any", required: true });
    const vy = input("number", this.trial.ruler?.vertical, { min: 25, max: 75, step: "any", required: true });
    const submit = node("button", "登记实测尺", { type: "submit" });
    form.append(labeled("横向实测 mm", hx), labeled("纵向实测 mm", vy), submit);
    form.addEventListener("submit", event => {
      event.preventDefault();
      this.change(() => recordRuler(this.trial, hx.valueAsNumber, vy.valueAsNumber), "已登记实测量尺。");
    });
    if (this.trial.concluded) {
      hx.disabled = vy.disabled = submit.disabled = true;
    }
    const section = node("div");
    section.append(node("h3", "量尺校对"), form);
    if (report.errors) {
      const limits = "横偏 " + fmt(report.errors.horizontal) + "，纵偏 " + fmt(report.errors.vertical);
      section.append(node("p", limits + (report.scale ? "，量尺在容差内。" : "，量尺超出容差。")));
    }
    return section;
  }

  bands(report) {
    const section = node("div");
    section.append(node("h3", "依次触读每组"));
    const rows = report.test.flatMap(group => group.rows.map(row => this.bandRow(row)));
    section.append(dataTable(["样式", "净距", "触读结果", "备注", "保存"], rows));
    const state = report.test.map(group => {
      const message = group.minimum === null ? "暂无可区分的组" : "最小可区分 " + fmt(group.minimum);
      return names[group.kind] + message + (group.unreliable ? "，更宽的组仍有失败，请复核" : "");
    }).join("。");
    section.append(node("p", state));
    const sign = action("完成记录", () => this.change(() => finishTrial(this.trial), "已完成试压记录。"), "primary");
    sign.disabled = !report.canConclude || Boolean(this.trial.concluded);
    section.append(sign);
    return section;
  }

  bandRow(row) {
    const result = node("select", undefined, { "aria-label": names[row.type] + " " + row.gap + " mm 触读情况" });
    for (const option of ["missing", "distinguish", "unclear", "broken"]) {
      result.append(new Option(names[option], option));
    }
    result.value = row.result;
    const note = input("text", row.note, { maxlength: 140, "aria-label": names[row.type] + " " + row.gap + " mm 备注" });
    const save = action("记录", () => this.change(() =>
      observeCoupon(this.trial, row.gap, row.type, result.value, note.value), "已登记" + names[row.type] + "试压。"));
    if (this.trial.concluded) result.disabled = note.disabled = save.disabled = true;
    return [names[row.type], fmt(row.gap), result, note, save];
  }

  redraw() {
    const active = this.trial !== null;
    this.printButton.disabled = this.saveButton.disabled = this.csvButton.disabled = !active;
    if (!active) {
      this.diagram.replaceChildren(node("p", "生成试压卡后可在此查看试样。"));
      return;
    }
    const report = reviewTrial(this.trial);
    this.diagram.innerHTML = couponSvg(this.trial.plan, true);
    this.observation.replaceChildren(this.rulerForm(report), this.bands(report));
  }

  print() {
    if (this.trial) download(couponSvg(this.trial.plan), "image/svg+xml", "fairtouch-coupon.svg");
  }

  save() {
    if (!this.trial) return;
    download(JSON.stringify(this.trial, null, 2) + "\n", "application/json", "fairtouch-press-record.json");
    this.dirty = false;
    this.caption.textContent = "已下载试压记录。";
  }

  export() {
    if (this.trial) download(couponReport(this.trial), "text/csv", "fairtouch-press.csv");
  }
}
