export function node(tag, text, attrs = {}) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  for (const [key, value] of Object.entries(attrs)) result.setAttribute(key, value);
  return result;
}

export function action(text, handler, className = "") {
  const button = node("button", text, { type: "button", class: className });
  button.addEventListener("click", handler);
  return button;
}

export function labeled(name, input) {
  const label = node("label", name);
  label.append(input);
  return label;
}

export function input(kind, value, details = {}) {
  const field = node("input", undefined, { type: kind, ...details });
  field.value = String(value ?? "");
  return field;
}

export function panel(dialog, heading, description, close) {
  const top = node("header", undefined, { class: "ft-tool-heading" });
  const text = node("div");
  text.append(node("h2", heading), node("p", description));
  top.append(text, action("关闭", close ?? (() => dialog.close())));
  return top;
}

export function dataTable(headers, rows) {
  const wrap = node("div", undefined, { class: "ft-table-wrap" });
  const table = node("table", undefined, { class: "ft-data-table" });
  wrap.append(table);
  const title = table.createTHead().insertRow();
  for (const name of headers) title.append(node("th", name, { scope: "col" }));
  const body = table.createTBody();
  rows.forEach(items => {
    const row = body.insertRow();
    items.forEach(value => {
      const cell = row.insertCell();
      if (value instanceof HTMLElement) cell.append(value);
      else cell.textContent = value;
    });
  });
  return wrap;
}

export function download(text, mime, name) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = node("a", undefined, { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
