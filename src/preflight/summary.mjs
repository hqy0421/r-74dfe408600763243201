import { buildScene } from "../geometry/scene.mjs";
import { inspectPage } from "./check.mjs";

export const categories = Object.freeze({
  margin: { label: "页边留白", action: "在纸张留白范围内移动图元，或确认制版纸的留白设置。" },
  gap: { label: "凸痕净距", action: "分开被标出的真实凸痕，再重新校查。" },
  legend: { label: "缺少图例", action: "在页底添加这类触符及对应的盲文点号。" },
  empty: { label: "空白图元", action: "补入可触读的点号，或移走无需保留的图元。" },
});

function identity(issue) {
  return [issue.code, ...[...issue.ids].sort()].join(":");
}

export function summarizePage(doc) {
  const scene = buildScene(doc);
  const names = new Map(scene.groups.map(group => [group.id, group.name]));
  const order = new Map(scene.groups.map((group, index) => [group.id, index]));
  const records = inspectPage(doc, scene).map(issue => {
    const ids = issue.ids.slice().sort((left, right) => order.get(left) - order.get(right));
    return {
      key: identity(issue), ids, code: issue.code, message: issue.message,
      names: ids.map(id => names.get(id) ?? id),
      distance: issue.distance,
      shortfall: issue.code === "gap" ? doc.rules.gap - issue.distance : undefined,
    };
  });
  const sections = Object.entries(categories).map(([key, group]) => ({
    key, ...group, entries: records.filter(item => item.code === key),
  }));
  const gaps = sections.find(section => section.key === "gap").entries;
  gaps.sort((left, right) => left.distance - right.distance);
  const issueIds = new Set(records.flatMap(issue => issue.ids));
  return {
    title: doc.title, scene, settings: { paper: { ...doc.paper }, gap: doc.rules.gap },
    sections, count: records.length, affected: issueIds.size, issueIds,
  };
}

export function selectIssues(summary, category = "all", query = "") {
  const needle = query.trim().toLocaleLowerCase();
  const chosen = summary.sections.filter(item => category === "all" || item.key === category);
  return chosen.map(section => ({
    ...section,
    entries: section.entries.filter(issue => !needle ||
      issue.names.some(name => name.toLocaleLowerCase().includes(needle))),
  })).filter(section => section.entries.length);
}

export function issueMeasures(record) {
  return record.code === "gap"
    ? record.distance.toFixed(2) + " mm，尚差 " + record.shortfall.toFixed(2) + " mm"
    : "—";
}
