import { inspectLesson } from "../preflight/lesson.mjs";
import { escapeText, exportSheet } from "./svg.mjs";

const styles = `
  body { margin: 1rem auto; padding: 1rem; max-width: 66rem; color: #14302d; font: 15px system-ui, sans-serif; }
  h1 { margin-bottom: 0.25rem; }
  h2 { margin: 0.5rem 0; }
  .lead { color: #37594f; }
  .paper { color: #3d554e; padding: 0.3rem; margin: 0.45rem 0; }
  .board { overflow: auto; background: #f2f0e9; padding: 0.5rem; }
  .board svg { display: block; background: white; }
  article { margin: 1rem 0; border-bottom: 1px solid #adbfba; padding-bottom: 0.7rem; }
  table { border-collapse: collapse; width: 100%; }
  th,td { border: 1px solid #aabdb4; text-align: left; padding: .45rem; }
  th { background: #e5efe6; }
  ul { padding-left: 1.15rem; }
  .blocked { color: #833f34; }
  .print-sheet { display: none; }
  @media print {
    body { max-width: none; margin: 0; padding: 0; }
    body[data-mode=sheets] > article,
    body[data-mode=sheets] > header { display: none; }
    .print-sheet { display: block; break-after: page; }
    .print-sheet:last-child { break-after: auto; }
    .print-sheet svg { display: block; }
    body[data-mode=guide] .board { display: none; }
    article, tr { break-inside: avoid; }
    thead { display: table-header-group; }
  }
`;

function table(headers, rows) {
  const titles = headers.map(text => "<th scope='col'>" + escapeText(text) + "</th>").join("");
  const entries = rows.map(row => "<tr>" + row.map(item => "<td>" + escapeText(item) + "</td>").join("") + "</tr>").join("");
  return "<table><thead><tr>" + titles + "</tr></thead><tbody>" + entries + "</tbody></table>";
}

function header(lesson) {
  const metadata = [lesson.topic, lesson.teacher, lesson.minutes + " 分钟"].filter(Boolean).join(" · ");
  return "<header><h1>" + escapeText(lesson.title) + "</h1><p class='lead'>" + escapeText(metadata) + "</p>" +
    (lesson.note ? "<p>课前准备 " + escapeText(lesson.note) + "</p>" : "") + "</header>";
}

function pageArticle(entry, page, rendered) {
  const { width, height, margin } = page.paper;
  const dimensions = width + " × " + height + " 毫米 · 页边 " + margin + " 毫米";
  const summary = entry.summary ? "<p>" + escapeText(entry.summary) + "</p>" : "";
  const markup = "<article><h2>" + page.index + ". " + escapeText(entry.label) + "</h2>" +
    "<p class='paper'>" + escapeText(dimensions) + "</p>" + summary;
  if (page.issues.length) {
    const problems = page.issues.map(issue => "<li>" + escapeText(issue.message) + "</li>").join("");
    return markup + "<p class='blocked'>校查有 " + page.issues.length + " 项待处理。</p><ul>" + problems + "</ul></article>";
  }
  const counts = [["盲文单元组", page.parts.braille], ["凸线", page.parts.line], ["触符", page.parts.symbol]];
  return markup + table(["版面项目", "数量"], counts) +
    (rendered ? "<div class='board'>" + rendered + "</div>" : "") + "</article>";
}

export function lessonGuide(raw, mode) {
  const { lesson, pages, totalIssues } = inspectLesson(raw);
  if (!lesson.pages.length) throw new Error("教材工作夹还没有触读页。");
  const printSheets = mode === "sheets";
  if (printSheets && totalIssues) throw new Error("还有未通过校查的触读页，请处理后再出印面。");
  const firstPart = header(lesson);
  const stories = [];
  const prints = [];
  const sizes = [];
  for (const [index, entry] of lesson.pages.entries()) {
    const page = pages[index];
    const rawSvg = page.issues.length ? "" : exportSheet(entry.document);
    const preview = rawSvg.replaceAll('sheet-name"', 'sheet-name-preview-' + index + '"');
    stories.push(pageArticle(entry, page, preview));
    if (printSheets) {
      const tag = "ft-page-" + index;
      sizes.push("@page " + tag + "{size:" + page.paper.width + "mm " + page.paper.height + "mm;margin:0;}");
      const art = rawSvg.replaceAll('sheet-name"', 'sheet-name-print-' + index + '"');
      prints.push("<section class='print-sheet' style='page:" + tag + "'>" + art + "</section>");
    }
  }
  const modeText = printSheets ? "sheets" : "guide";
  return "<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>" + escapeText(lesson.title) +
    "</title><style>" + styles + sizes.join("\n") + "</style><body data-mode='" + modeText + "'>" +
    firstPart + stories.join("") + prints.join("") + "</body></html>";
}
