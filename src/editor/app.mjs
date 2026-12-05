import { waterCycle } from "../../fixtures/water-cycle.mjs";
import { LIMITS, parseCells, replaceObject, SHAPES, SHAPE_LABELS, translate } from "../model/document.mjs";
import { buildScene } from "../geometry/scene.mjs";
import { inspectPage } from "../preflight/check.mjs";
import { escapeText, exportSheet, svgPage } from "../output/svg.mjs";
import { decodeDraft, encodeDraft, History, readDraft, writeDraft } from "../storage/drafts.mjs";
import { legendFields, objectFields, option, paperFields } from "./forms.mjs";
import { offlineControls } from "./offline.mjs";
import { lessonShelf } from "../storage/lessons.mjs";
import { LessonDesk } from "./lessons.mjs";
import { PressDesk } from "./press.mjs";
import { MeasureDesk } from "./measure.mjs";
import { WalkthroughDesk } from "./walkthrough.mjs";
import { RevisionDesk } from "./revisions.mjs";
import { CheckDesk } from "./preflight.mjs";
import { download } from "./widgets.mjs";

const $ = id => document.getElementById(id);
const board = $("board");
let doc;
let startupNotice = "";
try {
  doc = readDraft(window.localStorage) ?? waterCycle();
} catch {
  doc = waterCycle();
  startupNotice = "本机工作稿无法读取，已打开示例。导入或确认编辑后可重新保存。";
}

const history = new History(doc);
let selection = doc.objects[0]?.id ?? "";
let activeLegend = doc.legend[0]?.shape ?? "";
let highlight = "";
let activeCell = 0;
let drag = null;
const current = () => history.current;
const findSelected = () => current().objects.find(object => object.id === selection);
const notice = message => { $("notice").textContent = message; };

function save() {
  try {
    writeDraft(window.localStorage, current());
    $("save-status").textContent = "已存到本机";
    return true;
  } catch {
    $("save-status").textContent = "本机保存失败，可下载工作稿";
    return false;
  }
}

function renderBoard(model = current()) {
  const scene = buildScene(model);
  const issues = inspectPage(model, scene);
  board.innerHTML = svgPage(model.title, scene, {
    editor: true, selected: highlight || selection, warned: new Set(issues.flatMap(issue => issue.ids)), anchors: true
  });
  $("paper-label").textContent = model.title + " · " + model.paper.width + " × " + model.paper.height + " 毫米";
  $("check-summary").textContent = issues.length ? issues.length + " 项待处理" : "通过";
  $("check-summary").dataset.problems = String(issues.length > 0);
  $("issues").innerHTML = issues.map(issue => '<li><button type="button" data-issue="' + escapeText(issue.ids.join(","))
    + '">' + escapeText(issue.message) + '</button></li>').join("");
  $("download").disabled = issues.length > 0 || drag !== null;
  $("print").disabled = $("download").disabled;
}

function renderForms() {
  const model = current();
  const selected = findSelected();
  const entry = model.legend.find(row => row.shape === activeLegend);
  if (!selected) selection = model.objects[0]?.id ?? "";
  if (!entry) activeLegend = model.legend[0]?.shape ?? "";
  activeCell = Math.min(activeCell, (findSelected()?.cells?.length ?? 1) - 1);
  $("objects").innerHTML = model.objects.length
    ? model.objects.map(item => option(item.id, item.name, selection)).join("") : option("", "没有图元", "");
  $("object-form").innerHTML = objectFields(findSelected(), activeCell, model);
  $("legend-list").innerHTML = model.legend.length
    ? model.legend.map(row => option(row.shape, row.label, activeLegend)).join("") : option("", "没有图例", "");
  $("legend-form").innerHTML = legendFields(model, activeLegend);
  $("legend-add").disabled = model.legend.length === SHAPES.length;
  $("paper-form").innerHTML = paperFields(model);
  $("undo").disabled = !history.canUndo;
  $("redo").disabled = !history.canRedo;
}

function render() {
  renderForms();
  renderBoard();
}

function apply(operation) {
  if (drag) return false;
  let result;
  try {
    result = operation();
    if (history.commit(result)) save();
  } catch (error) {
    notice(error.message);
    return false;
  }
  notice("");
  highlight = "";
  render();
  return true;
}

function selectObject(id) {
  if (selection !== id) activeCell = 0;
  selection = id;
  highlight = "";
}

$("objects").addEventListener("change", e => {
  if (drag) return;
  selectObject(e.target.value);
  render();
  $("objects").focus();
});

$("legend-list").addEventListener("change", e => {
  if (drag) return;
  activeLegend = e.target.value;
  highlight = "";
  render();
  $("legend-list").focus();
});

function revealIssue(id) {
  if (id.startsWith("legend:")) {
    activeLegend = id.split(":")[1];
    highlight = id;
  } else selectObject(id);
  render();
  board.scrollIntoView({ block: "center" });
}

$("issues").addEventListener("click", e => {
  const button = e.target.closest("[data-issue]");
  if (!button || drag) return;
  revealIssue(button.dataset.issue.split(",")[0]);
});

for (const action of ["undo", "redo"]) {
  $(action).addEventListener("click", () => {
    if (drag || !history[action]()) return;
    highlight = "";
    activeCell = 0;
    save();
    render();
    notice(action === "undo" ? "已撤销上次编辑。" : "已重做编辑。");
  });
}

document.querySelectorAll("[data-add]").forEach(button => {
  button.addEventListener("click", () => {
    if (drag) return;
    const model = current();
    if (model.objects.length >= LIMITS.objects) { notice("图元数量已达上限。"); return; }
    const kind = button.dataset.add;
    const id = "item-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
    const x = Math.round(model.paper.width / 2);
    const y = Math.round(model.paper.height / 2);
    const base = { id, kind };
    const next = kind === "line" ? { ...base, name: "新凸线", pattern: "solid", width: 1.4, points: [{ x, y }, { x: x + 12, y }] }
      : kind === "braille" ? { ...base, name: "新盲文", x, y, cells: [1] }
        : { ...base, name: "新触符", x, y, size: 10, shape: model.legend[0]?.shape ?? "ring" };
    selectObject(id);
    if (apply(() => ({ ...model, objects: [...model.objects, next] }))) {
      $("object-form").querySelector("input").focus();
    }
  });
});

const textValue = (data, name) => String(data.get(name) ?? "").trim();
function numeric(data, name) {
  const value = textValue(data, name);
  if (!value) throw new Error("请填写所有毫米参数。");
  return Number(value);
}

function editedObject(form) {
  const object = findSelected();
  const data = new FormData(form);
  const base = { ...object, name: textValue(data, "name") };
  if (object.kind === "line") {
    const binds = {};
    for (const end of ["start", "end"]) {
      const value = textValue(data, "bind-" + end);
      if (value) {
        const [target, anchor] = value.split(":");
        binds[end] = { object: target, point: anchor };
      }
    }
    const edited = { ...base, width: numeric(data, "width"), pattern: textValue(data, "pattern"),
      points: object.points.map((_, i) => ({ x: numeric(data, "x" + i), y: numeric(data, "y" + i) })) };
    if (Object.keys(binds).length) edited.binds = binds;
    else delete edited.binds;
    return edited;
  }
  const positioned = { ...base, x: numeric(data, "x"), y: numeric(data, "y") };
  return object.kind === "braille" ? { ...positioned, cells: parseCells(textValue(data, "cells")) }
    : { ...positioned, size: numeric(data, "size"), shape: textValue(data, "shape") };
}

const objectForm = $("object-form");
objectForm.addEventListener("submit", e => {
  e.preventDefault();
  apply(() => replaceObject(current(), selection, editedObject(objectForm)));
});

objectForm.addEventListener("change", e => {
  if (e.target.id !== "cell-position" || drag) return;
  activeCell = Number(e.target.value);
  const cells = findSelected().cells;
  objectForm.querySelectorAll("[data-dot]").forEach(button => {
    button.setAttribute("aria-pressed", String(Boolean(cells[activeCell] & (1 << (Number(button.dataset.dot) - 1)))));
  });
});

objectForm.addEventListener("click", e => {
  const button = e.target.closest("button");
  if (!button || drag) return;
  if (button.id === "remove-object") {
    apply(() => replaceObject(current(), selection, null));
    return;
  }
  const { dot, cellAction, addVertex, removeVertex } = button.dataset;
  if (dot !== undefined || cellAction !== undefined) {
    const index = activeCell;
    if (apply(() => {
      const object = editedObject(objectForm);
      const cells = object.cells.slice();
      if (index >= cells.length) throw new Error("请先应用点号文本中的单元数量变更。");
      if (dot !== undefined) cells[index] ^= 1 << (Number(dot) - 1);
      else if (cellAction === "insert") cells.splice(index + 1, 0, 0);
      else cells.splice(index, 1);
      const next = replaceObject(current(), selection, { ...object, cells });
      if (cellAction === "insert") activeCell++;
      return next;
    })) {
      (dot ? objectForm.querySelector('[data-dot="' + dot + '"]') : $("cell-position"))?.focus();
    }
  } else if (addVertex !== undefined || removeVertex !== undefined) {
    apply(() => {
      const object = editedObject(objectForm);
      const points = object.points.slice();
      if (addVertex !== undefined) {
        const last = points.at(-1);
        const extra = { x: last.x + 8, y: last.y };
        // 终点已绑定时把新折点插到终点前，避免新端点被吸回触点而贴住旧终点。
        if (object.binds?.end) points.splice(points.length - 1, 0, extra);
        else points.push(extra);
      } else points.splice(Number(removeVertex), 1);
      return replaceObject(current(), selection, { ...object, points });
    });
  }
});

$("legend-form").addEventListener("submit", e => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  const shape = textValue(data, "shape");
  const before = activeLegend;
  activeLegend = shape;
  if (!apply(() => ({ ...current(), legend: current().legend.map(row => row.shape === before
    ? { shape, label: textValue(data, "label"), cells: parseCells(textValue(data, "cells")) } : row) }))) {
    activeLegend = before;
  }
});

$("legend-form").addEventListener("click", e => {
  if (e.target.id === "remove-legend") apply(() => ({
    ...current(), legend: current().legend.filter(row => row.shape !== activeLegend)
  }));
});

$("legend-add").addEventListener("click", () => {
  if (drag) return;
  const shape = SHAPES.find(item => !current().legend.some(row => row.shape === item));
  if (!shape) return;
  activeLegend = shape;
  apply(() => ({ ...current(), legend: [...current().legend, { shape, label: SHAPE_LABELS[shape], cells: [1] }] }));
});

$("paper-form").addEventListener("submit", e => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  apply(() => ({
    ...current(), title: textValue(data, "title"),
    paper: { width: numeric(data, "width"), height: numeric(data, "height"), margin: numeric(data, "margin") },
    rules: { gap: numeric(data, "gap") }
  }));
});

function svgPoint(event, inverse) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
}

board.addEventListener("pointerdown", e => {
  const id = e.target.closest("[data-object]")?.dataset.object;
  if (!id || drag || e.button !== 0 || !e.isPrimary) return;
  const matrix = board.querySelector("svg").getScreenCTM();
  if (!matrix) return;
  e.preventDefault();
  const inverse = matrix.inverse();
  selectObject(id);
  drag = { pointer: e.pointerId, object: findSelected(), inverse, origin: svgPoint(e, inverse), candidate: null };
  board.setPointerCapture(e.pointerId);
  render();
});

function dragCandidate(e) {
  const point = svgPoint(e, drag.inverse);
  const dx = point.x - drag.origin.x;
  const dy = point.y - drag.origin.y;
  if (Math.hypot(dx, dy) < 0.15) return null;
  return replaceObject(current(), drag.object.id, translate(drag.object, dx, dy));
}

board.addEventListener("pointermove", e => {
  if (e.pointerId !== drag?.pointer) return;
  try {
    drag.candidate = dragCandidate(e);
    renderBoard(drag.candidate ?? current());
  } catch (error) {
    drag.candidate = null;
    renderBoard();
    notice(error.message);
  }
});

function finishDrag(e, commit) {
  if (e.pointerId !== drag?.pointer) return;
  let candidate;
  let error;
  try {
    if (commit) candidate = dragCandidate(e);
  } catch (failure) {
    error = failure;
  }
  drag = null;
  if (board.hasPointerCapture(e.pointerId)) board.releasePointerCapture(e.pointerId);
  if (candidate) apply(() => candidate);
  else render();
  if (error) notice(error.message);
}

board.addEventListener("pointerup", e => finishDrag(e, true));
board.addEventListener("pointercancel", e => finishDrag(e, false));
board.addEventListener("lostpointercapture", e => finishDrag(e, false));

function usePrint(action) {
  if (drag) return;
  try {
    action(exportSheet(current()));
    notice("");
  } catch (error) {
    notice(error.message);
  }
}

$("download").addEventListener("click", () => usePrint(svg => download(svg, "image/svg+xml", "fairtouch-page.svg")));
$("print").addEventListener("click", () => usePrint(svg => {
  $("print-sheet").innerHTML = svg;
  const pageStyle = document.createElement("style");
  const { width, height } = current().paper;
  pageStyle.textContent = "@page { size: " + width + "mm " + height + "mm; margin: 0; }";
  document.head.append(pageStyle);
  try {
    window.print();
  } finally {
    pageStyle.remove();
    $("print-sheet").replaceChildren();
  }
}));
$("save-draft").addEventListener("click", () => {
  download(encodeDraft(current()), "application/json", "fairtouch-draft.json");
});
$("open-draft").addEventListener("change", async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || drag) return;
  const openedFrom = current();
  try {
    if (file.size > 2_000_000) throw new Error("工作稿文件太大。");
    const text = await file.text();
    if (current() !== openedFrom || drag) throw new Error("等待读取期间草稿发生了变化，请重新打开文件。");
    if (apply(() => decodeDraft(text))) notice("已打开工作稿。");
  } catch (error) {
    notice("打开失败：" + error.message);
  }
});
$("sample").addEventListener("click", () => {
  if (apply(waterCycle)) notice("已载入示例，可撤销。");
});
$("lesson-shelf").addEventListener("click", () => {
  if (drag) return;
  const tool = $("ft-workbench");
  new LessonDesk(tool, lessonShelf(window.localStorage), current, page => apply(() => page));
  tool.showModal();
});
$("press-proof").addEventListener("click", () => {
  if (drag) return;
  const tool = $("ft-workbench");
  new PressDesk(tool, current);
  tool.showModal();
});
$("measure-layout").addEventListener("click", () => {
  if (drag) return;
  const tool = $("ft-workbench");
  new MeasureDesk(tool, current);
  tool.showModal();
});
$("teaching-guide").addEventListener("click", () => {
  if (drag) return;
  const tool = $("ft-workbench");
  new WalkthroughDesk(tool, current());
  tool.showModal();
});
$("compare-layout").addEventListener("click", () => {
  if (drag) return;
  const tool = $("ft-workbench");
  new RevisionDesk(tool, current());
  tool.showModal();
});
$("preflight-report").addEventListener("click", () => {
  if (drag) return;
  const tool = $("ft-workbench");
  new CheckDesk(tool, current(), revealIssue);
  tool.showModal();
});
render();
if (startupNotice) notice(startupNotice);
offlineControls($("offline-status"), $("enable-update"), () => drag === null && save());
