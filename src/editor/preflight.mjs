import { checklistCsv, makeChecksheet } from "../output/checksheet.mjs";
import { issueMeasures, selectIssues, summarizePage } from "../preflight/summary.mjs";
import { action, dataTable, download, input, labeled, node, panel } from "./widgets.mjs";

export class CheckDesk {
  constructor(dialog, current, reveal) {
    this.report = summarizePage(current);
    this.dialog = dialog;
    this.reveal = reveal;
    const top = panel(dialog, "印前检查单", "查找受影响的图元，定位后在画板上修订。");
    const controls = node("div", undefined, { class: "ft-form-row" });
    this.kind = node("select");
    this.kind.append(node("option", "全部问题 (" + this.report.count + ")", { value: "all" }));
    for (const section of this.report.sections) {
      const caption = section.label + " (" + section.entries.length + ")";
      this.kind.append(node("option", caption, { value: section.key }));
    }
    this.query = input("search", "", { maxlength: 80, placeholder: "例如：降雨" });
    const reset = action("清除筛选", () => {
      this.kind.value = "all";
      this.query.value = "";
      this.draw();
      this.query.focus();
    });
    this.reset = reset;
    this.kind.addEventListener("change", () => this.draw());
    this.query.addEventListener("input", () => this.draw());
    const exportButton = action("导出完整检查单", () => {
      download(makeChecksheet(this.report), "text/html", "fairtouch-preflight.html");
    });
    this.exportFiltered = action("导出筛选结果 CSV", () => this.exportView());
    this.exportFiltered.setAttribute("aria-describedby", "ft-filter-export");
    controls.append(labeled("问题类型", this.kind), labeled("查找图元", this.query),
      reset, exportButton, this.exportFiltered);
    const exportHint = node("p", "CSV 只包含当前显示的待处理项，适合按图元登记改版责任。", { id: "ft-filter-export", class: "hint" });
    this.status = node("p", undefined, { class: "ft-tool-notice", role: "status" });
    this.result = node("div");
    dialog.replaceChildren(top, controls, exportHint, this.status, this.result);
    this.draw();
  }

  draw() {
    const sections = selectIssues(this.report, this.kind.value, this.query.value);
    const showing = sections.reduce((total, section) => total + section.entries.length, 0);
    this.exportFiltered.disabled = !showing;
    this.reset.disabled = this.kind.value === "all" && !this.query.value;
    this.result.replaceChildren();
    if (!this.report.count) {
      this.status.textContent = "当前工作稿通过校查。";
      return;
    }
    this.status.textContent = "显示 " + showing + " 项，共有 " + this.report.count + " 项待处理，涉及 " +
      this.report.affected + " 个图元。";
    if (!showing) {
      this.result.append(node("p", "当前筛选没有匹配的检查项。"));
      return;
    }
    for (const section of sections) {
      const rows = section.entries.map(issue => {
        const buttons = node("div", undefined, { class: "actions page-tools" });
        issue.ids.forEach((id, index) => buttons.append(action(issue.names[index], () => {
          this.dialog.close();
          this.reveal(id, issue.ids);
        })));
        return [buttons, issue.message, issueMeasures(issue)];
      });
      this.result.append(node("h3", section.label), node("p", section.action),
        dataTable(["定位对象", "问题", "实测净距"], rows));
    }
  }

  exportView() {
    const sections = selectIssues(this.report, this.kind.value, this.query.value);
    if (!sections.length) return;
    download(checklistCsv(this.report, sections), "text/csv;charset=utf-8", "fairtouch-preflight-selection.csv");
  }
}
