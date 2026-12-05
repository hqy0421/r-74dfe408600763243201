import { issueMeasures } from "../preflight/summary.mjs";
import { escapeText, svgPage } from "./svg.mjs";

const printRules = `
  *{box-sizing:border-box}
  body{background:#fff;color:#182b32;font:15px system-ui,sans-serif;margin:28px auto;max-width:850px;padding:0 24px}
  h1,h2{line-height:1.25}
  header{border-bottom:2px solid #20454f;margin-bottom:18px;padding-bottom:8px}
  figure{margin:12px 0;break-inside:avoid;border:1px solid #b9cbd0;padding:8px}
  figure svg{width:min(100%, 420px);height:auto;background:#fcfffe}
  figcaption{font-size:13px;color:#47585d;margin-top:4px}
  table{width:100%;border-collapse:collapse}
  th,td{padding:6px;text-align:left;vertical-align:top;border:1px solid #b9cbd0}
  th{background:#edf7f9}
  tr{break-inside:avoid}
  .small{color:#47585d;font-size:0.9em}
  @media print{body{max-width:none;margin:0;padding:0}h2{break-after:avoid}}
`;

function issueTable(section) {
  const rows = section.entries.map(record => {
    const cells = [record.names.join("、"), record.message, issueMeasures(record)];
    return "<tr>" + cells.map(text => "<td>" + escapeText(text) + "</td>").join("") + "</tr>";
  }).join("");
  return "<section><h2>" + escapeText(section.label) + " · " + section.entries.length +
    "</h2><p>" + escapeText(section.action) + "</p><table>" +
    "<thead><tr><th>触读图元</th><th>问题</th><th>实测净距</th></tr></thead><tbody>" +
    rows + "</tbody></table></section>";
}

export function makeChecksheet(summary) {
  const { title, settings, scene, sections, issueIds, count, affected } = summary;
  const { paper, gap } = settings;
  const outline = svgPage(title, scene, { editor: true, warned: issueIds });
  const description = [
    paper.width + " × " + paper.height + " mm",
    "留白 " + paper.margin + " mm",
    "净距下限 " + gap + " mm",
  ].join(" · ");
  const status = count ? count + " 项待处理，涉及 " + affected + " 个图元。" : "当前工作稿通过校查。";
  return "<!doctype html><html lang=\"zh-CN\"><meta charset=\"utf-8\"><title>" + escapeText(title) +
    "｜印前检查单</title><style>" + printRules + "</style><main><header><h1>" + escapeText(title) +
    "｜印前检查单</h1><p>" + description + "</p><p>" + status +
    "</p></header><figure>" + outline +
    "<figcaption>检查页中的彩色定位用于看稿。请用编辑器另行下载实际毫米尺寸的凸印稿。</figcaption></figure>" +
    sections.filter(section => section.entries.length).map(issueTable).join("") +
    "<footer class=\"small\">数据来自当前工作稿。调整版面后请重新生成检查单。</footer></main></html>";
}

function csvField(value) {
  let field = String(value ?? "");
  if (typeof value === "string" && /^[\t\r\n ]*[=+@-]/u.test(field)) field = "'" + field;
  return '"' + field.replaceAll('"', '""') + '"';
}

function checklistRow(title, page, gap, section, record) {
  return [
    title, page.width, page.height, page.margin, gap, section.label,
    ...[0, 1].flatMap(index => [
      record.ids[index] ?? "", record.names[index] ?? "",
    ]),
    record.distance?.toFixed(3) ?? "",
    record.shortfall?.toFixed(3) ?? "",
    record.message,
  ];
}

export function checklistCsv(summary, sections) {
  const headings = [
    "触读页", "纸宽mm", "纸高mm", "留白mm", "要求净距mm", "问题类别",
    "定位编号一", "图元一", "定位编号二", "图元二", "实测净距mm", "不足mm", "校查描述",
  ];
  const { title, settings: { paper, gap } } = summary;
  const rows = sections.flatMap(section => section.entries.map(record =>
    checklistRow(title, paper, gap, section, record)));
  return "\uFEFF" + [headings, ...rows].map(row => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}
