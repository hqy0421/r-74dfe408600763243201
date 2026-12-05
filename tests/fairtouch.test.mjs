import assert from "node:assert/strict";
import test from "node:test";
import { waterCycle } from "../fixtures/water-cycle.mjs";
import { formatCells, parseCells, replaceObject, translate, validate } from "../src/model/document.mjs";
import { buildScene } from "../src/geometry/scene.mjs";
import { clearance, inspectPage } from "../src/preflight/check.mjs";
import { exportSheet, svgPage } from "../src/output/svg.mjs";
import { decodeDraft, encodeDraft, History, readDraft, writeDraft } from "../src/storage/drafts.mjs";

const sceneIssues = doc => inspectPage(doc, buildScene(doc));
const point = (x, y) => ({ x, y });
const line = (id, points, pattern = "solid") => ({ id, kind: "line", name: id, points, pattern, width: 0.6 });
const cell = (id, x, y, cells = [1]) => ({ id, kind: "braille", name: id, x, y, cells });
const documentWith = (...objects) => ({ ...waterCycle(), legend: [], objects });
const marks = (doc, id) => buildScene(doc).groups.find(group => group.id === id).ink;

test("六点点号的列、行、空格进位均以实际毫米展开", () => {
  const cells = parseCells("16 0 24");
  assert.deepEqual(cells, [33, 0, 10]);
  assert.equal(formatCells(cells), "16 0 24");
  assert.throws(() => parseCells("11"));
  const doc = documentWith(cell("mark", 20, 30, cells));
  assert.deepEqual(marks(doc, "mark").map(mark => mark.a), [
    point(20, 30), point(22.5, 35), point(32, 32.5), point(34.5, 30)
  ]);
  assert.ok(marks(doc, "mark").every(mark => mark.radius === 0.75));
});

test("同一虚线跨折点保持弧长相位", () => {
  const doc = documentWith(line("trail", [point(20, 30), point(25, 30), point(25, 40)], "dashed"));
  assert.deepEqual(marks(doc, "trail").map(({ a, b }) => [a, b]), [
    [point(20, 30), point(24, 30)], [point(25, 33), point(25, 37)]
  ]);
});

test("笔画实体的净距判定区分虚线空档、实体穿越与阈值相等", () => {
  const route = line("route", [point(20, 35), point(50, 35)], "dashed");
  const blank = cell("label", 26, 35);
  let doc = documentWith(route, blank);
  doc.rules.gap = 0.5;
  assert.deepEqual(sceneIssues(doc), []);
  doc = replaceObject(doc, "label", { ...blank, x: 22 });
  assert.deepEqual(sceneIssues(doc).map(issue => [issue.code, issue.ids, issue.distance]), [
    ["gap", ["route", "label"], 0]
  ]);

  const dots = documentWith(cell("a", 20, 30), cell("b", 24.5, 30));
  assert.deepEqual(sceneIssues(dots), []);
  assert.equal(clearance(...buildScene(dots).groups.map(group => group.ink[0])), 3);
});

test("页边判定使用实际圆点外缘，诊断可区分空单元与缺图例", () => {
  const doc = documentWith(cell("edge", 8.5, 20), cell("empty", 30, 30, [0]), waterCycle().objects[0]);
  assert.deepEqual(sceneIssues(doc).map(issue => [issue.code, issue.ids[0]]), [
    ["margin", "edge"], ["empty", "empty"], ["legend", "lake"]
  ]);
  assert.throws(() => exportSheet(doc), /有 3 项问题/u);
});

test("图例实际进入印面校查且可指向参与净距问题的图例笔画", () => {
  const sample = waterCycle();
  const doc = replaceObject(sample, "lake-label", { ...sample.objects[4], x: 25, y: 151.5 });
  assert.ok(sceneIssues(doc).some(issue =>
    issue.code === "gap" && issue.ids.includes("lake-label") && issue.ids.includes("legend:ring:braille")));
  assert.throws(() => exportSheet(doc), /处理校查/u);
});

test("合成水循环交付 SVG 真实毫米点位与画板一致，且隐藏编辑层", () => {
  const sample = validate(waterCycle());
  assert.deepEqual(sceneIssues(sample), []);
  sample.title = "水循环 <A&B>";
  const svg = exportSheet(sample);
  assert.match(svg, /width="148mm" height="180mm" viewBox="0 0 148 180"/u);
  assert.match(svg, /水循环 &lt;A&amp;B&gt;/u);
  assert.match(svg, /<circle cx="25" cy="125" r="0.75"\/>/u);
  assert.match(svg, /<circle cx="25" cy="151.5" r="0.75"\/>/u);
  assert.doesNotMatch(svg, /data-object|class="handle"|class="page-edge"|<text/u);
  const board = svgPage(sample.title, buildScene(sample), { editor: true });
  assert.match(board, /data-object="lake-label"/u);
  assert.match(board, /class="legend-caption"/u);
});

test("单次移动可撤销，撤销后分支使重做失效，失败不会占历史", () => {
  const initial = waterCycle();
  const history = new History(initial);
  const object = initial.objects[2];
  const moved = translate(object, 2, 3);
  assert.equal(history.commit(replaceObject(initial, object.id, moved)), true);
  assert.deepEqual(history.current.objects[2].points[1], point(40, 46));
  assert.throws(() => history.commit({ ...initial, paper: { width: 3 } }));
  assert.equal(history.undo(), true);
  assert.equal(history.current, initial);
  assert.equal(history.redo(), true);
  assert.equal(history.current.objects[2], moved);
  history.undo();
  history.commit({ ...initial, title: "演示修订" });
  assert.equal(history.redo(), false);
  assert.equal(history.commit(history.current), false);
});

test("工作稿读取保留可编辑语义并拒绝重复身份或不受支持的版本", () => {
  const draft = waterCycle();
  const map = new Map();
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
  assert.equal(readDraft(storage), null);
  writeDraft(storage, draft);
  assert.deepEqual(readDraft(storage), draft);
  assert.deepEqual(decodeDraft("\uFEFF" + encodeDraft(draft)), draft);
  assert.throws(() => decodeDraft(JSON.stringify({ ...draft, version: 2 })));
  assert.throws(() => encodeDraft({ ...draft, objects: [...draft.objects, draft.objects[0]] }));
  assert.deepEqual(readDraft(storage), draft);
});
