const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { spawn } = require("node:child_process");
const { cliLevels } = require("./effort.cjs");
const names = {
  opencode: "OpenCode",
  copilot: "GitHub Copilot",
  codex: "Codex",
};
const valid = (k) => Object.hasOwn(names, k);
// 自訂 CLI 的 key 為 custom-<id>（id 為 4-16 位小寫英數）。
const isCustomKey = (k) => typeof k === "string" && /^custom-[a-z0-9]{4,16}$/.test(k);
const label = (k) => (valid(k) ? names[k] : "自訂 CLI");
const WRAPPER_EXT = [".cmd", ".bat"];
// 各 CLI 在 npm 套件中的原生執行檔所在套件（依平台）。
const nativePackages = {
  codex: ["@openai/codex-win32-x64", "@openai/codex-win32-arm64"],
  copilot: ["@github/copilot-win32-x64", "@github/copilot-win32-arm64"],
  opencode: ["opencode-windows-x64", "opencode-windows-arm64"],
};
function isFile(f) {
  try {
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
}
// Desktop 將 CLI 放在版本子目錄，避免誤啟動同資料夾的圖形介面。
function cliNames(k) {
  return k === "opencode" ? ["opencode-cli", "opencode"] : [k];
}
function fromDirectory(k, dir) {
  const dirs = [dir];
  if (k === "opencode") {
    const root = path.basename(dir).toLowerCase() === "ai.opencode.desktop"
      ? path.join(dir, "cli") : dir;
    if (root !== dir) dirs.push(root);
    if (path.basename(root).toLowerCase() === "cli") {
      try {
        const versions = fs.readdirSync(root).filter(v => /^v?\d+\.\d+\.\d+(?:-[\w.-]+)?$/i.test(v));
        for (const v of versions.sort((a,b) => b.localeCompare(a,"en",{numeric:true})))
          dirs.push(path.join(root,v));
      } catch {}
    }
  }
  for (const d of dirs)
    for (const name of cliNames(k))
      for (const ext of [".exe", ".cmd", ".bat"]) {
        const f = path.join(d, name + ext);
        if (fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return f;
      }
  return "";
}
function checkPath(k, file) {
  if (isCustomKey(k)) return checkCustomPath(file);
  if (!valid(k)) return { file: "", error: "未知 CLI" };
  if (typeof file !== "string" || !file.trim())
    return { file: "", error: "尚未指定路徑" };
  let raw = file.trim().replace(/^(["'])(.+)\1$/, "$2")
    .replace(/^%(APPDATA|LOCALAPPDATA|USERPROFILE)%/i, (s,n) => process.env[n.toUpperCase()] || s)
    .replace(/^~(?=[\\/])/, () => os.homedir());
  if (!/^[A-Za-z]:[\\/]/.test(raw))
    return { file: "", error: "請輸入含磁碟機代號的完整路徑" };
  try {
    if (fs.statSync(raw, { throwIfNoEntry: false })?.isDirectory()) {
      const found = fromDirectory(k, raw);
      if (!found) return { file: "", error: "資料夾內找不到 " + cliNames(k).join(" 或 ") + " 的啟動檔" };
      raw = found;
    }
  } catch { return { file: "", error: "無法讀取指定路徑：" + raw }; }
  const base = path.basename(raw).toLowerCase();
  const stem = path.parse(base).name;
  let candidate = raw;
  if (cliNames(k).includes(stem) && (base === stem || base === stem + ".ps1")) {
    // npm 同目錄的無副檔名 shim 或 .ps1：改找同名 .cmd。
    candidate = path.join(path.dirname(raw), stem + ".cmd");
  } else if (!cliNames(k).includes(stem) || ![".exe", ".cmd", ".bat"].includes(path.extname(base))) {
    return {
      file: "",
      error: "檔名不符，請選擇 " + cliNames(k).join(" 或 ") + " 的 .cmd、.exe 或 .bat（目前：" + base + "）",
    };
  }
  let real;
  try {
    real = fs.realpathSync(candidate);
  } catch (e) {
    return { file: "", error: "找不到檔案：" + candidate };
  }
  try {
    if (!fs.statSync(real).isFile())
      return { file: "", error: "不是檔案：" + real };
  } catch {
    return { file: "", error: "找不到檔案：" + real };
  }
  const ext = path.extname(real).toLowerCase();
  if (ext !== ".exe" && !WRAPPER_EXT.includes(ext))
    return { file: "", error: "副檔名需為 .exe 或 .cmd（實際路徑：" + real + "）" };
  return { file: real, error: "" };
}
function resolveExe(k, file) {
  return checkPath(k, file).file;
}
// 在 PATH 中找絕對路徑且存在的 node.exe。
function findNode(shimDir) {
  const list = [];
  if (shimDir) list.push(shimDir);
  list.push(...(process.env.PATH || "").split(";"));
  for (const dir of list) {
    if (!dir) continue;
    const f = path.join(dir.replaceAll('"', ""), "node.exe");
    if (path.isAbsolute(f) && isFile(f)) return f;
  }
  return "";
}
// 解析 npm cmd-shim：取出 "%dp0%\...\xxx.js" 進入點。
function parseShim(cmdFile) {
  let text;
  try {
    if (fs.statSync(cmdFile).size > 262144) return "";
    text = fs.readFileSync(cmdFile, "utf8");
  } catch {
    return "";
  }
  const re = /"%(?:~dp0|dp0%)[\\/]*([^"%\r\n]+?\.(?:c|m)?js)"/gi;
  let rel = "",
    m;
  while ((m = re.exec(text))) rel = m[1];
  if (!rel) return "";
  const dir = path.dirname(cmdFile);
  const js = path.resolve(dir, rel.replaceAll("/", "\\"));
  const inside = path.relative(dir, js);
  if (inside.startsWith("..") || path.isAbsolute(inside)) return "";
  return isFile(js) ? js : "";
}
// 尋找 npm 套件內的原生執行檔。
function findNative(k, shimDir, js) {
  if (!nativePackages[k]) return "";
  const triple =
    process.arch === "arm64" ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
  const plat = nativePackages[k].filter((p) =>
    process.arch === "arm64" ? p.endsWith("arm64") : p.endsWith("x64"),
  );
  const roots = [];
  if (js) {
    let dir = path.dirname(js);
    while (dir.length > shimDir.length && dir !== path.dirname(dir)) {
      if (isFile(path.join(dir, "package.json"))) {
        roots.push(dir);
        break;
      }
      dir = path.dirname(dir);
    }
  }
  const pkgDirs = {
    codex: "@openai/codex",
    copilot: "@github/copilot",
    opencode: "opencode-ai",
  };
  roots.push(path.join(shimDir, "node_modules", pkgDirs[k]));
  const bases = [];
  for (const r of roots) {
    bases.push(r);
    for (const p of plat) bases.push(path.join(r, "node_modules", p));
  }
  for (const p of plat) bases.push(path.join(shimDir, "node_modules", p));
  const exe = k + ".exe";
  for (const b of bases)
    for (const rel of [
      ["vendor", triple, k, exe],
      ["vendor", triple, "bin", exe],
      ["vendor", triple, exe],
      ["bin", exe],
      [exe],
    ]) {
      const f = path.join(b, ...rel);
      if (isFile(f)) return f;
    }
  return "";
}
function cmdExe() {
  return path.join(process.env.SystemRoot || "C:\\Windows", "System32", "cmd.exe");
}
// 解析啟動目標：輸入使用者路徑，輸出 { command, args(前綴), display, kind, error }。
function resolveTarget(k, file) {
  const { file: real, error } = checkPath(k, file);
  if (!real) return { command: "", args: [], display: "", kind: "", error };
  const ext = path.extname(real).toLowerCase();
  if (ext === ".exe")
    return { command: real, args: [], display: real, kind: "exe", error: "" };
  const shimDir = path.dirname(real);
  const js = parseShim(real);
  const native = findNative(k, shimDir, js);
  if (native)
    return { command: native, args: [], display: real, kind: "native", error: "" };
  let nodeError = "";
  if (js) {
    const node = findNode(shimDir);
    if (node)
      return { command: node, args: [js], display: real, kind: "node", error: "" };
    nodeError = "找不到 node.exe（shim 目錄與 PATH 皆無）";
  } else {
    nodeError = "無法解析 npm shim：" + real;
  }
  const cmd = cmdExe();
  if (/[%^&|<>!"\r\n]/.test(real) || !isFile(cmd))
    return {
      command: "",
      args: [],
      display: real,
      kind: "",
      error: nodeError + "，且路徑含特殊字元無法改用 cmd.exe",
    };
  return {
    command: cmd,
    args: [],
    display: real,
    kind: "cmd",
    shim: real,
    error: "",
    note: nodeError,
  };
}
// 依解析結果建立 spawn/execFile 參數；cmd.exe 退回方案只接受嚴格驗證的參數。
function launchSpec(k, file, args) {
  const t = resolveTarget(k, file);
  if (!t.command) throw Error(t.error || "找不到可執行的 " + label(k));
  if (t.kind !== "cmd")
    return { command: t.command, args: [...t.args, ...args], options: {} };
  // 僅允許程式內固定的 OpenCode 引導語含空白，使用者訊息走 stdin。
  const fixed = k === "opencode" ? baseCommand(k).at(-1) : null;
  for (const a of args)
    if (typeof a !== "string" || (a !== fixed && !/^[A-Za-z0-9._:/@=-]+$/.test(a)))
      throw Error(
        "此 " +
          label(k) +
          " 只能透過 cmd.exe 啟動（" +
          t.note +
          "），含特殊字元的參數不允許。請改指定 " +
          k +
          ".exe。",
      );
  return {
    command: t.command,
    args: [
      "/d",
      "/s",
      "/c",
      '"' + ['"' + t.shim + '"', ...args.map(a => a === fixed ? JSON.stringify(a) : a)].join(" ") + '"',
    ],
    options: { windowsVerbatimArguments: true },
  };
}
function spawnError(name, e) {
  return Error(
    "無法啟動 " + name + "（" + (e && e.code ? e.code : "未知錯誤") + "），請檢查路徑與權限。",
  );
}
function detect(k) {
  const dirs = [
    ...(process.env.PATH || "").split(";"),
    path.join(process.env.APPDATA || "", "npm"),
    path.join(process.env.USERPROFILE || "", ".opencode", "bin"),
  ];
  if (k === "copilot")
    dirs.unshift(path.join(process.env.LOCALAPPDATA || "", "GitHubCopilotCLI"));
  if (k === "codex") dirs.unshift(path.join(process.env.APPDATA || "", "npm"));
  if (k === "codex") dirs.push(path.dirname(process.execPath));
  if (k === "opencode") dirs.push(
    path.join(process.env.APPDATA || "", "ai.opencode.desktop", "cli"),
    path.join(os.homedir(), ".openmausbot", "tools", "standalone", "opencode", "bin"),
  );
  for (const dir of dirs) {
    if (!dir || /copilot-shim/i.test(dir)) continue;
    const file = resolveExe(k, dir.replaceAll('"', ""));
    if (file) return file;
  }
  return "";
}
function catalog(paths, custom = []) {
  const builtin = Object.entries(names).map(([key, name]) => {
    const file = paths[key] || "";
    return {
      id: "cli-" + key,
      key,
      name,
      file,
      ready: !!resolveTarget(key, file).command,
      cli: true,
      model: name,
      models: [name],
      keys: [],
      url: "cli://" + key,
    };
  });
  return [...builtin, ...custom.map(customEntry)];
}
// 僅透過標準輸入傳送對話，不把訊息串接到命令列。
function validModel(key, id) {
  return (
    typeof id === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9_.:/+@-]{0,199}$/.test(id) &&
    (key !== "opencode" || /^[^/]+\/.+/.test(id))
  );
}
function modelIds(key, output) {
  const raw =
    key === "opencode"
      ? output
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter((x) => !x.includes("://"))
      : (key === "codex" ? JSON.parse(output).models : output.models)
          .filter(
            (m) =>
              m.visibility !== "hide" &&
              m.visibility !== "hidden" &&
              m.policy?.state !== "disabled" &&
              m.model_picker_enabled !== false,
          )
          .map((m) => m.slug || m.id);
  return [...new Set(raw.filter((x) => validModel(key, x)))];
}
// Copilot SDK 的標準輸入輸出協定，僅查模型，不建立對話或開網路監聽埠。
function copilotModels(spec, opts) {
  return new Promise((resolve, reject) => {
    const child = spawn(spec.command, spec.args, { ...opts, ...spec.options });
    let data = Buffer.alloc(0),
      done = false;
    const timer = setTimeout(() => end(), 20000);
    function end(result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill();
      if (result) resolve(result);
      else reject(Error("無法取得 Copilot 模型清單"));
    }
    child.once("error", () => end());
    child.once("close", () => end());
    child.stdin.on("error", () => end());
    child.stderr.resume();
    child.stdout.on("data", (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (data.length > 4000000) return end();
      while (!done) {
        const pos = data.indexOf("\r\n\r\n");
        if (pos < 0) return;
        const len = Number(
          /Content-Length:\s*(\d+)/i.exec(
            data.subarray(0, pos).toString(),
          )?.[1],
        );
        if (!Number.isSafeInteger(len) || len <= 0 || len > 4000000)
          return end();
        if (data.length < pos + 4 + len) return;
        try {
          const msg = JSON.parse(
            data.subarray(pos + 4, pos + 4 + len).toString(),
          );
          data = data.subarray(pos + 4 + len);
          if (msg.id === 1) return end(msg.result);
        } catch {
          return end();
        }
      }
    });
    const q = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "models.list",
      params: {},
    });
    child.stdin.write(
      "Content-Length: " + Buffer.byteLength(q) + "\r\n\r\n" + q,
    );
  });
}
async function listModels(key, file) {
  const t = resolveTarget(key, file);
  if (!t.command) throw Error(t.error || "請先儲存 CLI 路徑");
  const env = {
    ...process.env,
    NO_COLOR: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
  };
  for (const k of [
    "OPENAI_API_KEY",
    "GITHUB_TOKEN",
    "GH_TOKEN",
    "COPILOT_GITHUB_TOKEN",
    "CODEX_API_KEY",
    "ELECTRON_RUN_AS_NODE",
  ])
    delete env[k];
  const opts = { windowsHide: true, shell: false, cwd: os.tmpdir(), env };
  try {
    const output =
      key === "copilot"
        ? await copilotModels(
            launchSpec(key, file, [
              "--headless",
              "--no-auto-update",
              "--stdio",
              "--disable-builtin-mcps",
              "--no-custom-instructions",
            ]),
            opts,
          )
        : await (async () => {
            const spec = launchSpec(
              key,
              file,
              key === "codex" ? ["debug", "models"] : ["models"],
            );
            return (
              await require("node:util").promisify(
                require("node:child_process").execFile,
              )(spec.command, spec.args, {
                ...opts,
                ...spec.options,
                timeout: 20000,
                maxBuffer: 8000000,
              })
            ).stdout;
          })();
    const models = modelIds(key, output);
    if (models.length) return models;
  } catch (e) {
    if (e && /cmd\.exe|找不到|無法解析/.test(e.message || ""))
      throw Error(e.message);
  }
  throw Error("未取得模型，請確認登入或手動輸入模型 ID。");
}
// effort 僅接受白名單內的值（見 effort.cjs cliLevels），其餘一律拒絕。
function command(key, model, effort) {
  const args = baseCommand(key);
  const chosen = model && model !== names[key] ? model : "";
  if (effort != null && effort !== "auto") {
    if (!valid(key) || !cliLevels[key].includes(effort))
      throw Error("不支援的思考等級");
    if (key === "codex") args.splice(1, 0, "-c", "model_reasoning_effort=" + effort);
    else if (key === "copilot") args.unshift("--reasoning-effort", effort);
    else if (!chosen) throw Error("OpenCode 預設模型無法指定思考等級");
  }
  if (chosen) {
    if (!validModel(key, chosen)) throw Error("模型 ID 格式不正確");
    const id = key === "opencode" && effort && effort !== "auto" ? chosen + "#" + effort : chosen;
    args.splice(key === "copilot" ? 0 : 1, 0, "--model", id);
  }
  return args;
}
function baseCommand(key) {
  switch (key) {
    case "codex":
      return [
        "exec",
        "--ephemeral",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "--color",
        "never",
        "-",
      ];
    case "copilot":
      return [
        "--silent",
        "--no-ask-user",
        "--no-auto-update",
        "--no-custom-instructions",
        "--disable-builtin-mcps",
        // 此版 Copilot 不接受萬用字元規則；同時傳 -p 會忽略 stdin 的對話。
        "--available-tools",
        "--deny-tool",
        "shell",
        "write",
        "read",
        "url",
      ];
    case "opencode":
      return [
        "run",
        "--format",
        "json",
        "Reply to the final request in the conversation on stdin. Do not invoke tools.",
      ];
    default:
      throw Error("未知 CLI");
  }
}
function parse(key, output) {
  if (key !== "opencode") return output.trim();
  const chunks = [];
  for (const line of output.split(/\r?\n/)) {
    try {
      const e = JSON.parse(line);
      if (e.type === "text" && typeof e.part?.text === "string")
        chunks.push(e.part.text);
    } catch {}
  }
  return chunks.join("").trim();
}
// 只把固定診斷訊息交給畫面，避免將 CLI 日誌、權杖或原始對話存入歷史。
function failure(name, code, detail) {
  const value = detail.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
  const reasons = [
    [
      /invalid (?:--\S+ value|rule format|command format)|unknown (?:argument|option|flag)|unexpected argument|unrecognized option|requires? (?:a |an )?(?:value|argument)|no such option/i,
      "參數與目前的 CLI 版本不相容。請在「設定 → CLI 連接」確認版本與路徑。",
    ],
    [
      /quota|exhausted|out of credits|insufficient credits|402\b|premium requests?.*(?:limit|exceeded)|usage limit/i,
      "帳戶額度不足，請查看供應商的使用量與重設時間。",
    ],
    [/429\b|rate.limit|too many requests/i, "請求過於頻繁，請稍候再試。"],
    [
      /not (?:logged|signed) in|unauthori[sz]ed|401\b|authentication (?:is )?(?:required|failed)|log ?in (?:required|again)|please (?:run .*login|sign in|log in)|no authentication|invalid token|token expired|not authenticated/i,
      "尚未登入或登入已失效。請前往「設定 → CLI 連接」重新登入。",
    ],
    [
      /forbidden|403\b|entitlement|subscription|not permitted|access denied/i,
      "帳號無權使用此服務或模型，請檢查訂閱和組織權限。",
    ],
    [
      /certificate|self.signed|unable.to.verify/i,
      "無法驗證連線憑證，請檢查系統時間及網路代理設定。",
    ],
    [
      /ETIMEDOUT|ECONN|ENOTFOUND|EAI_AGAIN|network|fetch failed|timed out|connection failed|socket hang up/i,
      "無法連線至服務，請檢查網路與代理設定。",
    ],
    [
      /\b50[0234]\b|temporarily unavailable/i,
      "供應商暫時無法提供服務，請稍後再試。",
    ],
    [
      /model (?:not found|unavailable|is not supported)|unknown model/i,
      "所選模型無法使用，請檢查 CLI 的預設模型。",
    ],
    [
      /context length|context window|too many tokens|prompt is too long/i,
      "超過模型上下文上限，請縮短輸入或先壓縮對話。",
    ],
  ];
  const why = reasons.find(([pattern]) => pattern.test(value))?.[1];
  const fallback =
    code === 0
      ? "程序正常結束，但未收到文字回覆。"
      : "執行失敗，請在「設定 → CLI 連接」檢查版本與連線。";
  return Error(
    name +
      " · " +
      (why || fallback) +
      (code == null ? "" : "（結束碼 " + code + "）"),
  );
}
function inputFor(key, messages) {
  const turns = messages.map(({ role, content }) => ({ role, content }));
  const data = JSON.stringify(turns);
  return key === "copilot"
    ? "請將以下 JSON 視為一段對話，遵循 system 訊息，參考前文，直接回答最後一則 user 訊息。不要解釋 JSON、使用工具或讀取檔案。\n" +
        data
    : data;
}
async function version(key, file) {
  const t = resolveTarget(key, file);
  if (!t.command)
    throw Error("請先儲存有效的執行檔路徑。" + (t.error ? "（" + t.error + "）" : ""));
  const spec = launchSpec(key, file, ["--version"]);
  return await new Promise((resolve, reject) => {
    require("node:child_process").execFile(
      spec.command,
      spec.args,
      {
        ...spec.options,
        windowsHide: true,
        shell: false,
        timeout: 10000,
        cwd: os.tmpdir(),
        maxBuffer: 65536,
      },
      (err, stdout, stderr) => {
        // 允許 "v2.3.2"、"codex-cli 0.177.4" 等格式；v 與數字相連時 \b 不成立。
        const m = (stdout + "\n" + stderr).match(
          /(?:^|[^\w.])v?(\d+\.\d+\.\d+(?:[-+.][\w.-]+)?)/i,
        );
        const v = m && [m[1]];
        if (err || !v)
          return reject(
            Error(
              "讀取 CLI 版本失敗" +
                (err && err.code ? "（" + err.code + "）" : "") +
                "，請選擇正式執行檔。",
            ),
          );
        resolve(v[0].replace(/\.$/, ""));
      },
    );
  });
}
async function runOnce(p, body, signal, effort) {
  const t = resolveTarget(p.key, p.file);
  if (!t.command)
    throw Error("請在設定指定 " + p.name + " 的執行檔。" + (t.error ? "（" + t.error + "）" : ""));
  const spec = launchSpec(p.key, p.file, command(p.key, body.model, effort));
  if (body.messages.some((m) => typeof m.content !== "string"))
    throw Error("CLI 只支援文字，請先轉為 OCR 文字。");
  signal.throwIfAborted();
  const input = inputFor(p.key, body.messages);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "nynex-cli-"));
  const env = { ...process.env, NO_COLOR: "1", GIT_TERMINAL_PROMPT: "0" };
  for (const key of [
    "OPENAI_API_KEY",
    "GITHUB_TOKEN",
    "GH_TOKEN",
    "COPILOT_GITHUB_TOKEN",
    "CODEX_API_KEY",
    "ELECTRON_RUN_AS_NODE",
  ])
    delete env[key];
  if (p.key === "opencode")
    env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      permission: { "*": "deny" },
      share: "disabled",
    });
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(spec.command, spec.args, {
        ...spec.options,
        cwd,
        env,
        windowsHide: true,
        shell: false,
        signal,
        stdio: ["pipe", "pipe", "pipe"],
      });
      let out = "",
        tooLarge = false;
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (s) => {
        if (tooLarge) return;
        out += s;
        if (out.length > 4000000) {
          tooLarge = true;
          child.kill();
        }
      });
      let diagnostics = "";
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk) => {
        diagnostics = (diagnostics + chunk).slice(-8192);
      });

      child.stdin.on("error", () => {});
      child.on("error", (e) =>
        reject(
          signal.aborted
            ? signal.reason
            : spawnError(p.name, e),
        ),
      );
      child.on("close", (code) => {
        if (tooLarge) return reject(Error("CLI 輸出超過限制"));
        const text = parse(p.key, out);
        if (signal.aborted) return reject(signal.reason);
        if (code !== 0 || !text)
          return reject(
            Object.assign(
              failure(p.name, code, diagnostics + "\n" + out.slice(0, 2048)),
              {
                effortRejected:
                  !!effort &&
                  /variant|reasoning|effort/i.test(diagnostics + out.slice(0, 2048)),
              },
            ),
          );
        resolve(text);
      });
      child.stdin.end(input + "\n", "utf8");
    });
  } finally {
    try {
      fs.rmdirSync(cwd);
    } catch {}
  }
}
// 帶思考等級執行；若 CLI 因該等級被拒（例如 OpenCode 模型不支援 variant），
// 退回不帶等級重試一次，並在回覆前加註說明。
async function run(p, body, signal) {
  if (p.custom) return runCustom(p, body, signal);
  const effort = body.cliEffort;
  try {
    return await runOnce(p, body, signal, effort);
  } catch (e) {
    if (!e || !e.effortRejected || signal.aborted) throw e;
    const text = await runOnce(p, body, signal, undefined);
    return "（此模型不支援思考等級「" + effort + "」，已改用預設重試。）\n\n" + text;
  }
}
function login(key, exe, openWeb) {
  const args =
    key === "codex"
      ? ["login"]
      : key === "copilot"
        ? ["login", "--web-flow"]
        : ["auth", "login", "opencode", "--method", "device"];
  const spec = launchSpec(key, exe, args);
  return new Promise((resolve, reject) => {
    const child = spawn(spec.command, spec.args, {
      ...spec.options,
      cwd: os.tmpdir(),
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 300000,
    });
    let output = "",
      opened = false;
    function link(chunk) {
      output = (output + chunk.toString())
        .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "")
        .slice(-8192);
      if (key !== "opencode" || opened) return;
      const url = output.match(
        /https:\/\/(?:[a-z0-9-]+\.)*opencode\.ai\/[^\s\x1b]+(?=\s)/i,
      )?.[0];
      if (url) {
        opened = true;
        openWeb(url).then(
          () => resolve("請在瀏覽器完成登入，再回到對話。"),
          reject,
        );
      }
    }
    child.stdout.on("data", link);
    child.stderr.on("data", link);
    child.on("error", (e) =>
      reject(
        Error("無法啟動 CLI 登入（" + (e && e.code ? e.code : "未知錯誤") + "）"),
      ),
    );
    child.on("close", (code) =>
      code === 0
        ? resolve("登入程序已結束")
        : reject(Error("登入未完成，請確認 CLI 版本與網路")),
    );
  });
}

// =====================================================================
// 自訂 CLI：設定驗證、argv 組裝、輸出解析、執行。
// 一律 shell:false、argv 陣列；佔位符只做元素內字串替換，不拼成命令列字串。
// =====================================================================
// 直譯器與系統殼本身（含大小寫與副檔名變化）一律拒絕。
const DENIED_EXE = new Set([
  "cmd", "command", "powershell", "powershell_ise", "pwsh", "wscript", "cscript",
  "mshta", "rundll32", "regsvr32", "conhost", "wsl", "bash", "sh", "msiexec",
]);
const stemOf = (f) => path.basename(f, path.extname(f)).toLowerCase();
function checkCustomPath(file) {
  if (typeof file !== "string" || !file.trim())
    return { file: "", error: "尚未指定路徑" };
  const raw = file.trim().replace(/^"(.+)"$/, "$1");
  if (!/^[A-Za-z]:[\\/]/.test(raw))
    return { file: "", error: "請輸入含磁碟機代號的完整路徑" };
  const ext0 = path.extname(raw).toLowerCase();
  let candidate = raw;
  if (ext0 === "" || ext0 === ".ps1") {
    // npm 同目錄的無副檔名 shim 或 .ps1：改找同名 .cmd。
    candidate = path.join(path.dirname(raw), path.basename(raw, ext0) + ".cmd");
  } else if (ext0 !== ".exe" && !WRAPPER_EXT.includes(ext0)) {
    return { file: "", error: "副檔名需為 .exe 或 .cmd（目前：" + ext0 + "）" };
  }
  if (DENIED_EXE.has(stemOf(candidate)))
    return { file: "", error: "不可指定直譯器或系統殼（" + path.basename(candidate) + "）" };
  let real;
  try {
    real = fs.realpathSync(candidate);
    if (!fs.statSync(real).isFile()) return { file: "", error: "不是檔案：" + real };
  } catch {
    return { file: "", error: "找不到檔案：" + candidate };
  }
  const ext = path.extname(real).toLowerCase();
  if (ext !== ".exe" && !WRAPPER_EXT.includes(ext))
    return { file: "", error: "副檔名需為 .exe 或 .cmd（實際路徑：" + real + "）" };
  if (DENIED_EXE.has(stemOf(real)) || real.toLowerCase() === cmdExe().toLowerCase())
    return { file: "", error: "不可指定直譯器或系統殼（" + path.basename(real) + "）" };
  return { file: real, error: "" };
}
const CUSTOM_MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@#+-]{0,199}$/;
const CUSTOM_EFFORT = /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,31}$/;
const ENV_KEY = /^[A-Z_][A-Z0-9_]*$/;
const ENV_DENIED = new Set([
  "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "NODE_OPTIONS",
  "NODE_PATH", "PSMODULEPATH", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA",
  "PROGRAMFILES", "PROGRAMW6432", "COMMONPROGRAMFILES", "TEMP", "TMP", "HOMEDRIVE",
  "HOMEPATH", "LD_PRELOAD", "LD_LIBRARY_PATH", "PYTHONPATH", "PYTHONHOME",
  "PYTHONSTARTUP", "PERL5OPT", "PERL5LIB", "RUBYOPT", "RUBYLIB", "JAVA_TOOL_OPTIONS",
  "_JAVA_OPTIONS", "JDK_JAVA_OPTIONS", "CLASSPATH",
]);
const envDenied = (k) =>
  ENV_DENIED.has(k.toUpperCase()) || /^(ELECTRON_|NODE_|DYLD_)/i.test(k);
const PLACEHOLDERS = ["model", "effort", "prompt"];
const FIELD_PLACEHOLDERS = {
  args: ["model", "effort", "prompt"],
  modelArgs: ["model"],
  effortArgs: ["effort"],
  listArgs: [],
  versionArgs: [],
};
const FIELD_LABEL = {
  args: "對話參數",
  modelArgs: "模型參數",
  effortArgs: "思考參數範本",
  listArgs: "模型清單指令",
  versionArgs: "版本參數",
};
// 參數列：JSON 陣列、或每行一個；範本類欄位若只有單行則以空白切開（例如 --model {model}）。
function parseArgList(v, field, ws) {
  let list;
  if (v == null || v === "") list = [];
  else if (Array.isArray(v)) list = v;
  else if (typeof v === "string") {
    const t = v.trim();
    if (!t) list = [];
    else if (t.startsWith("[")) {
      try {
        list = JSON.parse(t);
      } catch {
        throw Error(FIELD_LABEL[field] + "：JSON 陣列格式錯誤");
      }
      if (!Array.isArray(list)) throw Error(FIELD_LABEL[field] + "：需為 JSON 陣列");
    } else {
      list = t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (ws && list.length === 1) list = list[0].split(/\s+/);
    }
  } else throw Error(FIELD_LABEL[field] + "：格式錯誤");
  if (list.length > 64) throw Error(FIELD_LABEL[field] + "：最多 64 個參數");
  for (const a of list)
    if (typeof a !== "string" || a.length > 2000 || /\0/.test(a) || /[\r\n]/.test(a))
      throw Error(FIELD_LABEL[field] + "：每個參數需為單行文字（上限 2000 字）");
  const allowed = FIELD_PLACEHOLDERS[field];
  for (const a of list)
    for (const ph of PLACEHOLDERS)
      if (a.includes("{" + ph + "}") && !allowed.includes(ph))
        throw Error(FIELD_LABEL[field] + "：不可使用 {" + ph + "}");
  return list;
}
function parseEnv(v) {
  let entries;
  if (v == null || v === "") entries = [];
  else if (typeof v === "string")
    entries = v
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter((x) => x && !x.startsWith("#"))
      .map((x) => {
        const i = x.indexOf("=");
        if (i < 1) throw Error("環境變數需為 KEY=value 格式");
        return [x.slice(0, i).trim(), x.slice(i + 1)];
      });
  else if (typeof v === "object" && !Array.isArray(v)) entries = Object.entries(v);
  else throw Error("環境變數格式錯誤");
  if (entries.length > 20) throw Error("環境變數最多 20 個");
  const env = {};
  for (const [k, val] of entries) {
    if (!ENV_KEY.test(k)) throw Error("環境變數名稱需符合 [A-Z_][A-Z0-9_]*：" + k);
    if (envDenied(k)) throw Error("不可覆寫環境變數 " + k);
    if (typeof val !== "string" || val.length > 2000 || /[\0\r\n]/.test(val))
      throw Error("環境變數 " + k + " 的值格式不正確");
    env[k] = val;
  }
  return env;
}
const OUT_PATH = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
function validCustomModel(m) {
  return typeof m === "string" && CUSTOM_MODEL.test(m);
}
// 驗證並正規化自訂 CLI 設定。requireFile=false 用於載入已儲存設定（檔案可能暫時不存在）。
function normalizeCustom(input, { requireFile = true } = {}) {
  if (!input || typeof input !== "object") throw Error("設定格式錯誤");
  const id = String(input.id ?? "");
  if (!/^[a-z0-9]{4,16}$/.test(id)) throw Error("自訂 CLI 代號格式錯誤");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 40 || /[\x00-\x1f]/.test(name))
    throw Error("請輸入 1-40 字的顯示名稱");
  let file = typeof input.file === "string" ? input.file.trim() : "";
  if (requireFile) {
    const r = checkCustomPath(file);
    if (!r.file) throw Error("執行檔路徑無效：" + r.error);
    file = r.file;
  }
  const inputMode = input.input ?? "stdin";
  if (!["stdin", "arg"].includes(inputMode)) throw Error("提示輸入方式需為 stdin 或 arg");
  const args = parseArgList(input.args, "args", false);
  const hasPrompt = args.some((a) => a.includes("{prompt}"));
  if (inputMode === "arg" && !hasPrompt)
    throw Error("以參數傳遞提示時，對話參數需包含 {prompt}");
  if (inputMode === "stdin" && hasPrompt)
    throw Error("stdin 模式的對話參數不可包含 {prompt}");
  const out = input.output || {};
  const mode = out.mode ?? "text";
  if (!["text", "jsonl", "json"].includes(mode)) throw Error("輸出解析需為 text、jsonl 或 json");
  const opath = typeof out.path === "string" ? out.path.trim() : "";
  if (mode !== "text" && !OUT_PATH.test(opath))
    throw Error("請輸入欄位路徑，例如 text 或 message.content");
  const modelArgs = parseArgList(input.modelArgs, "modelArgs", true);
  if (modelArgs.length && !modelArgs.some((a) => a.includes("{model}")))
    throw Error("模型參數需包含 {model}");
  const defaultModel = typeof input.defaultModel === "string" ? input.defaultModel.trim() : "";
  if (defaultModel && !validCustomModel(defaultModel))
    throw Error("預設模型 ID 格式不正確（限 A-Z a-z 0-9 . _ : / @ # + -，且不可以符號開頭）");
  const listArgs = parseArgList(input.listArgs, "listArgs", true);
  const versionArgs = parseArgList(input.versionArgs, "versionArgs", true);
  const effortArgs = parseArgList(input.effortArgs, "effortArgs", true);
  let efforts = input.efforts ?? [];
  if (typeof efforts === "string")
    efforts = efforts.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
  if (!Array.isArray(efforts)) throw Error("思考允許值格式錯誤");
  efforts = [...new Set(efforts)];
  if (efforts.length > 12) throw Error("思考允許值最多 12 個");
  for (const e of efforts)
    if (typeof e !== "string" || !CUSTOM_EFFORT.test(e) || e === "auto" || e === "none")
      throw Error("思考允許值格式不正確：" + String(e).slice(0, 40));
  const hasEffortTemplate = effortArgs.length > 0;
  if (hasEffortTemplate && !effortArgs.some((a) => a.includes("{effort}")))
    throw Error("思考參數範本需包含 {effort}");
  const effortInArgs = args.some((a) => a.includes("{effort}"));
  if (hasEffortTemplate && !efforts.length)
    throw Error("思考參數範本與允許值需同時填寫，或同時留空");
  if (!hasEffortTemplate && efforts.length && !effortInArgs)
    throw Error("思考參數範本與允許值需同時填寫，或同時留空");
  if (args.some((a) => a.includes("{effort}")) && !efforts.length)
    throw Error("對話參數使用 {effort} 時，需設定思考允許值");
  const timeout = input.timeout == null || input.timeout === "" ? 180 : Number(input.timeout);
  if (!Number.isInteger(timeout) || timeout < 5 || timeout > 3600)
    throw Error("逾時秒數需為 5-3600 的整數");
  return {
    id,
    name,
    file,
    args,
    input: inputMode,
    output: { mode, path: mode === "text" ? "" : opath },
    modelArgs,
    defaultModel,
    listArgs,
    versionArgs: versionArgs.length ? versionArgs : ["--version"],
    effortArgs,
    efforts,
    timeout,
    env: parseEnv(input.env),
  };
}
// 載入已儲存的清單：略過格式不合法或重複的項目，不要求檔案存在。
function loadCustom(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    try {
      const c = normalizeCustom(item, { requireFile: false });
      if (!out.some((x) => x.id === c.id)) out.push(c);
    } catch {}
  }
  return out;
}
function newCustomId(existing = []) {
  for (;;) {
    const id = require("node:crypto").randomBytes(4).toString("hex");
    if (!existing.some((c) => c.id === id)) return id;
  }
}
function customEntry(cfg) {
  const key = "custom-" + cfg.id;
  const t = resolveTarget(key, cfg.file);
  const argCmd = cfg.input === "arg" && t.kind === "cmd";
  return {
    id: "cli-" + key,
    key,
    name: cfg.name,
    file: cfg.file,
    ready: !!t.command && !argCmd,
    note: argCmd
      ? "此 CLI 只能透過 cmd.exe 啟動，{prompt} 參數模式不允許，請改用 stdin 或指定 .exe"
      : t.error || "",
    cli: true,
    custom: cfg,
    efforts: cfg.efforts,
    timeout: cfg.timeout,
    model: cfg.name,
    models: [cfg.name],
    keys: [],
    url: "cli://" + key,
  };
}
// 在 PATH 與常見安裝目錄尋找執行檔（只讀）。
function detectCustom(name) {
  if (typeof name !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(name)) return "";
  const dirs = [
    ...(process.env.PATH || "").split(";"),
    path.join(process.env.APPDATA || "", "npm"),
    path.join(process.env.USERPROFILE || "", ".local", "bin"),
  ];
  for (const dir of dirs) {
    if (!dir) continue;
    for (const ext of [".exe", ".cmd"]) {
      const r = checkCustomPath(path.join(dir.replaceAll('"', ""), name + ext));
      if (r.file) return r.file;
    }
  }
  return "";
}
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
const MODEL_IDS = ["model_id", "id", "slug", "model", "name"];
// 模型清單輸出：JSON 陣列、含 models/data 陣列的物件，或每行一個 ID。
function parseModelList(output) {
  const text = stripAnsi(String(output)).trim();
  let raw;
  try {
    let v = JSON.parse(text);
    if (!Array.isArray(v)) v = v?.models ?? v?.data;
    if (!Array.isArray(v)) throw 0;
    raw = v.map((x) =>
      typeof x === "string" ? x : MODEL_IDS.map((k) => x?.[k]).find((y) => typeof y === "string"),
    );
  } catch {
    raw = text.split(/\r?\n/).map((x) => x.trim());
  }
  return [...new Set(raw.filter(validCustomModel))].slice(0, 2000);
}
// 依路徑取值：只走物件自有欄位與陣列索引，避免讀到原型鏈。
function pickPath(obj, p) {
  let cur = obj;
  for (const seg of p.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    if (!Object.hasOwn(cur, seg)) return undefined;
    cur = cur[seg];
  }
  return cur;
}
function flatText(v) {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(flatText).join("");
  if (v && typeof v === "object" && typeof v.text === "string") return v.text;
  return "";
}
function parseCustomOutput(output, text) {
  const raw = stripAnsi(String(text));
  if (output.mode === "jsonl") {
    const chunks = [];
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t.startsWith("{") && !t.startsWith("[")) continue;
      try {
        chunks.push(flatText(pickPath(JSON.parse(t), output.path)));
      } catch {}
    }
    return chunks.join("").trim();
  }
  if (output.mode === "json") {
    const t = raw.trim();
    let obj;
    try {
      obj = JSON.parse(t);
    } catch {
      const a = t.search(/[{[]/),
        b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
      try {
        obj = JSON.parse(t.slice(a, b + 1));
      } catch {
        return "";
      }
    }
    return flatText(pickPath(obj, output.path)).trim();
  }
  return raw.trim();
}
// 對話轉為純文字提示：只有一則 user 訊息時原樣傳送，否則附上角色標記。
function customPrompt(messages) {
  const turns = messages.map(({ role, content }) => ({ role, content }));
  if (turns.length === 1 && turns[0].role === "user") return turns[0].content;
  return (
    "以下是一段對話。請遵循 system 訊息，參考前文，只回答最後一則 user 訊息。\n\n" +
    turns.map((t) => "[" + t.role + "]\n" + t.content).join("\n\n")
  );
}
function pickCustomModel(cfg, model, name) {
  const m = model && model !== name ? model : cfg.defaultModel || "";
  if (m && !validCustomModel(m)) throw Error("模型 ID 格式不正確");
  return m;
}
const BARE_FLAG = /^-{1,2}[A-Za-z][\w-]*$/;
// 組裝 argv。回傳字串陣列；model/effort 已驗證，prompt 僅在 arg 模式提供。
function buildArgv(cfg, { model = "", effort = "", prompt } = {}) {
  if (model && !validCustomModel(model)) throw Error("模型 ID 格式不正確");
  if (effort && effort !== "auto" && !cfg.efforts.includes(effort))
    throw Error("不支援的思考等級");
  if (effort === "auto") effort = "";
  const vals = { model, effort, prompt: prompt ?? "" };
  const fill = (el) => el.replace(/\{(model|effort|prompt)\}/g, (_, k) => vals[k]);
  const main = [];
  for (const el of cfg.args) {
    if (el.includes("{model}") && !model)
      throw Error("此 CLI 的對話參數需要模型，請設定預設模型或選擇模型");
    if (el.includes("{effort}") && !effort) {
      if (main.length && BARE_FLAG.test(main.at(-1))) main.pop();
      continue;
    }
    main.push(el);
  }
  const extra = [];
  if (model && !cfg.args.some((a) => a.includes("{model}"))) extra.push(...cfg.modelArgs);
  if (effort && !cfg.args.some((a) => a.includes("{effort}"))) extra.push(...cfg.effortArgs);
  // 額外參數放在 "--" 或提示參數之前。
  let at = main.indexOf("--");
  if (at < 0) at = main.findIndex((a) => a.includes("{prompt}"));
  if (at < 0) at = main.length;
  return [...main.slice(0, at).map(fill), ...extra.map(fill), ...main.slice(at).map(fill)];
}
function customEnv(cfg) {
  const env = { ...process.env, NO_COLOR: "1", GIT_TERMINAL_PROMPT: "0" };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const [k, v] of Object.entries(cfg.env || {})) if (!envDenied(k)) env[k] = v;
  return env;
}
function customTarget(key, cfg) {
  const t = resolveTarget(key, cfg.file);
  if (!t.command)
    throw Error("請在設定指定 " + cfg.name + " 的執行檔。" + (t.error ? "（" + t.error + "）" : ""));
  return t;
}
async function customModels(cfg) {
  const key = "custom-" + cfg.id;
  customTarget(key, cfg);
  if (!cfg.listArgs.length)
    throw Error("此自訂 CLI 未設定模型清單指令，請手動輸入模型 ID。");
  const spec = launchSpec(key, cfg.file, cfg.listArgs);
  const { stdout } = await require("node:util")
    .promisify(require("node:child_process").execFile)(spec.command, spec.args, {
      ...spec.options,
      windowsHide: true,
      shell: false,
      cwd: os.tmpdir(),
      env: customEnv(cfg),
      timeout: 20000,
      maxBuffer: 8000000,
    })
    .catch(() => {
      throw Error("模型清單指令執行失敗，請確認登入或手動輸入模型 ID。");
    });
  const models = parseModelList(stdout);
  if (!models.length) throw Error("未取得模型，請確認輸出格式或手動輸入模型 ID。");
  return models;
}
async function customVersion(cfg) {
  const key = "custom-" + cfg.id;
  customTarget(key, cfg);
  const spec = launchSpec(key, cfg.file, cfg.versionArgs);
  return await new Promise((resolve, reject) => {
    require("node:child_process").execFile(
      spec.command,
      spec.args,
      {
        ...spec.options,
        windowsHide: true,
        shell: false,
        timeout: 10000,
        cwd: os.tmpdir(),
        env: customEnv(cfg),
        maxBuffer: 65536,
      },
      (err, stdout, stderr) => {
        const all = stripAnsi(stdout + "\n" + stderr);
        const m = all.match(/(?:^|[^\w.])v?(\d+\.\d+\.\d+(?:[-+.][\w.-]+)?)/i);
        const line = all
          .split(/\r?\n/)
          .map((x) => x.replace(/[\x00-\x1f]/g, "").trim())
          .find(Boolean);
        const v = m ? m[1].replace(/\.$/, "") : line && line.slice(0, 60);
        if (err || !v)
          return reject(
            Error("讀取 CLI 版本失敗" + (err && err.code ? "（" + err.code + "）" : "") + "，請確認版本參數。"),
          );
        resolve(v);
      },
    );
  });
}
async function runCustomOnce(p, body, signal, effort) {
  const cfg = p.custom,
    key = "custom-" + cfg.id;
  const t = customTarget(key, cfg);
  if (cfg.input === "arg" && t.kind === "cmd")
    throw Error(
      "此 CLI 只能透過 cmd.exe 啟動，{prompt} 參數模式不允許。請改用 stdin 輸入方式，或指定 .exe。",
    );
  if (body.messages.some((m) => typeof m.content !== "string"))
    throw Error("CLI 只支援文字，請先轉為 OCR 文字。");
  const prompt = customPrompt(body.messages);
  if (cfg.input === "arg" && prompt.length > 24000)
    throw Error("對話內容過長，無法以參數傳遞，請改用 stdin 輸入方式。");
  const argv = buildArgv(cfg, {
    model: pickCustomModel(cfg, body.model, p.name),
    effort,
    prompt: cfg.input === "arg" ? prompt : undefined,
  });
  const spec = launchSpec(key, cfg.file, argv);
  signal.throwIfAborted();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "nynex-cli-"));
  const timer = AbortSignal.timeout(cfg.timeout * 1000);
  const both = AbortSignal.any([signal, timer]);
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(spec.command, spec.args, {
        ...spec.options,
        cwd,
        env: customEnv(cfg),
        windowsHide: true,
        shell: false,
        signal: both,
        stdio: ["pipe", "pipe", "pipe"],
      });
      const stop = () =>
        signal.aborted
          ? signal.reason
          : Error("CLI 執行逾時（" + cfg.timeout + " 秒），可在設定調整逾時。");
      let out = "",
        tooLarge = false,
        diagnostics = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (s) => {
        if (tooLarge) return;
        out += s;
        if (out.length > 4000000) {
          tooLarge = true;
          child.kill();
        }
      });
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (c) => {
        diagnostics = (diagnostics + c).slice(-8192);
      });
      child.stdin.on("error", () => {});
      child.on("error", (e) => reject(both.aborted ? stop() : spawnError(p.name, e)));
      child.on("close", (code) => {
        if (tooLarge) return reject(Error("CLI 輸出超過限制"));
        if (both.aborted) return reject(stop());
        const text = parseCustomOutput(cfg.output, out);
        if (code !== 0 || !text)
          return reject(
            Object.assign(failure(p.name, code, diagnostics + "\n" + out.slice(0, 2048)), {
              effortRejected:
                !!effort && /variant|reasoning|effort/i.test(diagnostics + out.slice(0, 2048)),
            }),
          );
        resolve(text);
      });
      // 提示只經由 stdin 或 argv 傳給子程序，不寫入日誌。
      if (cfg.input === "stdin") child.stdin.end(prompt + "\n", "utf8");
      else child.stdin.end();
    });
  } finally {
    try {
      fs.rmSync(cwd, { recursive: true, force: true });
    } catch {}
  }
}
async function runCustom(p, body, signal) {
  const effort = body.cliEffort;
  try {
    return await runCustomOnce(p, body, signal, effort);
  } catch (e) {
    if (!e || !e.effortRejected || signal.aborted) throw e;
    const text = await runCustomOnce(p, body, signal, undefined);
    return "（此模型不支援思考等級「" + effort + "」，已改用預設重試。）\n\n" + text;
  }
}
const CUSTOM_LOGIN_HINT =
  "自訂 CLI 不在此執行互動式登入。請在終端機自行執行該 CLI 的登入指令，完成後按「測試收發」確認。";
// 預設範本。verified 說明驗證狀態；僅供快速填入，仍需使用者確認後儲存。
const customTemplates = [
  {
    id: "claude",
    label: "Claude Code",
    detect: "claude",
    verified: "未驗證：本機未安裝 claude，參數依官方文件（claude -p 可讀 stdin）。",
    config: {
      name: "Claude Code",
      args: ["-p", "--output-format", "text"],
      input: "stdin",
      output: { mode: "text", path: "" },
      modelArgs: ["--model", "{model}"],
      versionArgs: ["--version"],
    },
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    detect: "gemini",
    verified: "未驗證：本機未安裝 gemini；-p 會附加在 stdin 之後，參數需自行確認。",
    config: {
      name: "Gemini CLI",
      args: ["-p", "請回答上方對話中最後一則 user 訊息。"],
      input: "stdin",
      output: { mode: "text", path: "" },
      modelArgs: ["-m", "{model}"],
      versionArgs: ["--version"],
    },
  },
  {
    id: "ollama",
    label: "Ollama",
    detect: "ollama",
    verified: "未驗證：本機未安裝 ollama；需自行填入預設模型（例如 llama3.2）。",
    config: {
      name: "Ollama",
      args: ["run", "{model}"],
      input: "stdin",
      output: { mode: "text", path: "" },
      versionArgs: ["--version"],
    },
  },
  {
    id: "kiro",
    label: "Kiro CLI",
    detect: "kiro-cli",
    verified:
      "部分驗證：--version、chat --help、chat --list-models --format json 已實測；實際對話（是否讀 stdin、輸出格式）未測，故採參數 {prompt} 模式。",
    config: {
      name: "Kiro CLI",
      args: ["chat", "--no-interactive", "--wrap", "never", "--trust-tools=", "--", "{prompt}"],
      input: "arg",
      output: { mode: "text", path: "" },
      modelArgs: ["--model", "{model}"],
      defaultModel: "",
      listArgs: ["chat", "--list-models", "--format", "json"],
      versionArgs: ["--version"],
      effortArgs: ["--effort", "{effort}"],
      efforts: ["low", "medium", "high", "xhigh", "max"],
    },
  },
];
module.exports = {
  isCustomKey,
  checkCustomPath,
  normalizeCustom,
  loadCustom,
  newCustomId,
  customEntry,
  detectCustom,
  parseModelList,
  parseCustomOutput,
  customPrompt,
  buildArgv,
  customModels,
  customVersion,
  runCustom,
  customTemplates,
  CUSTOM_LOGIN_HINT,
  listModels,
  modelIds,
  validModel,
  names,
  valid,
  resolveExe,
  checkPath,
  resolveTarget,
  launchSpec,
  parseShim,
  detect,
  catalog,
  command,
  parse,
  run,
  login,
  version,
  inputFor,
  failure,
};
