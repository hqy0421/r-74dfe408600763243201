import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { waterCycle } from "../fixtures/water-cycle.mjs";
import { fairTouchServer } from "../server.mjs";
import { coupon } from "../src/geometry/coupon.mjs";
import { measureGroups } from "../src/geometry/measure.mjs";
import { newLesson, savePage, movePage } from "../src/model/lesson.mjs";
import { finishTrial, newTrial, observeCoupon, recordRuler, reviewTrial } from "../src/model/press.mjs";
import { createGuide, updateGuide, reorderGuide } from "../src/model/walkthrough.mjs";
import { makeChecksheet } from "../src/output/checksheet.mjs";
import { lessonGuide } from "../src/output/lesson.mjs";
import { revisionGuide } from "../src/output/revisions.mjs";
import { classroomSheet } from "../src/output/walkthrough.mjs";
import { compareDrafts } from "../src/preflight/revisions.mjs";
import { selectIssues, summarizePage } from "../src/preflight/summary.mjs";
import { decodeLesson, encodeLesson, lessonShelf } from "../src/storage/lessons.mjs";

test("教材保存原尺寸页面、次序和独立文档，防止覆盖另一窗口的版本", () => {
  const data = new Map();
  const shelf = lessonShelf({
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value),
  });
  const page = waterCycle();
  let lesson = newLesson({ title: "自然课", minutes: 35 });
  lesson = savePage(lesson, "first", "先讲", "", page);
  lesson = savePage(lesson, "second", "后讲", "", { ...page, title: "海上课" });
  page.title = "外部手改";
  const original = shelf.save(lesson);
  lesson = movePage(lesson, "second", -1);
  const latest = shelf.save(decodeLesson(encodeLesson(lesson)), original);
  assert.deepEqual(shelf.list()[0].lesson.pages.map(item => item.label), ["后讲", "先讲"]);
  assert.throws(() => shelf.save(lesson, original), /另一页/);
  assert.doesNotMatch(lessonGuide(latest.lesson, "guide"), /外部手改/);
  assert.match(lessonGuide(latest.lesson, "sheets"), /148mm/);
});

test("试压卡实际构造毫米尺，校阅必须记录双轴和各组结果", () => {
  const plan = { version: 1, stock: "厚纸", machine: "试压机", paper: { width: 148, height: 180 }, rule: 0.5, bands: [2, 4] };
  const chart = coupon(plan);
  assert.ok(chart);
  let trial = newTrial(plan, "校阅人");
  trial = recordRuler(trial, 50, 51);
  assert.throws(() => finishTrial(trial), /每组/);
  for (const type of ["line", "dots"]) {
    trial = observeCoupon(trial, 2, type, "unclear", "无法区分");
    trial = observeCoupon(trial, 4, type, "distinguish", "");
  }
  const review = reviewTrial(trial);
  assert.equal(review.scale, false);
  assert.deepEqual(review.test.map(item => item.minimum), [4, 4]);
  assert.throws(() => recordRuler(finishTrial(trial), 50, 50), /不能修改/);
});

test("实距和印前检查采用凸痕外缘，检查单输出全部问题", () => {
  const doc = waterCycle();
  Object.assign(doc.objects[4], { x: 25, y: 151.5 });
  const report = summarizePage(doc);
  const selected = selectIssues(report, "gap", doc.objects[4].name);
  assert.ok(selected[0].entries.some(issue => issue.distance === 0 && issue.names.length === 2));
  assert.match(makeChecksheet(report), /实测净距/);
  assert.equal(measureGroups(doc, "lake-label", "legend:ring:braille").gap, -1.5);
});

test("改版比较区分名称与实体变化，讲解单保留步骤顺序", () => {
  const existing = waterCycle();
  const updated = structuredClone(existing);
  updated.objects[0].name = "海湾";
  updated.objects[4].y = 151.5;
  const report = compareDrafts(existing, updated);
  assert.equal(report.groups.find(group => group.id === existing.objects[0].id).difference, "label");
  assert.equal(report.groups.find(group => group.id === existing.objects[4].id).difference, "ink");
  assert.ok(report.notes.added.some(issue => issue.code === "gap"));
  assert.match(revisionGuide(report), /海湾/);
  let guide = createGuide(existing);
  guide = updateGuide(guide, existing, { object: existing.objects[0].id, name: "起点", instruction: "" });
  guide = updateGuide(guide, existing, { object: existing.objects[1].id, name: "终点", instruction: "" });
  const printed = classroomSheet(existing, reorderGuide(guide, existing, existing.objects[1].id, -1));
  assert.ok(printed.indexOf("终点") < printed.indexOf("起点"));
});

test("应用服务可直接提供离线资源与 MIME，工作目录的其他文件不经 HTTP 提供", async () => {
  const server = fairTouchServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const home = await fetch(base + "/");
    assert.match(await home.text(), /FairTouch/);
    assert.equal((await fetch(base + "/?v=2", { headers: { "If-None-Match": home.headers.get("etag") } })).status, 304);
    const module = await fetch(base + "/src/editor/app.mjs", { method: "HEAD" });
    assert.match(module.headers.get("content-type"), /javascript/);
    assert.equal(await module.text(), "");
    const worker = await fetch(base + "/service-worker.js");
    assert.match(await worker.text(), /fairtouch-editor/);
    assert.equal((await fetch(base + "/package.json")).status, 404);
    assert.equal((await fetch(base + "/", { method: "POST" })).status, 405);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
