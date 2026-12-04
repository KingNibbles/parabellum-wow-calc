const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {test} = require("node:test");
const code = fs.readFileSync("market-history.js", "utf8");
const snapshot = 2_000_000;
const bundle = {snapshot, times: [snapshot - 14400, snapshot - 10800, snapshot - 7200, snapshot],
  items: {14047: [[0, 400, null], [1, 500, 8], [3, 600, 2]], 80: [[1, 700, null]]}};
function fakeMount() {
  const output = {};
  const marker = {setAttribute() {}, removeAttribute() {}};
  const slider = {value: 3, setAttribute(key,value) {this[key]=value;}, addEventListener(event, cb) {this.update=cb;}};
  return {dataset: {}, isConnected: true, output, slider, querySelector(s) {
    return s === "input" && this.innerHTML.includes("history-scrub") ? slider : s === "output" ? output : null;
  }, querySelectorAll() {return [marker];}};
}
function setup(fetch) {
  const scope = {window: {}, fetch};
  vm.runInNewContext(code, scope);
  return scope.window.ParabellumHistory.mountChart;
}

test("price and stock: gaps are not joined, missing stock is never zero", async () => {
  let calls = 0;
  const mountChart = setup(async path => {
    assert.equal(path, `auction-history/31.json?v=${snapshot}`);
    calls++;
    return {ok:true, json:()=>bundle};
  });
  const mount = fakeMount();
  await mountChart(mount, "14047", snapshot, n => n + "c");
  assert.match(mount.innerHTML, /Lowest listed price per item/);
  assert.match(mount.innerHTML, /Units listed/);
  assert.match(mount.innerHTML, /history-line" d="M[^"]+L[^"]+M/);
  assert.match(mount.output.textContent, /Lowest: 600c · Listed: 2/);
  mount.slider.value = 0;
  mount.slider.update();
  assert.match(mount.slider["aria-valuetext"], /Lowest: 400c · Listed: –/);
  mount.slider.value = 2;
  mount.slider.update();
  assert.match(mount.output.textContent, /Lowest: – · Listed: –/);
  await mountChart(fakeMount(), "14047", snapshot, n => n + "c");
  assert.equal(calls, 1);
});
test("stock warmup, old export, and failed fetch recovery are explicit", async () => {
  let calls = 0;
  const mountChart = setup(async () => {
    calls++;
    return {ok: calls > 1, json:()=>bundle};
  });
  const mount = fakeMount();
  await mountChart(mount, "80", 0, String);
  assert.match(mount.textContent, /next auction refresh/);
  assert.equal(calls, 0);
  await mountChart(mount, "80", snapshot, String);
  assert.match(mount.textContent, /Close and reopen/);
  await mountChart(mount, "80", snapshot, String);
  assert.match(mount.innerHTML, /Stock history starts/);
  assert.equal(calls, 2);
});
