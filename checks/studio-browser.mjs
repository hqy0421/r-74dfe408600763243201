import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fairTouchServer } from '../server.mjs';

async function until(predicate, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await predicate()) return;
    await delay(70);
  }
  throw new Error('Timed out: ' + description);
}

async function connect(child) {
  let info = '';
  let failure;
  child.stderr.on('data', chunk => { info += chunk; });
  child.once('error', error => { failure = error; });
  await until(() => {
    if (failure) throw failure;
    return info.includes('DevTools listening on ws://127.0.0.1:');
  }, 'local browser started');
  const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(info)[1];
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const socket = new WebSocket(tabs.find(item => item.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    if (pending.has(result.id)) pending.get(result.id)(result);
  });
  async function send(method, params = {}) {
    const id = ++sequence;
    let timer;
    const reply = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Browser request timed out: ' + method)), 8_000);
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(id);
    });
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  }
  return {
    close: () => socket.close(), send,
    async evaluate(action) {
      const outcome = await send('Runtime.evaluate', {
        expression: '(' + action.toString() + ')()', returnByValue: true, awaitPromise: true,
      });
      if (outcome.exceptionDetails) throw new Error(outcome.exceptionDetails.exception?.description ?? outcome.exceptionDetails.text);
      return outcome.result.value;
    },
  };
}

const directory = await mkdtemp(join(tmpdir(), "fairtouch-browser-"));
const server = fairTouchServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const browser = spawn(process.env.CHROMIUM_BIN ?? "chromium", [
  "--headless", "--disable-gpu", "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
  "--user-data-dir=" + join(directory, "profile"), "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const stopped = new Promise(resolve => browser.once("close", resolve));
let page;
try {
  page = await connect(browser);
  const evaluate = page.evaluate;
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
  });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await page.send("Page.navigate", { url: origin });
  await until(() => evaluate(() => navigator.serviceWorker.controller && document.querySelector("#board svg")), "offline editor");
  const initial = await evaluate(() => {
    const [width, height] = document.querySelector("#board svg").getAttribute("viewBox").split(" ").slice(2);
    return { width, height, touchPoints: navigator.maxTouchPoints, layoutWidth: document.documentElement.scrollWidth,
      ready: !document.querySelector("#download").disabled };
  });
  assert.deepEqual(initial, { width: "148", height: "180", touchPoints: 1, layoutWidth: 390, ready: true });

  const button = await evaluate(() => {
    const target = document.querySelector("#lesson-shelf");
    target.scrollIntoView({ block: "center" });
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [button] });
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await until(() => evaluate(() => document.querySelector("#ft-workbench[open] h2")?.textContent.includes("教材")), "touch opened shelf");
  const saved = await evaluate(() => {
    const modal = document.querySelector("#ft-workbench");
    const click = name => [...modal.querySelectorAll("button")].find(item => item.textContent === name).click();
    click("新建教材");
    click("把画板页另存一页");
    click("保存到教材架");
    const receipt = modal.querySelector("[role=status]").textContent;
    modal.close();
    return receipt;
  });
  assert.match(saved, /已保存/);

  assert.equal(await evaluate(() => {
    document.querySelector("#press-proof").click();
    const modal = document.querySelector("#ft-workbench");
    for (const caption of ["设备", "校阅人"]) {
      const field = [...modal.querySelectorAll("label")].find(item => item.textContent === caption).querySelector("input");
      field.value = "课堂试用";
    }
    [...modal.querySelectorAll("button")].find(item => item.textContent === "生成试压卡").click();
    const graphic = modal.querySelector(".press-sheet svg")?.getAttribute("viewBox");
    modal.close();
    return graphic;
  }), "0 0 148 180");
  assert.match(await evaluate(() => {
    document.querySelector("#measure-layout").click();
    const modal = document.querySelector("#ft-workbench");
    const output = modal.textContent;
    modal.close();
    return output;
  }), /mm/);
  assert.equal(await evaluate(() => {
    document.querySelector("#preflight-report").click();
    const modal = document.querySelector("#ft-workbench");
    const status = modal.querySelector("[role=status]").textContent;
    modal.close();
    return status;
  }), "当前工作稿通过校查。");
  assert.equal(await evaluate(() => {
    document.querySelector("#teaching-guide").click();
    const modal = document.querySelector("#ft-workbench");
    for (const name of ["登记讲解步骤", "从第一项开始"]) {
      [...modal.querySelectorAll("button")].find(item => item.textContent === name).click();
    }
    const state = !modal.querySelector(".step-status").textContent.includes("尚无");
    modal.close();
    return state;
  }), true);
  await evaluate(async () => {
    const { waterCycle } = await import("/fixtures/water-cycle.mjs");
    const { encodeDraft } = await import("/src/storage/drafts.mjs");
    document.querySelector("#compare-layout").click();
    const field = document.querySelector("#ft-workbench input[type=file]");
    const transfer = new DataTransfer();
    const earlier = waterCycle();
    earlier.objects[4].x += 6;
    transfer.items.add(new File([encodeDraft(earlier)], "old-draft.json", { type: "application/json" }));
    field.files = transfer.files;
    field.dispatchEvent(new Event("change"));
  });
  await until(() => evaluate(() => document.querySelectorAll(".revision-art svg").length === 2 &&
    document.querySelector("#ft-workbench").textContent.includes("凸痕改动")), "revision comparison");
  await evaluate(() => document.querySelector("#ft-workbench").close());

  server.closeAllConnections();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await assert.rejects(fetch(origin));
  await page.send("Page.navigate", { url: origin + "/?reopen=without-server" });
  await until(() => evaluate(() => location.search === "?reopen=without-server" &&
    navigator.serviceWorker.controller && document.querySelector("#board svg")), "worker serves page without server");
  assert.match(await evaluate(() => {
    document.querySelector("#lesson-shelf").click();
    return document.querySelector("#ft-workbench tbody")?.textContent ?? document.querySelector("#ft-workbench").textContent;
  }), /水循环/);
  process.stdout.write("FairTouch · mobile touch, lesson persistence, proof, measurements, revisions and offline reload passed.\n");
} finally {
  page?.close();
  browser.kill();
  await stopped;
  server.closeAllConnections();
  if (server.listening) server.close();
  await rm(directory, { recursive: true, force: true, maxRetries: 8 });
}

