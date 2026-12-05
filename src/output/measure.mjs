import { margins } from "../geometry/measure.mjs";
import { escapeText, svgPage } from "./svg.mjs";

const round = value => Number(value.toFixed(5));
const show = value => Number(value).toFixed(2) + " mm";

function ruler(result) {
  const [left, right] = result.sample;
  const style = result.separated ? "#276858" : "#aa493c";
  const line = '<line x1="' + round(left.x) + '" y1="' + round(left.y) +
    '" x2="' + round(right.x) + '" y2="' + round(right.y) + '" stroke-dasharray="1.5 1" stroke-width=".45"/>';
  const points = [left, right].map(part => '<circle cx="' + round(part.x) +
    '" cy="' + round(part.y) + '" r=".8" fill="white" stroke-width=".35"/>');
  const bounds = [result.a.bounds, result.b.bounds].map(bound =>
    '<rect x="' + round(bound.left) + '" y="' + round(bound.top) + '" width="' + round(bound.right - bound.left) +
    '" height="' + round(bound.bottom - bound.top) + '" fill="none" stroke-width=".25"/>');
  return '<g aria-hidden="true" fill="none" stroke="' + style + '">' + [...bounds, line, ...points].join("") + "</g>";
}

export function measurementSvg(title, result) {
  const source = svgPage(title, result.scene);
  return source.replace(/<\/svg>$/u, ruler(result) + "</svg>");
}

function tableRows(result) {
  return [result.a, result.b].flatMap(item => {
    const bounds = margins(item, result.scene.paper);
    return [[item.name, show(bounds.spanX), show(bounds.spanY), show(bounds.left), show(bounds.top),
      show(bounds.right), show(bounds.bottom)]];
  });
}

export function measurementGuide(title, result) {
  const headers = ["图元", "宽", "高", "左页边", "上页边", "右页边", "下页边"];
  const make = (name, row) => "<tr>" + row.map(value =>
    "<" + name + ">" + escapeText(value) + "</" + name + ">").join("") + "</tr>";
  const markup = "<table><thead>" + make("th", headers) + "</thead><tbody>" +
    tableRows(result).map(row => make("td", row)).join("") + "</tbody></table>";
  const status = (result.gap < 0 ? "凸痕相交，估算重合 " : "最近实体边缘净距 ") +
    show(Math.abs(result.gap)) + "。当前净距要求 " + show(result.required) + "。";
  return "<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>版面量距</title><style>" +
    "body{margin:1rem auto;max-width:66rem;padding:1rem;font:15px system-ui,sans-serif;color:#234237;}" +
    "th,td{padding:.5rem;border:1px solid #a5b3a4;}table{border-collapse:collapse;width:100%;}" +
    "svg{background:#faf8ef;max-width:100%;height:auto;margin-top:1rem;}th{background:#e0ebe3;}" +
    "</style><h1>" + escapeText(title) + " · 版面量距</h1><p>" + escapeText(status) +
    "</p>" + markup + measurementSvg(title, result) + "</html>";
}
