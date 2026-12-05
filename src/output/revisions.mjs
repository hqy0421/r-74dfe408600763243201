import { escapeText, svgPage } from "./svg.mjs";

export const differences = { added: "新增", removed: "删去", ink: "凸痕改动", label: "名称改动", unchanged: "无变化" };

const base = `
body{color:#26372f;margin:1rem auto;max-width:70rem;padding:1rem;font:15px system-ui,sans-serif;}
table{width:100%;border-collapse:collapse;}
th,td{border:1px solid #aebfba;padding:.45rem;text-align:left;}
th{background:#e5ede5;}
.views{display:grid;grid-template-columns:1fr 1fr;gap:.6rem;}
.views svg{display:block;width:100%;height:auto;max-height:35rem;background:#f6f6f1;}
.page-edge{stroke:#9aaba0;fill:none;stroke-dasharray:2 2;}
.legend-caption{fill:#46594b;}
.warning{stroke:#9b5349;}
.handle{display:none;}
@media print{body{padding:0;margin:0;}.views svg{max-height:21rem;}tr{break-inside:avoid;}thead{display:table-header-group;}}
`;

export function revisionImage(doc, scene, lane, selected, highlighted) {
  return svgPage(doc.title, scene, { editor: true, selected, warned: highlighted })
    .replaceAll('editor-sheet-name"', 'revision-' + lane + '-name"');
}

function table(headers, records) {
  const section = (tag, columns) => "<tr>" + columns.map(value => "<" + tag + ">" +
    escapeText(value ?? "—") + "</" + tag + ">").join("") + "</tr>";
  return "<table><thead>" + section("th", headers) + "</thead><tbody>" +
    records.map(row => section("td", row)).join("") + "</tbody></table>";
}

export function revisionGuide(report) {
  const { earlier, current, before, after, notes, groups } = report;
  const changed = groups.filter(row => row.difference !== "unchanged").map(row =>
    [row.name, differences[row.difference], row.oldMarks, row.newMarks]);
  const highlighted = new Set(notes.added.flatMap(row => row.ids));
  const names = notes.added.map(item => ["新增风险", item.message]);
  const progress = notes.improved.map(item => ["已经修正", item.message]);
  const remaining = notes.pending.map(({ after }) => ["仍待处理", after.message]);
  const dims = doc => doc.paper.width + " × " + doc.paper.height + " mm · 净距 " + doc.rules.gap + " mm";
  const sheet = (doc, art, mode) => "<section><h2>" + escapeText(doc.title) + "</h2><p>" + escapeText(dims(doc)) +
    "</p>" + revisionImage(doc, art, mode, null, mode === "right" ? highlighted : null) + "</section>";
  return "<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>触读页改版对照</title><style>" + base +
    "</style><h1>触读页改版对照</h1><div class='views'>" + sheet(earlier, before, "left") + sheet(current, after, "right") +
    "</div><h2>图元变动</h2>" + table(["图元", "变动", "原凸痕数", "新凸痕数"], changed) +
    "<h2>校查结果</h2>" + table(["状态", "条件"], [...names, ...progress, ...remaining]) + "</html>";
}
