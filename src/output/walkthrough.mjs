import { buildScene } from "../geometry/scene.mjs";
import { itemsFor } from "../model/walkthrough.mjs";
import { escapeText, svgPage } from "./svg.mjs";

const base = `
body{margin:1rem auto;padding:1rem;max-width:60rem;color:#223c36;font:15px system-ui,sans-serif;}
header{padding-bottom:.6rem;border-bottom:1px solid #a0b7a9;}
.visual{border:1px solid #a0b7a9;overflow:hidden;padding:.5rem;}
.visual svg{display:block;width:100%;height:auto;max-height:35rem;}
.visual .page-edge{stroke:#9bb1a1;fill:none;stroke-dasharray:2 2;}
.visual .legend-caption{fill:#465d4b;}
.visual .handle{display:none;}
section{display:grid;gap:.85rem;}
article{border-bottom:1px solid #a0b7a9;padding:.45rem 0;}
h1,h2{margin:.4rem 0;}
@media print{article{break-inside:avoid;}body{margin:0;padding:0;}.visual svg{max-height:24rem;}}
`;

export function guidePreview(doc, selected, scene = buildScene(doc)) {
  return svgPage(doc.title, scene, { editor: true, selected }).replaceAll('editor-sheet-name"', 'guide-sheet-name"');
}

export function classroomSheet(doc, draft) {
  const steps = itemsFor(draft, doc);
  if (!steps.length) throw new Error("请先安排至少一个讲解步骤。");
  const scene = buildScene(doc);
  const blocks = steps.map((step, index) => "<article><h2>" + (index + 1) + ". " + escapeText(step.name) +
    "</h2><p>" + escapeText(step.kind) + " · " + escapeText(step.text) + "</p>" +
    (step.instruction ? "<p>" + escapeText(step.instruction) + "</p>" : "") + "</article>");
  const title = escapeText(doc.title);
  return "<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>" + title + " · 讲解单</title>" +
    "<style>" + base + "</style><header><h1>" + title + " · 讲解单</h1><p>" + steps.length +
    " 个课堂引导步骤。</p></header><section class='visual'>" + guidePreview(doc, null, scene) +
    "</section><section>" + blocks.join("") + "</section></html>";
}
