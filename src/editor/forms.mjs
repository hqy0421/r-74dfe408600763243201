import { escapeText } from "../output/svg.mjs";
import { ANCHORS, ANCHOR_LABELS, formatCells, LIMITS, SHAPES, SHAPE_LABELS } from "../model/document.mjs";

export function option(value, label, selected) {
  return '<option value="' + escapeText(value) + '"' + (value === selected ? " selected" : "") + '>' + escapeText(label) + '</option>';
}

export function field(name, label, value, type = "text", readonly = false) {
  const settings = (type === "number" ? ' step="any"' : ' maxlength="250"') + (readonly ? " readonly" : "");
  return '<label>' + label + '<input required name="' + name + '" type="' + type + '"' + settings
    + ' value="' + escapeText(value) + '"></label>';
}

const number = (name, label, value, readonly = false) => field(name, label, value, "number", readonly);
const shapeField = (options, value) => '<label>形状<select name="shape">'
  + options.map(shape => option(shape, SHAPE_LABELS[shape], value)).join("") + '</select></label>';
const cellText = cells => field("cells", "盲文点号（用空格分单元，0 为空）", formatCells(cells));

function cellEditor(cells, current) {
  const position = '<label>当前单元<select id="cell-position">' + cells.map((mask, i) =>
    option(i, "第 " + (i + 1) + " 格 · " + formatCells([mask]), current)).join("") + '</select></label>';
  const dots = [1, 4, 2, 5, 3, 6].map(n => '<button type="button" data-dot="' + n
    + '" aria-label="第 ' + n + ' 点" aria-pressed="' + Boolean(cells[current] & (1 << (n - 1))) + '">' + n + '</button>').join("");
  return '<fieldset><legend>六点输入</legend>' + position + '<div class="dots">' + dots
    + '</div><div class="cell-controls"><button type="button" data-cell-action="insert"'
    + (cells.length >= LIMITS.cells ? ' disabled' : '') + '>插入一格</button><button type="button" data-cell-action="remove"'
    + (cells.length === 1 ? ' disabled' : '') + '>删除此格</button></div></fieldset>';
}

function bindFields(object, doc) {
  const symbols = (doc?.objects ?? []).filter(item => item.kind === "symbol");
  const select = (end, label) => {
    const current = object.binds?.[end];
    const value = current ? current.object + ":" + current.point : "";
    const options = [option("", "不绑定", value)];
    for (const symbol of symbols) {
      for (const key of Object.keys(ANCHORS[symbol.shape])) {
        options.push(option(symbol.id + ":" + key, symbol.name + " · " + ANCHOR_LABELS[key], value));
      }
    }
    return "<label>" + label + '<select name="bind-' + end + '">' + options.join("") + "</select></label>";
  };
  return '<fieldset><legend>端点绑定</legend>' + select("start", "起点触点") + select("end", "终点触点")
    + '<p class="hint">绑定后线头贴在所选触点：拖动或缩放触符时线头跟随，中间折点不动；'
    + "净距校查只放行触点周围的接触，线途中再碰到同一触符仍会报出。</p></fieldset>";
}

export function objectFields(object, cell, doc) {
  if (!object) return '<p class="hint">选中图元后可以编辑。</p>';
  const label = field("name", "对象名称", object.name);
  const coords = '<div class="fields">' + number("x", "X（毫米）", object.x)
    + number("y", "Y（毫米）", object.y) + '</div>';
  let fields;
  if (object.kind === "braille") {
    fields = coords + cellEditor(object.cells, cell) + cellText(object.cells);
  } else if (object.kind === "line") {
    const bound = index => Boolean(index === 0 && object.binds?.start)
      || Boolean(index === object.points.length - 1 && object.binds?.end);
    const controls = object.points.map((p, i) => '<fieldset><legend>折点 ' + (i + 1)
      + (bound(i) ? "（已绑定触点）" : "") + '</legend><div class="fields">'
      + number("x" + i, "X（毫米）", p.x, bound(i)) + number("y" + i, "Y（毫米）", p.y, bound(i)) + '</div>'
      + (object.points.length > 2 && !bound(i) ? '<button type="button" data-remove-vertex="' + i + '">删除折点</button>' : "") + '</fieldset>').join("");
    fields = '<label>线型<select name="pattern">' + option("solid", "实线", object.pattern)
      + option("dashed", "虚线", object.pattern) + '</select></label>' + number("width", "线宽（毫米）", object.width)
      + bindFields(object, doc)
      + controls + (object.points.length < LIMITS.vertices ? '<button type="button" data-add-vertex>追加折点</button>' : '');
  } else {
    fields = coords + shapeField(SHAPES, object.shape) + number("size", "触符大小（毫米）", object.size);
  }
  return label + fields + '<div class="actions"><button type="submit">应用图元修改</button>'
    + '<button id="remove-object" type="button">删除图元</button></div>';
}

export function legendFields(doc, active) {
  const entry = doc.legend.find(row => row.shape === active);
  if (!entry) return '<p class="hint">当前没有图例条目。</p>';
  return shapeField(SHAPES.filter(shape => shape === active || !doc.legend.some(row => row.shape === shape)), active)
    + field("label", "提示文字", entry.label) + cellText(entry.cells)
    + '<div class="actions"><button type="submit">应用图例</button><button type="button" id="remove-legend">删除条目</button></div>';
}

export function paperFields(doc) {
  return field("title", "图名", doc.title) + '<div class="fields">'
    + number("width", "纸宽（毫米）", doc.paper.width) + number("height", "纸高（毫米）", doc.paper.height)
    + number("margin", "页边（毫米）", doc.paper.margin) + number("gap", "图元净距（毫米）", doc.rules.gap)
    + '</div><button type="submit">应用页面设置</button>';
}
