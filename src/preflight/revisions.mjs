import { buildScene } from "../geometry/scene.mjs";
import { inspectPage } from "./check.mjs";

function location(mark) {
  return [mark.a.x, mark.a.y, mark.b.x, mark.b.y, mark.radius].map(value => Math.round(value * 1e6));
}

function signature(group) {
  return JSON.stringify(group.ink.map(location));
}

function groupChanges(before, after) {
  const earlier = new Map(before.groups.map(group => [group.id, group]));
  const current = new Map(after.groups.map(group => [group.id, group]));
  const statuses = [];
  for (const id of new Set([...earlier.keys(), ...current.keys()])) {
    const first = earlier.get(id);
    const second = current.get(id);
    let difference;
    if (!first || !second) difference = first ? "removed" : "added";
    else if (signature(first) !== signature(second)) difference = "ink";
    else if (first.name !== second.name) difference = "label";
    else difference = "unchanged";
    statuses.push({
      id, name: (second ?? first).name, difference,
      oldMarks: first?.ink.length ?? null, newMarks: second?.ink.length ?? null,
      before: first?.bounds ?? null, after: second?.bounds ?? null,
    });
  }
  return statuses;
}

function issueKey(issue) {
  return issue.code + "/" + [...issue.ids].sort().join(",");
}

function compareIssues(first, second) {
  const prior = new Map(first.map(issue => [issueKey(issue), issue]));
  const recent = new Map(second.map(issue => [issueKey(issue), issue]));
  const improved = [];
  const pending = [];
  const added = [];
  for (const [key, row] of prior) {
    if (!recent.has(key)) improved.push(row);
    else pending.push({ before: row, after: recent.get(key) });
  }
  for (const [key, row] of recent) {
    if (!prior.has(key)) added.push(row);
  }
  return { improved, pending, added };
}

export function compareDrafts(earlier, current) {
  const before = buildScene(earlier);
  const after = buildScene(current);
  const notes = compareIssues(inspectPage(earlier, before), inspectPage(current, after));
  return { earlier, current, before, after, notes, groups: groupChanges(before, after) };
}
