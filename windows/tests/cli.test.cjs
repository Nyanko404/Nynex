const test = require("node:test");
const assert = require("node:assert/strict");
const { command, parse, inputFor, failure, resolveExe } = require("../cli.cjs");
test("Copilot 使用 stdin，避免固定提示取代對話或不合法的拒絕規則", () => {
  const args = command("copilot");
  assert.ok(
    !args.includes("*") && !args.includes("-p") && !args.includes("--prompt"),
  );
  assert.ok(args.includes("--available-tools") && args.includes("--deny-tool"));
  for (const key of ["shell", "write", "read", "url"])
    assert.ok(args.includes(key));
  assert.ok(!args.some((x) => x.startsWith("--allow-all")));
});
test("多輪對話保留繁中及換行，排除統計、檔名等欄位", () => {
  const messages = [
    { role: "system", content: "繁體中文" },
    { role: "user", content: "青竹731", files: ["private.txt"] },
    { role: "assistant", content: "知道了" },
    { role: "user", content: "重述\n暗號" },
  ];
  const data = inputFor("copilot", messages);
  assert.deepEqual(
    JSON.parse(data.slice(data.indexOf("\n") + 1)),
    messages.map(({ role, content }) => ({ role, content })),
  );
  assert.ok(!data.includes("private.txt"));
  assert.equal(JSON.parse(inputFor("codex", messages)).length, 4);
});
test("各種 CLI 錯誤能區分且不公開原始日誌", () => {
  for (const [msg, reason] of [
    ["Invalid --deny-tool value. Error: Invalid rule format: *", "不相容"],
    ["401 unauthorized", "登入"],
    ["429 too many requests", "頻繁"],
    ["quota exceeded", "額度"],
    ["network error", "網路"],
    ["TLS certificate failed", "憑證"],
    ["403 forbidden", "權限"],
    ["not a known error", "結束碼 1"],
  ]) {
    const message = failure(
      "Copilot",
      1,
      msg + " Bearer hidden-private-string",
    ).message;
    assert.ok(message.includes(reason), message);
    assert.ok(!message.includes("hidden-private-string"));
  }
  assert.match(failure("Copilot", 0, "").message, /未收到文字/);
});
test("其他 CLI 輸出處理及路徑驗證不受影響", () => {
  assert.equal(
    parse(
      "opencode",
      '{"type":"reasoning","part":{"text":"skip"}}\n{"type":"text","part":{"text":"保留"}}',
    ),
    "保留",
  );
  assert.equal(parse("codex", " abc\n"), "abc");
  assert.equal(resolveExe("copilot", "cmd.exe"), "");
  assert.throws(() => command("bad"));
});

test("CLI 模型清單排除隱藏、重複及無效項目", () => {
  const { modelIds } = require("../cli.cjs");
  assert.deepEqual(
    modelIds(
      "opencode",
      "opencode/foo\ngithub-copilot/bar\nopencode/foo\nhttps://bad\nDone",
    ),
    ["opencode/foo", "github-copilot/bar"],
  );
  assert.deepEqual(
    modelIds(
      "codex",
      JSON.stringify({
        models: [{ slug: "example" }, { slug: "hide", visibility: "hide" }],
      }),
    ),
    ["example"],
  );
  assert.deepEqual(
    modelIds("copilot", {
      models: [{ id: "auto" }, { id: "example" }, { id: "--invalid" }],
    }),
    ["auto", "example"],
  );
});
test("CLI 送出時使用選定模型", () => {
  for (const [key, model] of [
    ["codex", "demo"],
    ["copilot", "example"],
    ["opencode", "opencode/test"],
  ]) {
    const args = command(key, model);
    assert.equal(args[args.indexOf("--model") + 1], model);
    assert.throws(() => command(key, "--help"));
  }
});

// ---- npm shim / .cmd 啟動目標解析 ----
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { resolveTarget, launchSpec, checkPath, parseShim } = require("../cli.cjs");
const SHIM = (rel) =>
  '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\' +
  rel +
  '" %*\r\n';
function tmp(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), name || "nynex t-"));
}
function put(f, text = "x") {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return f;
}
test(".exe 路徑通過，且含空白與引號可用", () => {
  const d = tmp("nynex 空白 ");
  const exe = put(path.join(d, "codex.exe"));
  assert.equal(resolveExe("codex", exe).toLowerCase(), fs.realpathSync(exe).toLowerCase());
  assert.equal(resolveExe("codex", '  "' + exe + '"  ').toLowerCase(), fs.realpathSync(exe).toLowerCase());
  const t = resolveTarget("codex", '"' + exe + '"');
  assert.equal(t.kind, "exe");
  assert.deepEqual(launchSpec("codex", exe, ["--version"]).args, ["--version"]);
});
test("拒絕 cmd.exe、powershell.exe、不存在路徑與錯誤檔名", () => {
  for (const f of [
    "C:\\Windows\\System32\\cmd.exe",
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    "cmd.exe",
    "C:\\no\\such\\dir\\codex.exe",
    "C:\\no\\such\\dir\\codex.cmd",
    "C:\\Windows\\notepad.exe",
  ]) {
    assert.equal(resolveExe("codex", f), "", f);
    assert.ok(checkPath("codex", f).error);
  }
  assert.match(checkPath("codex", "C:\\x\\opencode.exe").error, /檔名不符/);
  assert.match(checkPath("codex", "C:\\no\\such\\codex.cmd").error, /找不到檔案/);
  assert.throws(() => launchSpec("codex", "C:\\Windows\\System32\\cmd.exe", []), /檔名不符/);
});
test("codex.cmd 解析為套件內原生 exe", () => {
  const d = tmp();
  const cmd = put(path.join(d, "codex.cmd"), SHIM("node_modules\\@openai\\codex\\bin\\codex.js"));
  put(path.join(d, "node_modules", "@openai", "codex", "bin", "codex.js"));
  put(path.join(d, "node_modules", "@openai", "codex", "package.json"), "{}");
  const triple = process.arch === "arm64" ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
  const plat = process.arch === "arm64" ? "codex-win32-arm64" : "codex-win32-x64";
  const native = put(
    path.join(d, "node_modules", "@openai", "codex", "node_modules", "@openai", plat, "vendor", triple, "bin", "codex.exe"),
  );
  const t = resolveTarget("codex", cmd);
  assert.equal(t.kind, "native");
  assert.equal(t.command.toLowerCase(), fs.realpathSync(native).toLowerCase());
  // 無副檔名 shim 與 .ps1 改找同名 .cmd
  assert.equal(resolveTarget("codex", path.join(d, "codex")).kind, "native");
  assert.equal(resolveTarget("codex", path.join(d, "codex.ps1")).kind, "native");
  assert.deepEqual(launchSpec("codex", cmd, ["exec", "-"]).args, ["exec", "-"]);
});
test("shim 內容解析：無原生 exe 時以 node 執行 JS 進入點", () => {
  const d = tmp();
  const cmd = put(path.join(d, "opencode.cmd"), SHIM("node_modules\\opencode-ai\\bin\\opencode.js"));
  const js = put(path.join(d, "node_modules", "opencode-ai", "bin", "opencode.js"));
  assert.equal(parseShim(cmd).toLowerCase(), fs.realpathSync(js).toLowerCase());
  const node = put(path.join(d, "node.exe"));
  const t = resolveTarget("opencode", cmd);
  assert.equal(t.kind, "node");
  assert.equal(t.command.toLowerCase(), fs.realpathSync(node).toLowerCase());
  assert.equal(path.basename(t.args[0]), "opencode.js");
  const spec = launchSpec("opencode", cmd, ["models"]);
  assert.deepEqual(spec.args.slice(1), ["models"]);
});
test("shim 解析失敗時退回 cmd.exe，只允許嚴格驗證的參數", () => {
  const d = tmp("nynex 空白 ");
  const cmd = put(path.join(d, "copilot.cmd"), "@echo off\r\necho hi\r\n");
  const t = resolveTarget("copilot", cmd);
  assert.equal(t.kind, "cmd");
  assert.match(path.basename(t.command).toLowerCase(), /^cmd\.exe$/);
  const spec = launchSpec("copilot", cmd, ["--version"]);
  assert.equal(spec.options.windowsVerbatimArguments, true);
  assert.deepEqual(spec.args.slice(0, 3), ["/d", "/s", "/c"]);
  assert.equal(spec.args[3], '"' + '"' + t.shim + '"' + " --version" + '"');
  // 使用者文字或含空白、特殊字元的參數一律拒絕
  for (const bad of ["a b", "x&calc", "$(x)", "\"q\"", "%PATH%", "聊天"])
    assert.throws(() => launchSpec("copilot", cmd, [bad]), /cmd\.exe/);
  // 路徑含特殊字元時不走 cmd.exe
  const d2 = tmp("nynex&x-");
  const cmd2 = put(path.join(d2, "codex.cmd"), "@echo off\r\n");
  assert.equal(resolveTarget("codex", cmd2).command, "");
});
test("本機 codex.cmd 實際執行 --version（若已安裝）", async (t) => {
  const f = path.join(process.env.APPDATA || "", "npm", "codex.cmd");
  if (!fs.existsSync(f)) return t.skip("本機未安裝 codex");
  const v = await require("../cli.cjs").version("codex", f);
  assert.match(v, /^\d+\.\d+\.\d+/);
});
