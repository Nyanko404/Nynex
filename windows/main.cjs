const { applyEffort, names } = require("./effort.cjs");
const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  net,
  shell,
  safeStorage,
  Menu,
  session,
} = require("electron");
const { join, resolve, sep } = require("node:path"),
  fs = require("node:fs"),
  { pathToFileURL } = require("node:url");
const {
  templates,
  hash,
  requestBody,
  complete,
  call,
  search,
  clip,
} = require("./engine.cjs");
const selfCheck = process.argv.includes("--nynex-self-check");
const isTest = selfCheck
  ? fs.mkdtempSync(join(require("node:os").tmpdir(), "nynex-check-"))
  : !app.isPackaged && process.env.NYNEX_TEST_DIR;
const dir = isTest || join(app.getPath("appData"), "Nynex-Windows");
if (isTest) app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.setPath("userData", dir);
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}
app.setAppUserModelId("ai.nynex.windows");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "nynex",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
let remote = null;
let win,
  providers = templates,
  tavily = [],
  job;
const vault = join(dir, "credentials.bin"),
  store = join(dir, "workspace.json");
function write(file, data) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, data, { flush: true });
  fs.renameSync(tmp, file);
}
function persist(next, tav, connection = remote) {
  if (!safeStorage.isEncryptionAvailable())
    throw Error("Windows 金鑰保護無法使用");
  write(
    vault,
    safeStorage.encryptString(
      JSON.stringify({ providers: next, tavily: tav, remote: connection }),
    ),
  );
  remote = connection;
  providers = next;
  tavily = tav;
}
const cli = require("./cli.cjs"),
  cliFile = join(dir, "cli-paths.json");
let cliPaths = {},
  customClis = [];
try {
  const v = JSON.parse(fs.readFileSync(cliFile, "utf8"));
  if (v && typeof v === "object") {
    const { __custom, ...paths } = v;
    cliPaths = paths;
    customClis = cli.loadCustom(__custom);
  }
} catch {}
// 內建 CLI 路徑與自訂 CLI 設定共用 cli-paths.json（自訂設定為純資料，不含可執行腳本）。
function writeCliFile(paths, custom) {
  write(cliFile, JSON.stringify({ ...paths, __custom: custom }));
  cliPaths = paths;
  customClis = custom;
}
function credentials() {
  const mask = (keys) =>
    keys.map((k) => ({
      id: hash(k),
      label: k.length > 8 ? "•••• " + k.slice(-4) : "••••",
    }));
  return {
    cli: cli.catalog(cliPaths, customClis),
    customTemplates: cli.customTemplates,
    providers: providers.map((p) => ({ ...p, keys: mask(p.keys) })),
    remote: remote?.url || "",
    tavily: mask(tavily),
    templates,
  };
}
function newKeys(existing, input) {
  const keys = [
    ...existing.filter((k) => !input.drop?.includes(hash(k))),
    ...(input.add || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  if (keys.some((k) => k.length > 4096 || /\s/.test(k)))
    throw Error("每行請只放一把 Key，不能含空格。");
  return [...new Set(keys)];
}
function manage(p) {
  if (p.id === "tavily") {
    persist(providers, newKeys(tavily, p));
    return credentials();
  }
  const list = providers.filter((x) => x.id !== p.id);
  if (p.remove) {
    persist(list, tavily);
    return credentials();
  }
  const url = p.url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/, "");
  const u = new URL(url);
  if (
    (u.protocol !== "https:" &&
      !(
        u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      )) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw Error("服務網址需使用 HTTPS 或本機位址，請勿包含金鑰或參數。");
  const old = providers.find((x) => x.id === p.id);
  if (!p.name.trim() || !p.model.trim())
    throw Error("請填入服務名稱和模型 ID。");
  if (old && old.url !== url && old.keys.length)
    throw Error("變更網址前請先移除原有金鑰並儲存，或新增服務。");
  const item = {
    id: p.id,
    name: p.name.trim(),
    url,
    model: p.model.trim(),
    metadata: old?.url === url ? old.metadata : {},
    models: [
      ...new Set([p.model.trim(), ...(old?.url === url ? old.models : [])]),
    ],
    keys: newKeys(old?.keys || [], p),
  };
  list.splice(old ? providers.indexOf(old) : list.length, 0, item);
  persist(list, tavily);
  return credentials();
}
async function openWeb(raw) {
  // 僅接受網頁網址，不把訊息傳給命令列解譯器。
  if (
    typeof raw !== "string" ||
    !/^https?:\/\/[^/\\\s]/i.test(raw) ||
    /[\\\x00-\x1f]/.test(raw)
  )
    throw Error("無效的網頁連結");
  const url = new URL(raw);
  if (!url.hostname || url.username || url.password)
    throw Error("無效的網頁連結");
  if (isTest)
    return fs.appendFileSync(
      join(dir, "opened.jsonl"),
      JSON.stringify(url.href) + "\n",
    );
  if (process.platform === "win32") {
    const { spawn } = require("node:child_process");
    for (const root of [
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.LOCALAPPDATA,
    ]) {
      if (!root) continue;
      const exe = join(root, "Google", "Chrome", "Application", "chrome.exe");
      if (!fs.existsSync(exe)) continue;
      const opened = await new Promise((resolve) => {
        const child = spawn(exe, [url.href], {
          detached: true,
          stdio: "ignore",
          shell: false,
        });
        child.once("error", () => resolve(false));
        child.once("spawn", () => {
          child.unref();
          resolve(true);
        });
      });
      if (opened) return;
    }
  }
  await shell.openExternal(url.href);
}
function windowAction(action) {
  if (action === "min") win.minimize();
  if (action === "max") win.isMaximized() ? win.unmaximize() : win.maximize();
  if (action === "close") win.close();
  if (action === "reload") win.reload();
  if (action === "reset") win.webContents.setZoomFactor(1);
  if (action === "larger" || action === "smaller")
    win.webContents.setZoomFactor(
      Math.max(
        0.75,
        Math.min(
          1.6,
          win.webContents.getZoomFactor() + (action === "larger" ? 0.1 : -0.1),
        ),
      ),
    );
}
function load() {
  if (!fs.existsSync(store)) return {};
  return JSON.parse(fs.readFileSync(store, "utf8"));
}
async function browseExe() {
  const result = await require("electron").dialog.showOpenDialog(win, {
    properties: ["openFile"],
    filters: [
      { name: "CLI 啟動檔", extensions: ["cmd", "exe", "bat", "ps1"] },
      { name: "所有檔案", extensions: ["*"] },
    ],
  });
  return result.canceled ? null : result.filePaths[0];
}
// 自訂 CLI 的新增、編輯、移除、偵測與瀏覽。
async function customCliOp(arg) {
  const { action } = arg;
  if (action === "browse") return browseExe();
  if (action === "detect") return cli.detectCustom(arg.name);
  if (action === "remove") {
    const id = String(arg.id || "");
    if (!customClis.some((c) => c.id === id)) throw Error("找不到自訂 CLI");
    writeCliFile(cliPaths, customClis.filter((c) => c.id !== id));
    return credentials();
  }
  if (action === "save") {
    const input = arg.config || {};
    const old = customClis.find((c) => c.id === input.id);
    if (input.id && !old) throw Error("找不到要編輯的自訂 CLI");
    const id = old ? old.id : cli.newCustomId(customClis);
    const cfg = cli.normalizeCustom({ ...input, id });
    const list = old
      ? customClis.map((c) => (c === old ? cfg : c))
      : [...customClis, cfg];
    if (list.length > 20) throw Error("自訂 CLI 最多 20 個");
    writeCliFile(cliPaths, list);
    return credentials();
  }
  throw Error("無效操作");
}
// 自訂 CLI 的模型清單、版本、測試收發與登入說明。
async function customCliAction(key, action) {
  const cfg = customClis.find((c) => "custom-" + c.id === key);
  if (!cfg) throw Error("找不到自訂 CLI");
  if (action === "models") return cli.customModels(cfg);
  if (action === "login") return cli.CUSTOM_LOGIN_HINT;
  if (action !== "version" && action !== "check") throw Error("無效操作");
  const ver = await cli.customVersion(cfg);
  if (action === "version")
    return cfg.name + " " + ver + " · 執行檔可用，尚未測試帳號";
  if (job) throw Error("目前仍有請求進行中。");
  const probe = new AbortController();
  job = probe;
  try {
    const nonce = "NX" + require("node:crypto").randomBytes(4).toString("hex");
    const entry = cli.customEntry(cfg);
    const result = await cli.run(
      entry,
      {
        messages: [
          {
            role: "user",
            content: "只回覆以下代碼，不要使用工具或補充說明。" + nonce,
          },
        ],
      },
      AbortSignal.any([probe.signal, AbortSignal.timeout(cfg.timeout * 1000 + 5000)]),
    );
    if (!result.includes(nonce))
      throw Error("CLI 有回覆，但未確認讀取測試訊息。");
    return cfg.name + " " + ver + " · 已確認能接收訊息並回覆";
  } catch (err) {
    if (err.name === "TimeoutError")
      throw Error("測試逾時，請檢查登入狀態或網路。");
    throw err;
  } finally {
    if (job === probe) job = null;
  }
}
async function handle(e, op, arg) {
  if (
    e.sender !== win.webContents ||
    !e.senderFrame?.url.startsWith("nynex://app/")
  )
    throw Error("無效視窗");
  if (op === "window") return windowAction(arg);
  if (op === "savePng") {
    const bytes = Buffer.from(arg);
    if (
      bytes.length > 20 * 1024 * 1024 ||
      bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
    )
      throw Error("PNG 格式錯誤");
    const { filePath, canceled } = isTest
      ? { filePath: join(dir, "test.png") }
      : await require("electron").dialog.showSaveDialog(win, {
          title: "下載 PNG",
          defaultPath: join(
            app.getPath("downloads"),
            "Nynex-" + Date.now() + ".png",
          ),
          filters: [{ name: "PNG 圖片", extensions: ["png"] }],
        });
    if (canceled || !filePath) return false;
    if (!filePath.toLowerCase().endsWith(".png"))
      throw Error("請使用 .png 副檔名");
    await fs.promises.writeFile(filePath, bytes);
    return true;
  }
  if (op === "estimate") {
    // 與送出共用裁切及記憶邏輯。只估算文字，排除圖片和未取得的搜尋結果。
    const { chat, role, opts, model, input } = arg;
    const messages = requestBody(
      {
        ...chat,
        messages: [...chat.messages, { role: "user", content: input || " " }],
      },
      role,
      opts,
      model,
    ).messages;
    const count = (t) =>
      Math.ceil(
        Array.from(t).reduce(
          (n, c) => n + (c.codePointAt(0) < 128 ? 1 : 4),
          0,
        ) / 4,
      );
    return [
      input ? count(messages.at(-1).content) : 0,
      messages.slice(0, -1).reduce((n, m) => n + count(m.content), 0),
    ];
  }
  if (op === "mcp") {
    const { mcp, endpoint } = require("./mcp.cjs");
    if (arg.remove) {
      persist(providers, tavily, null);
      return credentials();
    }
    if (arg.save) {
      const url = endpoint(arg.url);
      const token =
        arg.token.trim() ||
        (url === remote?.url && !arg.clear ? remote.token : "");
      if (/[\r\n]/.test(token)) throw Error("Token 格式錯誤");
      persist(providers, tavily, { url, token });
      return credentials();
    }
    if (!remote || arg.url !== remote.url) throw Error("請先儲存並重新連線");
    return mcp(remote, arg.call);
  }
  if (op === "open") {
    await openWeb(arg);
    return;
  }
  if (op === "cliPath") {
    const { key, action, file } = arg;
    if (cli.isCustomKey(key)) return customCliAction(key, action);
    if (!cli.valid(key)) throw Error("未知 CLI");
    if (action === "models") return cli.listModels(key, cliPaths[key]);
    if (action === "detect") return cli.detect(key);
    if (action === "version" || action === "check") {
      const target = cli.resolveExe(key, cliPaths[key]);
      if (!target || file !== cliPaths[key])
        throw Error("請先儲存目前的 CLI 路徑。");
      const ver = await cli.version(key, target);
      if (action === "version")
        return cli.names[key] + " " + ver + " · 執行檔可用，尚未測試帳號";
      if (job) throw Error("目前仍有請求進行中。");
      const probe = new AbortController();
      job = probe;
      try {
        const nonce =
          "NX" + require("node:crypto").randomBytes(4).toString("hex");
        const result = await cli.run(
          { key, file: target, name: cli.names[key] },
          {
            messages: [
              {
                role: "user",
                content: "只回覆以下代碼，不要使用工具或補充說明。" + nonce,
              },
            ],
          },
          AbortSignal.any([probe.signal, AbortSignal.timeout(60000)]),
        );
        if (!result.includes(nonce))
          throw Error("CLI 有回覆，但未確認讀取測試訊息。");
        return cli.names[key] + " " + ver + " · 已確認能接收訊息並回覆";
      } catch (err) {
        if (err.name === "TimeoutError")
          throw Error("測試逾時，請檢查登入狀態或網路。");
        throw err;
      } finally {
        if (job === probe) job = null;
      }
    }
    if (action === "login") {
      const target = cli.resolveExe(key, cliPaths[key]);
      if (!target) throw Error("請先儲存有效的執行檔路徑");
      return cli.login(key, target, openWeb);
    }
    if (action === "browse") {
      const result = await require("electron").dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [
          { name: "CLI 啟動檔", extensions: ["cmd", "exe", "bat", "ps1"] },
          { name: "所有檔案", extensions: ["*"] },
        ],
      });
      return result.canceled ? null : result.filePaths[0];
    }
    if (action !== "save" || typeof file !== "string") throw Error("無效路徑");
    const checked = file.trim() ? cli.checkPath(key, file) : { file: "" };
    if (checked.error) throw Error(checked.error);
    const target = checked.file;
    if (target) {
      const t = cli.resolveTarget(key, target);
      if (!t.command) throw Error(t.error);
    }
    writeCliFile({ ...cliPaths, [key]: target }, customClis);
    return credentials();
  }
  if (op === "customCli") return customCliOp(arg);
  if (op === "load") return { ...credentials(), workspace: load() };
  if (op === "save") {
    const { settings, roles, chats } = arg;
    write(
      store,
      JSON.stringify({ settings, roles, chats: chats.filter((c) => !c.temp) }),
    );
    return;
  }
  if (op === "profile") return manage(arg);
  if (op === "stop") {
    job?.abort();
    return;
  }
  const p =
    providers.find((x) => x.id === arg.id) ||
    (op === "ask" &&
      cli.catalog(cliPaths, customClis).find((x) => x.id === arg.id && x.ready));
  if (p?.cli && (arg.chat.temp || arg.pictures?.length))
    throw Error("CLI 可保留自身紀錄，僅限非暫存的文字對話。");
  if (!p) throw Error("請先選擇已設定的模型服務。");
  if (op === "probe") {
    if (!p.keys.length || !p.models.includes(arg.model) || arg.url !== p.url)
      throw Error("請確認服務設定");
    return require("./probe.cjs").probe(p, arg.model, arg.kind);
  }
  if (op === "catalog" || op === "inspectModel") {
    const r = await call(p, "/models", undefined, AbortSignal.timeout(20000));
    const rows = (await r.json()).data.filter(
      (x) => typeof x?.id === "string" && x.id,
    );
    const ids = rows.map((x) => x.id).sort();
    const metadata = Object.fromEntries(
      rows.map((x) => [
        x.id,
        {
          inputs: x.architecture?.input_modalities ?? x.input_modalities,
          params: x.supported_parameters,
        },
      ]),
    );
    if (op === "inspectModel") {
      if (arg.url !== p.url || !Object.hasOwn(metadata, arg.model))
        throw Error("清單未列出此模型，仍可個別測試");
      return metadata[arg.model];
    }
    if (!ids.length) throw Error("服務未提供模型清單，可手動設定模型 ID。");
    persist(
      providers.map((x) =>
        x === p
          ? { ...p, metadata, models: [...new Set([p.model, ...ids])] }
          : x,
      ),
      tavily,
    );
    return credentials();
  }
  if (op !== "ask" || job) throw Error("已有進行中的請求。");
  job = new AbortController();
  const signal = AbortSignal.any([
    job.signal,
    AbortSignal.timeout(p.custom ? p.timeout * 1000 + 5000 : 180000),
  ]);
  const { chat, role, opts, model, pictures, query, mode, summary } = arg;
  const update = (v) => {
    if (!e.sender.isDestroyed()) e.sender.send("update", v);
  };
  try {
    const generate = p.cli ? cli.run : complete;
    if (p.cli) update({ status: "正在等待 " + p.name + " CLI…" });
    let memo;
    if (summary) {
      const until = chat.messages.length - (arg.onlySummary ? 0 : 3);
      if (until > (chat.until || 0)) {
        const delta = chat.messages
          .slice(chat.until || 0, until)
          .filter((m) => !m.error)
          .map((m) => m.role + "：" + m.content)
          .join("\n");
        update({ status: "整理這段對話的記憶…" });
        try {
          const answer = await generate(
            p,
            {
              model,
              stream: true,
              max_tokens: 650,
              messages: [
                {
                  role: "system",
                  content:
                    opts.prompt ||
                    "以繁體中文精簡摘要，保留人物、約定、關係、劇情進度、偏好及未完成任務。不要接續對話。",
                },
                {
                  role: "user",
                  content: (chat.summary || "") + "\n" + clip(delta, 14000),
                },
              ],
            },
            signal,
          );
          if (!answer.trim()) throw Error("摘要為空");
          memo = { until, summary: clip(answer, 2000) };
          Object.assign(chat, memo);
        } catch (error) {
          if (signal.aborted || arg.onlySummary) throw error;
          update({ status: "摘要未完成，沿用原記憶…" });
        }
      }
      if (arg.onlySummary) return { memo };
    }
    let sources = [];
    if (query) {
      update({ status: "搜尋網路資料…" });
      sources = await search(query, mode, tavily, signal);
    }
    const body = requestBody(chat, role, opts, model, sources, pictures);
    const effort = applyEffort(body, p, opts);
    update({
      status: p.cli
        ? "正在等待 " + p.name + " CLI…"
        : effort === "auto" || effort === "none"
          ? "等待模型回答…"
          : "思考中 · " + names[effort] + "…",
    });
    const start = performance.now(),
      stats = {};
    const text = await generate(
      p,
      body,
      signal,
      (part) => update({ part }),
      undefined,
      stats,
    );
    return {
      text,
      memo,
      sources,
      stats: role
        ? undefined
        : {
            ...stats,
            ms: Math.round(performance.now() - start),
            time: Date.now(),
            provider: p.name,
          },
    };
  } catch (err) {
    if (job.signal.aborted) throw Error("已停止生成");
    if (signal.aborted) throw Error("請求逾時，請稍後重試。");
    throw err;
  } finally {
    job = null;
  }
}
function start() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 640,
    minHeight: 480,
    frame: false,
    show: false,
    backgroundColor: "#191919",
    icon: join(__dirname, "assets/logo.png"),
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      offscreen: !!isTest,
      backgroundThrottling: !isTest,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("context-menu", (e, p) => {
    if (p.isEditable || p.selectionText)
      Menu.buildFromTemplate(
        p.isEditable
          ? [
              { role: "undo", label: "復原" },
              { role: "cut", label: "剪下" },
              { role: "copy", label: "複製" },
              { role: "paste", label: "貼上" },
              { role: "selectAll", label: "全選" },
            ]
          : [{ role: "copy", label: "複製" }],
      ).popup({ window: win });
  });
  win.once("ready-to-show", () => {
    if (!isTest) win.show();
  });
  win.on("closed", () => job?.abort());
  win.loadURL("nynex://app/index.html");
  if (selfCheck || (isTest && process.env.NYNEX_CHECK_START === "1")) {
    win.webContents.once("did-finish-load", () =>
      setTimeout(async () => {
        const ok = await win.webContents.executeJavaScript(
          "!!document.querySelector('.composer textarea')",
        );
        console.log("Nynex startup:", ok);
        app.exit(ok ? 0 : 1);
      }, 1000),
    );
  }
}
app.on("second-instance", () => {
  if (win) {
    win.restore();
    win.focus();
  }
});
app
  .whenReady()
  .then(() => {
    if (fs.existsSync(vault)) {
      const saved = JSON.parse(
        safeStorage.decryptString(fs.readFileSync(vault)),
      );
      remote = saved.remote || null;
      providers = saved.providers;
      tavily = saved.tavily;
    }
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) =>
      cb(false),
    );
    protocol.handle("nynex", (req) => {
      const url = new URL(req.url),
        rel = decodeURIComponent(url.pathname.slice(1));
      if (
        url.hostname !== "app" ||
        !/^((dist|assets)\/[\w./-]+|index\.html|style\.css)$/.test(rel) ||
        rel.includes("..")
      )
        return new Response("Blocked", { status: 403 });
      return net.fetch(pathToFileURL(join(__dirname, rel)).href);
    });
    ipcMain.handle("action", async (e, ...args) => {
      try {
        return { value: await handle(e, ...args) };
      } catch (err) {
        return { error: err.message || "請求失敗" };
      }
    });
    start();
  })
  .catch(() => {
    require("electron").dialog.showErrorBox(
      "Nynex",
      "無法開啟本機資料。請使用原本的 Windows 帳號，並確認資料目錄可以讀寫。",
    );
    app.quit();
  });
app.on("window-all-closed", () => app.quit());
