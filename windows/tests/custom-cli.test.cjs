const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cli = require("../cli.cjs");
const { levels, plan, applyEffort, key } = require("../effort.cjs");
const { purgeProvider, setHidden, isHidden } = require("../modelfilter.cjs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nynex custom "));
const put = (name, text) => {
  const f = path.join(dir, name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return f;
};
// 假的 CLI：stdin 模式輸出 JSON Lines；"--args" 模式把 argv 與最後一個參數以 JSON 回傳。
const script = put(
  "fake-cli.js",
  `
const a = process.argv.slice(2);
if (a[0] === "--list") { console.log(JSON.stringify({ models: [{ model_id: "m-one" }, { model_id: "m/two#x" }, { model_id: "-bad" }] })); process.exit(0); }
if (a[0] === "--ver") { console.log("fake-cli 9.8.7"); process.exit(0); }
if (a[0] === "--fail") { console.error("401 unauthorized"); process.exit(3); }
if (a[0] === "--arg") { console.log(JSON.stringify({ out: { text: a[a.length - 1] }, argv: a })); process.exit(0); }
let s = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (s += c));
process.stdin.on("end", () => {
  console.log("noise line");
  console.log(JSON.stringify({ message: { content: [{ type: "text", text: "R:" }] } }));
  console.log(JSON.stringify({ message: { content: s.trim() + "|" + JSON.stringify(a) } }));
});
`,
);
const SHIM =
  '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\fake-cli.js" %*\r\n';
const shim = put("fake-cli.cmd", SHIM);
const plain = put("plain.cmd", "@echo off\r\necho hi\r\n");
const base = (over = {}) => ({
  id: "abcd1234",
  name: "假 CLI",
  file: process.execPath,
  args: [script],
  input: "stdin",
  output: { mode: "jsonl", path: "message.content" },
  ...over,
});
const entry = (over) => cli.customEntry(cli.normalizeCustom(base(over)));
const ac = () => new AbortController().signal;
const user = (content) => ({ messages: [{ role: "user", content }] });

test("設定驗證：拒絕直譯器與系統殼", () => {
  const sys = process.env.SystemRoot || "C:\\Windows";
  for (const f of [
    path.join(sys, "System32", "cmd.exe"),
    path.join(sys, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    path.join(sys, "System32", "mshta.exe"),
    path.join(sys, "System32", "rundll32.exe"),
    "C:\\x\\pwsh.exe",
    "C:\\x\\wscript.exe",
    "C:\\x\\CSCRIPT.EXE",
    "relative\\tool.exe",
    "C:\\x\\tool.txt",
  ])
    assert.throws(() => cli.normalizeCustom(base({ file: f })), /路徑無效/, f);
  // 改名複製的 node.exe 若叫 cmd.exe 也拒絕
  const fake = path.join(dir, "cmd.exe");
  fs.copyFileSync(process.execPath, fake);
  assert.throws(() => cli.normalizeCustom(base({ file: fake })), /直譯器/);
  assert.equal(cli.normalizeCustom(base()).file.toLowerCase(), fs.realpathSync(process.execPath).toLowerCase());
});
test("設定驗證：環境變數、model、effort、佔位符與欄位", () => {
  for (const env of ["PATH=x", "path=x", "SYSTEMROOT=C:\\", "COMSPEC=x", "NODE_OPTIONS=--inspect", "ELECTRON_RUN_AS_NODE=1", "bad-key=1", "lower=1", "A=1\nB"])
    assert.throws(() => cli.normalizeCustom(base({ env })), /環境變數|不可覆寫/, env);
  assert.deepEqual(cli.normalizeCustom(base({ env: "MY_KEY=v=1\n# c\n_X2=y" })).env, { MY_KEY: "v=1", _X2: "y" });
  for (const m of ["-x", "a b", "a;b", "a$(x)", "x".repeat(201), "a\nb"])
    assert.throws(() => cli.normalizeCustom(base({ defaultModel: m })), /模型/, m);
  assert.equal(cli.normalizeCustom(base({ defaultModel: "a/b:c@1#x+y.z_w-1" })).defaultModel, "a/b:c@1#x+y.z_w-1");
  for (const e of ["a;b", "x;y", "auto", "none", "-x", "a".repeat(40)])
    assert.throws(() => cli.normalizeCustom(base({ effortArgs: "--e {effort}", efforts: e })), /允許值/, e);
  assert.throws(() => cli.normalizeCustom(base({ efforts: "low" })), /同時/);
  assert.throws(() => cli.normalizeCustom(base({ effortArgs: "--e {effort}" })), /同時/);
  assert.throws(() => cli.normalizeCustom(base({ effortArgs: "--e x", efforts: "low" })), /\{effort\}/);
  assert.throws(() => cli.normalizeCustom(base({ input: "arg" })), /\{prompt\}/);
  assert.throws(() => cli.normalizeCustom(base({ args: [script, "{prompt}"] })), /stdin/);
  assert.throws(() => cli.normalizeCustom(base({ modelArgs: "--m {prompt}" })), /不可使用/);
  assert.throws(() => cli.normalizeCustom(base({ listArgs: "ls {model}" })), /不可使用/);
  assert.throws(() => cli.normalizeCustom(base({ modelArgs: "--m x" })), /\{model\}/);
  assert.throws(() => cli.normalizeCustom(base({ output: { mode: "json", path: "" } })), /欄位路徑/);
  assert.throws(() => cli.normalizeCustom(base({ output: { mode: "json", path: "a b;c" } })), /欄位路徑/);
  assert.throws(() => cli.normalizeCustom(base({ timeout: 2 })), /逾時/);
  assert.throws(() => cli.normalizeCustom(base({ name: "" })), /名稱/);
  assert.throws(() => cli.normalizeCustom(base({ args: "[1,2]" })), /每個參數/);
  assert.throws(() => cli.normalizeCustom(base({ args: "[bad" })), /JSON/);
  assert.equal(cli.normalizeCustom(base()).timeout, 180);
  assert.deepEqual(cli.normalizeCustom(base()).versionArgs, ["--version"]);
  // JSON 陣列與單行範本以空白切開
  assert.deepEqual(cli.normalizeCustom(base({ args: JSON.stringify(["a b", "c"]) })).args, ["a b", "c"]);
  assert.deepEqual(cli.normalizeCustom(base({ modelArgs: "--model {model}" })).modelArgs, ["--model", "{model}"]);
  // 載入時略過不合法項目
  assert.equal(cli.loadCustom([base(), { id: "x" }, base({ id: "abcd1234" })]).length, 1);
});
test("預設範本都能通過驗證（以本機 node.exe 代替路徑）", () => {
  for (const t of cli.customTemplates) {
    const c = cli.normalizeCustom({ ...t.config, id: "tpl00001", file: process.execPath });
    assert.ok(c.name && t.verified);
  }
});
test("argv 組裝：佔位符替換、stdin 與參數模式、思考與模型位置", () => {
  const c = cli.normalizeCustom(
    base({
      args: ["run", "--tag={model}", "x"],
      modelArgs: "--model {model}",
      effortArgs: "-c reasoning={effort}",
      efforts: "low,medium,high",
    }),
  );
  // 主參數已含 {model} 時不重複加入模型參數
  assert.deepEqual(cli.buildArgv(c, { model: "m1" }), ["run", "--tag=m1", "x"]);
  assert.throws(() => cli.buildArgv(c, {}), /需要模型/);
  assert.deepEqual(cli.buildArgv(c, { model: "m1", effort: "high" }), ["run", "--tag=m1", "x", "-c", "reasoning=high"]);
  assert.throws(() => cli.buildArgv(c, { model: "m1", effort: "ultra" }), /不支援/);
  assert.throws(() => cli.buildArgv(c, { model: "--evil" }), /模型/);
  const d = cli.normalizeCustom(base({ args: ["-p"], modelArgs: "--model {model}" }));
  assert.deepEqual(cli.buildArgv(d, {}), ["-p"]);
  assert.deepEqual(cli.buildArgv(d, { model: "a/b" }), ["-p", "--model", "a/b"]);
  // 參數模式：額外參數放在 -- 之前，{prompt} 為整個元素或元素內替換，且不二次展開
  const k = cli.normalizeCustom(
    base({ input: "arg", args: ["chat", "--", "{prompt}", "pre-{prompt}"], modelArgs: "--model {model}" }),
  );
  assert.deepEqual(cli.buildArgv(k, { model: "z", prompt: "hi {model} $& $1" }), [
    "chat", "--model", "z", "--", "hi {model} $& $1", "pre-hi {model} $& $1",
  ]);
  // 主參數的 {effort} 沒有等級時，連同前一個單獨旗標一併省略
  const e = cli.normalizeCustom(base({ args: ["run", "--effort", "{effort}", "x"], efforts: "low,high" }));
  assert.deepEqual(cli.buildArgv(e, {}), ["run", "x"]);
  assert.deepEqual(cli.buildArgv(e, { effort: "low" }), ["run", "--effort", "low", "x"]);
});
test("三種輸出解析：純文字、JSON Lines、單一 JSON", () => {
  assert.equal(cli.parseCustomOutput({ mode: "text" }, "\x1b[32m 你好 \x1b[0m\n"), "你好");
  const jl = ['log', '{"text":"a"}', '{"x":1}', '{"text":"b"}', "{bad"].join("\n");
  assert.equal(cli.parseCustomOutput({ mode: "jsonl", path: "text" }, jl), "ab");
  assert.equal(
    cli.parseCustomOutput({ mode: "jsonl", path: "message.content" }, '{"message":{"content":[{"type":"text","text":"X"},{"type":"tool"},"Y"]}}'),
    "XY",
  );
  assert.equal(cli.parseCustomOutput({ mode: "json", path: "result" }, '{"result":" ok "}'), "ok");
  assert.equal(cli.parseCustomOutput({ mode: "json", path: "choices.0.message.content" }, 'prefix {"choices":[{"message":{"content":"C"}}]} tail'), "C");
  assert.equal(cli.parseCustomOutput({ mode: "json", path: "a" }, "not json"), "");
  // 不讀原型鏈
  assert.equal(cli.parseCustomOutput({ mode: "json", path: "constructor.name" }, "{}"), "");
  assert.deepEqual(cli.parseModelList('{"models":[{"model_id":"a"},{"model_id":"-x"},{"id":"b"}]}'), ["a", "b"]);
  assert.deepEqual(cli.parseModelList('["a","a","b c"]'), ["a"]);
  assert.deepEqual(cli.parseModelList("m1\nm2\nhas space\nm1"), ["m1", "m2"]);
});
test("effort 映射：依序對應使用者白名單，超出者用最高值", () => {
  const p = { id: "cli-custom-abcd1234", url: "cli://custom-abcd1234", cli: true, efforts: ["minimal", "low", "medium"] };
  assert.deepEqual(levels(p.url, "m", p.efforts), ["auto", "minimal", "low", "medium"]);
  assert.deepEqual(levels(p.url, "m"), ["auto"]);
  const want = { low: "minimal", medium: "low", high: "medium", xhigh: "medium", max: "medium", ultra: "medium" };
  for (const [w, native] of Object.entries(want)) {
    assert.equal(plan(p.url, "m", w, 0, p.efforts).native, native, w);
    const body = { model: "m" };
    assert.equal(applyEffort(body, p, { efforts: { [key(p.id, "m")]: w } }), w);
    assert.equal(body.cliEffort, native);
  }
  const body = { model: "m" };
  assert.equal(applyEffort(body, p, { efforts: {} }), "auto");
  assert.ok(!("cliEffort" in body));
  // 無範本（無白名單）只有 auto
  const q = { ...p, efforts: [] };
  const b2 = { model: "m" };
  assert.equal(applyEffort(b2, q, { efforts: { [key(q.id, "m")]: "high" } }), "auto");
  assert.ok(!("cliEffort" in b2));
});
test("刪除自訂 CLI 時清除 modelRules 與 effort 設定", () => {
  const p = { id: "cli-custom-abcd1234", url: "cli://custom-abcd1234" };
  const other = { id: "cli-codex", url: "cli://codex" };
  let rules = setHidden({}, p, ["a", "b"], true);
  rules = setHidden(rules, other, ["a"], true);
  const cfg = {
    modelRules: rules,
    efforts: { [key(p.id, "a")]: "high", [key(other.id, "a")]: "low" },
    provider: p.id,
    model: "a",
  };
  const patch = purgeProvider(cfg, p.id);
  assert.equal(isHidden(patch.modelRules, p, "a"), false);
  assert.equal(isHidden(patch.modelRules, other, "a"), true);
  assert.deepEqual(Object.keys(patch.efforts), [key(other.id, "a")]);
  assert.equal(patch.provider, "");
  assert.equal(purgeProvider({ ...cfg, provider: "x" }, p.id).provider, undefined);
});
test("自訂 CLI 目錄項目：id、key、url 與就緒狀態", () => {
  const e = entry({ efforts: "low,high", effortArgs: "--e {effort}" });
  assert.equal(e.id, "cli-custom-abcd1234");
  assert.equal(e.key, "custom-abcd1234");
  assert.equal(e.url, "cli://custom-abcd1234");
  assert.ok(e.ready && e.cli && e.custom);
  const all = cli.catalog({}, [e.custom]);
  assert.equal(all.length, 4);
  assert.equal(all.at(-1).id, e.id);
  assert.equal(cli.catalog({}).length, 3);
});
test("端對端：node.exe 讀 stdin 回傳 JSON Lines，經 run() 取得回覆", async () => {
  const e = entry({
    modelArgs: "--model {model}",
    effortArgs: "--effort {effort}",
    efforts: "low,medium",
  });
  const text = await cli.run(e, { model: e.name, messages: [{ role: "user", content: "你好 世界" }] }, ac());
  assert.match(text, /^R:你好 世界\|\[/);
  const argv = JSON.parse(text.slice(text.indexOf("|") + 1));
  assert.deepEqual(argv, []);
  const t2 = await cli.run(e, { model: "m/x", cliEffort: "medium", messages: [{ role: "system", content: "S" }, { role: "user", content: "Q" }] }, ac());
  assert.match(t2, /\[system\]\nS\n\n\[user\]\nQ\|/);
  assert.deepEqual(JSON.parse(t2.slice(t2.lastIndexOf("|") + 1)), ["--model", "m/x", "--effort", "medium"]);
  // 預設模型
  const d = entry({ modelArgs: "--model {model}", defaultModel: "dflt" });
  const t3 = await cli.run(d, { model: d.name, messages: [{ role: "user", content: "x" }] }, ac());
  assert.deepEqual(JSON.parse(t3.slice(t3.lastIndexOf("|") + 1)), ["--model", "dflt"]);
});
test("端對端：CLI 失敗時只回固定診斷，不洩漏原始輸出", async () => {
  const e = entry({ args: [script, "--fail"] });
  await assert.rejects(cli.run(e, user("SECRET-PROMPT"), ac()), (err) => {
    assert.match(err.message, /登入/);
    assert.ok(!err.message.includes("SECRET-PROMPT") && !err.message.includes("unauthorized"));
    return true;
  });
});
test("端對端：逾時會終止子程序", async () => {
  const slow = put("slow.js", "setTimeout(()=>{}, 20000); process.stdin.resume();");
  const e = entry({ args: [slow], timeout: 5 });
  e.custom.timeout = 1; // 測試用：略過最小值檢查直接縮短
  const t0 = Date.now();
  await assert.rejects(cli.run(e, user("x"), ac()), /逾時/);
  assert.ok(Date.now() - t0 < 8000);
});
const nasty = "a b  \"q\" 'single' & | < > % ^ ! \\ `x` $(y) 中文 ;end";
test("端對端：{prompt} 參數模式含空白、引號與 &|<>%^! 原封不動（node.exe）", async () => {
  const e = entry({
    input: "arg",
    args: [script, "--arg", "--", "{prompt}"],
    output: { mode: "json", path: "out.text" },
  });
  assert.equal(await cli.run(e, user(nasty), ac()), nasty);
});
test("端對端：.cmd shim 解析為 node 進入點，{prompt} 參數同樣原封不動", async () => {
  const c = cli.normalizeCustom({ ...base({ file: shim }), args: ["--arg", "--", "{prompt}"], input: "arg", output: { mode: "json", path: "out.text" } });
  const e = cli.customEntry(c);
  assert.equal(cli.resolveTarget(e.key, shim).kind, "node");
  assert.ok(e.ready);
  assert.equal(await cli.run(e, user(nasty), ac()), nasty);
  // stdin 模式經 shim 也正常
  const s = cli.customEntry(cli.normalizeCustom({ ...base({ file: shim }), args: [] }));
  assert.match(await cli.run(s, user("hi"), ac()), /^R:hi\|\[\]$/);
});
test(".cmd 只能退回 cmd.exe 時：{prompt} 參數模式被拒，stdin 仍可用嚴格參數", async () => {
  const c = cli.normalizeCustom({ ...base({ file: plain }), args: ["{prompt}"], input: "arg" });
  const e = cli.customEntry(c);
  assert.equal(cli.resolveTarget(e.key, plain).kind, "cmd");
  assert.equal(e.ready, false);
  assert.match(e.note, /stdin/);
  await assert.rejects(cli.run(e, user("x"), ac()), /\{prompt\} 參數模式不允許/);
  // stdin 模式下含特殊字元的參數仍被 cmd.exe 退回方案拒絕
  const s = cli.customEntry(cli.normalizeCustom({ ...base({ file: plain }), args: ["a&b"] }));
  await assert.rejects(cli.run(s, user("x"), ac()), /cmd\.exe/);
});
test("模型清單與版本指令", async () => {
  const c = cli.normalizeCustom(base({ args: [script], listArgs: [script, "--list"], versionArgs: [script, "--ver"] }));
  assert.deepEqual(await cli.customModels(c), ["m-one", "m/two#x"]);
  assert.equal(await cli.customVersion(c), "9.8.7");
  await assert.rejects(cli.customModels(cli.normalizeCustom(base())), /未設定模型清單/);
  assert.match(cli.CUSTOM_LOGIN_HINT, /終端機/);
});
test("內建 CLI 不受影響：valid 與路徑檢查仍只接受內建 key", () => {
  assert.equal(cli.valid("custom-abcd1234"), false);
  assert.equal(cli.isCustomKey("custom-abcd1234"), true);
  assert.equal(cli.isCustomKey("custom-"), false);
  assert.equal(cli.resolveExe("codex", process.execPath), "");
});
