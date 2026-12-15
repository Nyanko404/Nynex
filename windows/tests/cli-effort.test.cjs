const test = require("node:test");
const assert = require("node:assert/strict");
const { levels, plan, applyEffort, key, cliLevels } = require("../effort.cjs");
const { command } = require("../cli.cjs");
const f = require("../modelfilter.cjs");
const cliP = (k) => ({ id: "cli-" + k, url: "cli://" + k, cli: true, key: k });

test("各 CLI 的等級白名單，auto 在最前", () => {
  assert.deepEqual(levels("cli://codex", "gpt-x"), ["auto", "low", "medium", "high", "xhigh"]);
  assert.deepEqual(levels("cli://copilot", "gpt-x"), ["auto", "low", "medium", "high", "xhigh"]);
  assert.deepEqual(levels("cli://opencode", "opencode/foo"), ["auto", "low", "medium", "high"]);
  // OpenCode 預設模型或沒有供應商前綴時無法指定 variant
  assert.deepEqual(levels("cli://opencode", "OpenCode"), ["auto"]);
  assert.deepEqual(levels("cli://bad", "x"), ["auto"]);
});
test("ultra、max 映射到各 CLI 最高可用值；auto 不帶參數", () => {
  for (const [k, model, top] of [
    ["codex", "m", "xhigh"],
    ["copilot", "m", "xhigh"],
    ["opencode", "a/b", "high"],
  ])
    for (const w of ["ultra", "max"]) {
      const p = cliP(k);
      assert.equal(plan(p.url, model, w, 0).native, top);
      const body = { model };
      const shown = applyEffort(body, p, { efforts: { [key(p.id, model)]: w } });
      assert.equal(shown, w);
      assert.equal(body.cliEffort, top);
    }
  const body = { model: "m" };
  assert.equal(applyEffort(body, cliP("codex"), { efforts: {} }), "auto");
  assert.ok(!("cliEffort" in body));
  const b2 = { model: "OpenCode" };
  applyEffort(b2, cliP("opencode"), { efforts: { [key("cli-opencode", "OpenCode")]: "high" } });
  assert.ok(!("cliEffort" in b2));
  for (const k of Object.keys(cliLevels)) assert.ok(!cliLevels[k].includes("ultra"));
});
test("command() 依白名單加入參數，白名單外一律拒絕", () => {
  const c = command("codex", "gpt-x", "xhigh");
  assert.equal(c[c.indexOf("-c") + 1], "model_reasoning_effort=xhigh");
  const k = command("copilot", "gpt-x", "high");
  assert.equal(k[k.indexOf("--reasoning-effort") + 1], "high");
  assert.ok(command("opencode", "opencode/foo", "low").includes("opencode/foo#low"));
  for (const k2 of ["codex", "copilot", "opencode"]) {
    assert.ok(!command(k2, "a/b").some((x) => /effort|#/.test(x)));
    assert.ok(!command(k2, "a/b", "auto").some((x) => /effort|#/.test(x)));
    for (const bad of ["ultra", "max", "high; rm -rf", "xhigh\n", "", "none"])
      assert.throws(() => command(k2, "a/b", bad), /不支援/);
  }
  assert.throws(() => command("opencode", "OpenCode", "low"));
});
test("免費判斷", () => {
  for (const id of [
    "opencode/big-pickle-free",
    "openrouter/google/gemma:free",
    "openrouter/openrouter/free",
    "meta/llama:FREE",
    "vendor/free",
  ])
    assert.equal(f.isFree(id), true, id);
  for (const id of [
    "free-something/model",
    "opencode/free-model",
    "anthropic/claude-free",
    "openrouter/google/gemma",
    "free",
    "freedom",
    "",
    null,
  ])
    assert.equal(f.isFree(id), false, String(id));
});
test("隱藏規則、篩選、只保留免費與全部顯示，且可序列化保存", () => {
  const p = { id: "cli-opencode", url: "cli://opencode" };
  const list = ["opencode/a-free", "opencode/b", "openrouter/x:free", "openrouter/gemma-1"];
  let rules = f.setHidden({}, p, ["opencode/b"], true);
  assert.equal(f.isHidden(rules, p, "opencode/b"), true);
  assert.equal(f.isHidden(rules, p, "opencode/a-free"), false);
  assert.deepEqual(f.filterModels(list, { rules, p, scope: "visible" }), [
    "opencode/a-free",
    "openrouter/x:free",
    "openrouter/gemma-1",
  ]);
  assert.deepEqual(f.filterModels(list, { rules, p, free: true }), ["opencode/a-free", "openrouter/x:free"]);
  // 搜尋後全選再隱藏
  const gem = f.filterModels(list, { rules, p, query: " GEMMA " });
  rules = f.setHidden(rules, p, gem, true);
  assert.equal(f.isHidden(rules, p, "openrouter/gemma-1"), true);
  const plan = f.planKeepFree(list, rules, p);
  assert.deepEqual(plan.hide, []);
  assert.deepEqual(plan.show, []);
  assert.equal(plan.free, 2);
  rules = f.setHidden({}, p, ["opencode/a-free"], true);
  const p2 = f.planKeepFree(list, rules, p);
  assert.deepEqual(p2.show, ["opencode/a-free"]);
  assert.deepEqual(p2.hide, ["opencode/b", "openrouter/gemma-1"]);
  rules = f.setHidden(f.setHidden(rules, p, p2.hide, true), p, p2.show, false);
  assert.deepEqual(f.filterModels(list, { rules, p, scope: "visible" }), ["opencode/a-free", "openrouter/x:free"]);
  assert.deepEqual(f.planShowAll(list, rules, p), p2.hide);
  // 重新讀取（儲存為 JSON 再載入）後仍有效
  const reloaded = JSON.parse(JSON.stringify(rules));
  assert.deepEqual(f.filterModels(list, { rules: reloaded, p, scope: "hidden" }), p2.hide);
  // 不同供應商互不影響
  assert.equal(f.isHidden(reloaded, { id: "x", url: "cli://opencode" }, "opencode/b"), false);
});
test("大量清單全選不受分頁限制", () => {
  const p = { id: "cli-opencode", url: "cli://opencode" };
  const list = Array.from({ length: 344 }, (_, i) => "opencode/m" + i + (i % 10 ? "" : "-free"));
  const all = f.filterModels(list, { rules: {}, p });
  const rules = f.setHidden({}, p, all, true);
  assert.equal(f.filterModels(list, { rules, p, scope: "hidden" }).length, 344);
});
