export function offlineControls(status, update, save) {
  const enabled = "serviceWorker" in navigator && window.isSecureContext;
  if (!enabled) {
    status.textContent = "当前地址可在线编辑";
    update.hidden = true;
    return;
  }
  let registration;
  let reloadAfter = false;
  const set = () => {
    if (!navigator.onLine) status.textContent = "离线编辑";
    else if (navigator.serviceWorker.controller) status.textContent = "已备离线";
    else status.textContent = "正在准备离线编辑";
    update.hidden = !registration?.waiting;
  };

  function watcher(worker) {
    worker?.addEventListener("statechange", set);
  }

  update.addEventListener("click", () => {
    if (!registration?.waiting || !save()) return;
    reloadAfter = true;
    update.disabled = true;
    registration.waiting.postMessage({ type: "apply-fairtouch-update" });
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloadAfter) location.reload();
    else set();
  });
  window.addEventListener("online", set);
  window.addEventListener("offline", set);
  navigator.serviceWorker.register(new URL("../../service-worker.js", import.meta.url)).then(reg => {
    registration = reg;
    reg.addEventListener("updatefound", () => watcher(reg.installing));
    watcher(reg.installing);
    set();
  }).catch(() => {
    status.textContent = "离线准备失败，可继续在线编辑";
  });
}
