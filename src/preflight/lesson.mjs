import { buildScene } from "../geometry/scene.mjs";
import { validateLesson } from "../model/lesson.mjs";
import { inspectPage } from "./check.mjs";

export function inspectLesson(data) {
  const lesson = validateLesson(data);
  const pages = lesson.pages.map((page, index) => {
    const scene = buildScene(page.document);
    const issues = inspectPage(page.document, scene);
    const parts = { braille: 0, line: 0, symbol: 0 };
    for (const object of page.document.objects) parts[object.kind]++;
    const findings = scene.groups.filter(group => group.bounds).map(group => ({
      name: group.name, markers: group.ink.length, x: group.bounds.left, y: group.bounds.top,
      width: group.bounds.right - group.bounds.left, height: group.bounds.bottom - group.bounds.top,
    }));
    return { id: page.id, index: index + 1, label: page.label, paper: page.document.paper, parts, findings, issues };
  });
  return {
    lesson, pages,
    readyPages: pages.filter(page => page.issues.length === 0).length,
    blockedPages: pages.filter(page => page.issues.length),
    totalIssues: pages.reduce((sum, page) => sum + page.issues.length, 0),
  };
}
