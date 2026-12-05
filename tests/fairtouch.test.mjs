import assert from "node:assert/strict";
import test from "node:test";
import { waterCycle } from "../fixtures/water-cycle.mjs";
import { formatCells, parseCells, replaceObject, translate, validate } from "../src/model/document.mjs";
import { buildScene } from "../src/geometry/scene.mjs";
import { clearance, inspectPage } from "../src/preflight/check.mjs";
import { exportSheet, svgPage } from "../src/output/svg.mjs";
import { objectFields } from "../src/editor/forms.mjs";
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
  const object = initial.objects[0];
  const moved = translate(object, 2, 3);
  assert.equal(history.commit(replaceObject(initial, object.id, moved)), true);
  assert.deepEqual(history.current.objects[0], { ...object, x: 39, y: 114 });
  assert.throws(() => history.commit({ ...initial, paper: { width: 3 } }));
  assert.equal(history.undo(), true);
  assert.equal(history.current, initial);
  assert.equal(history.redo(), true);
  assert.equal(history.current.objects[0], moved);
  history.undo();
  history.commit({ ...initial, title: "演示修订" });
  assert.equal(history.redo(), false);
  assert.equal(history.commit(history.current), false);
});

test("凸线端点绑定触符触点后，拖动或缩放触符时线头跟随、中间折点不动", () => {
  const doc = waterCycle();
  const dragged = replaceObject(doc, "lake", translate(doc.objects[0], 5, -4));
  const vapour = dragged.objects.find(object => object.id === "vapour");
  assert.deepEqual(vapour.points[0], point(42, 99.65));
  assert.deepEqual(vapour.points[1], point(37, 41.41));
  const rain = dragged.objects.find(object => object.id === "rain");
  assert.deepEqual(rain.points[2], point(49.35, 107));
  assert.deepEqual(rain.points[1], point(98, 111));
  const scaled = replaceObject(doc, "cloud", { ...doc.objects[1], size: 27 });
  assert.deepEqual(scaled.objects.find(object => object.id === "vapour").points[2], point(91.58, 41.04));
  assert.deepEqual(scaled.objects.find(object => object.id === "rain").points[0], point(98, 52.92));
});

test("净距只放行约定触点周围的接触，线途中再碰到同一触符仍要报", () => {
  const ring = { id: "ring", kind: "symbol", name: "圆环", shape: "ring", x: 50, y: 50, size: 16 };
  const legend = [{ shape: "ring", label: "圆环", cells: [1] }];
  const outward = { id: "outward", kind: "line", name: "外离", width: 1.4, pattern: "solid",
    points: [point(50, 42.65), point(50, 30)], binds: { start: { object: "ring", point: "n" } } };
  assert.deepEqual(sceneIssues({ ...documentWith(ring, outward), legend }), []);
  const through = { ...outward, id: "through", name: "穿环", points: [point(50, 42.65), point(50, 60)] };
  assert.deepEqual(sceneIssues({ ...documentWith(ring, through), legend })
    .map(issue => [issue.code, issue.ids, issue.distance]), [["gap", ["ring", "through"], 0]]);
});

test("换成没有原触点的形状须先处理旧绑定，删除被绑触符同样拦截", () => {
  const doc = waterCycle();
  assert.throws(() => replaceObject(doc, "cloud", { ...doc.objects[1], shape: "cross" }), /没有的触点「西北」/);
  assert.throws(() => replaceObject(doc, "lake", null), /绑定了不存在的触符/);
  const vapour = doc.objects[2];
  const freed = replaceObject(doc, "vapour", { ...vapour, binds: { start: vapour.binds.start } });
  const changed = replaceObject(freed, "cloud", { ...freed.objects[1], shape: "cross" });
  assert.equal(changed.objects[1].shape, "cross");
  assert.deepEqual(changed.objects.find(object => object.id === "rain").points[0], point(98, 49.85));
});

test("绑定校验拒绝未知触符、未知触点与畸形绑定", () => {
  const doc = waterCycle();
  const vapour = doc.objects[2];
  const rebind = binds => replaceObject(doc, "vapour", { ...vapour, binds });
  assert.throws(() => rebind({ start: { object: "ghost", point: "n" } }), /不存在的触符/);
  assert.throws(() => rebind({ start: { object: "lake-label", point: "n" } }), /不存在的触符/);
  assert.throws(() => rebind({ start: { object: "lake", point: "q" } }), /没有的触点/);
  assert.throws(() => rebind({ start: "lake:n" }), /绑定格式无效/);
});

test("工作稿与凸印页保持同一个接点", () => {
  const doc = waterCycle();
  const moved = replaceObject(doc, "cloud", translate(doc.objects[1], -6, 5));
  const end = moved.objects.find(object => object.id === "vapour").points[2];
  assert.deepEqual(end, point(88.08, 46.41));
  const svg = exportSheet(moved);
  assert.ok(svg.includes('x2="88.08" y2="46.41"'));
  const reopened = decodeDraft(encodeDraft(moved));
  assert.deepEqual(reopened, moved);
  assert.equal(exportSheet(reopened), svg);
});

test("画板为选中触符画出触点、为绑定线头画出接点标记，凸印页不含编辑层", () => {
  const doc = waterCycle();
  const board = svgPage("画板", buildScene(doc), { editor: true, selected: "lake", anchors: true });
  assert.match(board, /class="anchor"/);
  assert.match(board, /class="bound"/);
  assert.match(board, />北</u);
  assert.doesNotMatch(exportSheet(doc), /anchor|bound/u);
});

test("凸线表单列出可选触点并回显当前绑定，绑定端点坐标只读", () => {
  const doc = waterCycle();
  const html = objectFields(doc.objects[2], 0, doc);
  assert.match(html, /name="bind-start"/u);
  assert.match(html, /value="lake:n" selected/u);
  assert.match(html, /蓄水区 · 北/u);
  assert.match(html, /折点 1（已绑定触点）/u);
  assert.match(html, /readonly/u);
  const unbound = objectFields({ ...doc.objects[2], binds: undefined }, 0, doc);
  assert.match(unbound, /value="" selected/u);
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
