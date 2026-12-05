import { buildScene } from "../geometry/scene.mjs";
import { inspectPage } from "../preflight/check.mjs";

export function escapeText(value) {
  return String(value).replace(/[&<>"']/gu, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[ch]);
}

const mm = value => String(Math.round(value * 1e6) / 1e6);

function renderInk({ a, b, radius }, hitTarget = false) {
  if (a.x === b.x && a.y === b.y) {
    return hitTarget
      ? '<circle class="handle" cx="' + mm(a.x) + '" cy="' + mm(a.y) + '" r="2.2"/>'
      : '<circle cx="' + mm(a.x) + '" cy="' + mm(a.y) + '" r="' + mm(radius) + '"/>';
  }
  return '<line' + (hitTarget ? ' class="handle"' : "") + ' x1="' + mm(a.x) + '" y1="' + mm(a.y)
    + '" x2="' + mm(b.x) + '" y2="' + mm(b.y) + '" stroke-width="' + mm(hitTarget ? 4.4 : 2 * radius) + '"/>';
}

function renderGroup(group, editor, selected, warned) {
  const attrs = editor ? ' data-group="' + group.id + '"' + (group.id.startsWith("legend:") ? "" : ' data-object="' + group.id + '"')
    + ' class="' + (group.id === selected ? "selected " : "") + (warned?.has(group.id) ? "warning" : "") + '"' : "";
  const visible = group.ink.map(mark => renderInk(mark)).join("");
  const handles = editor && !group.id.startsWith("legend:")
    ? (group.ink.length ? group.ink : [{ a: group.placement, b: group.placement }])
      .map(mark => renderInk(mark, true)).join("") : "";
  return '<g' + attrs + ' fill="black" stroke="black" stroke-width="0" stroke-linecap="round">'
    + '<title>' + escapeText(group.name) + '</title>' + visible + handles + '</g>';
}

export function svgPage(title, scene, { editor = false, selected, warned } = {}) {
  const { width, height, margin } = scene.paper;
  const w = mm(width);
  const h = mm(height);
  const guides = editor
    ? '<rect width="100%" height="100%" fill="white"/><rect class="page-edge" x="' + mm(margin) + '" y="' + mm(margin)
      + '" width="' + mm(width - 2 * margin) + '" height="' + mm(height - 2 * margin) + '" stroke-width=".3"/>'
    : "";
  const captions = editor ? scene.captions.map(({ x, y, label }) =>
    '<text class="legend-caption" x="' + mm(x) + '" y="' + mm(y) + '" font-size="2.5">' + escapeText(label) + '</text>').join("") : "";
  const titleId = editor ? "editor-sheet-name" : "sheet-name";
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="' + titleId + '" width="' + w + 'mm" height="' + h
    + 'mm" viewBox="0 0 ' + w + ' ' + h + '"><title id="' + titleId + '">' + escapeText(title) + '</title>'
    + guides + scene.groups.map(group => renderGroup(group, editor, selected, warned)).join("") + captions + '</svg>';
}

export function exportSheet(doc) {
  const scene = buildScene(doc);
  const issues = inspectPage(doc, scene);
  if (issues.length) throw new Error("凸印页有 " + issues.length + " 项问题，请先处理校查结果。");
  return svgPage(doc.title, scene);
}
