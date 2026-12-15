import { presets, names, levels } from "./effort.cjs";
import React, { useState } from "react";
import {
  EyeOff,
  SearchX,
  Lightbulb,
  Eye,
  Wrench,
  Boxes,
  Plug,
  X,
  Plus,
  Trash2,
  ChevronRight,
  KeyRound,
  Palette,
  SlidersHorizontal,
  Globe,
  Brain,
  RefreshCw,
  Check,
  ImagePlus,
  UserRound,
  Search,
  Pin,
  ChevronDown,
} from "lucide-react";
import { photo } from "./attachments.js";
import {
  ruleKey,
  isHidden,
  setHidden,
  filterModels,
  planKeepFree,
  planShowAll,
  purgeProvider,
  isFree,
} from "./modelfilter.cjs";
const api = window.desktop.invoke;
export function Icon({ icon: I, label, onClick, active, ...props }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={"icon " + (active ? "active" : "")}
      {...props}
    >
      <I size={18} />
    </button>
  );
}
export function Modal({ title, close, children, wide = false }) {
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className={"dialog " + (wide ? "wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <strong>{title}</strong>
          <Icon icon={X} label="關閉" onClick={close} />
        </header>
        {children}
      </section>
    </div>
  );
}
export function Field({
  label,
  value,
  set,
  multi,
  placeholder,
  type = "text",
  ...props
}) {
  const Tag = multi ? "textarea" : "input";
  return (
    <label className="field">
      {label}
      <Tag
        autoComplete="off"
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
        type={type}
        {...props}
      />
    </label>
  );
}
export function Toggle({ label, on, set }) {
  return (
    <label className="toggle">
      {label}
      <input
        type="checkbox"
        checked={!!on}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  );
}
function Keys({ list, changes, set }) {
  return (
    <>
      <p className="muted">
        每行一把 Key。遇到額度或速率限制時，依序切換同一服務的下一把。
      </p>
      {list.map((k, i) => (
        <div key={k.id} className="pair">
          <span>
            Key {i + 1}　{k.label}
          </span>
          <button
            onClick={() =>
              set({
                ...changes,
                drop: changes.drop.includes(k.id)
                  ? changes.drop.filter((x) => x !== k.id)
                  : [...changes.drop, k.id],
              })
            }
          >
            {changes.drop.includes(k.id) ? "復原移除" : "移除"}
          </button>
        </div>
      ))}
      <Field
        label="加入 API Key"
        placeholder="貼上新金鑰，留空則保留其餘金鑰"
        multi
        rows={3}
        className="secret"
        value={changes.add}
        set={(add) => set({ ...changes, add })}
      />
    </>
  );
}
const tabs = [
  ["api", "模型與 API", KeyRound],
  ["models", "模型管理", Boxes],
  ["cli", "CLI 連接", Plug],
  ["mcp", "MCP 連線", Plug],
  ["look", "外觀", Palette],
  ["gen", "生成設定", SlidersHorizontal],
  ["memory", "歷史與記憶", Brain],
  ["web", "網路搜尋", Globe],
];
export function Settings({
  insert,
  tab,
  close,
  cfg,
  config,
  creds,
  update,
  notify,
}) {
  const [section, go] = useState(tab),
    [edit, setEdit] = useState(null),
    [changes, set] = useState({ drop: [], add: "" }),
    [loading, wait] = useState(false),
    [deleting, del] = useState(false);
  function change(p) {
    setEdit(p);
    set({ drop: [], add: "" });
    del(false);
  }
  async function save(remove = false) {
    wait(true);
    try {
      const v = await api("profile", {
        ...(section === "web" ? { id: "tavily" } : edit),
        ...changes,
        remove,
      });
      update(v);
      change(null);
      notify(remove ? "已移除本機服務與金鑰" : "已儲存");
      if (
        edit &&
        (!cfg.provider ||
          cfg.provider === edit.id ||
          !creds.providers.some((x) => x.id === cfg.provider && x.keys.length))
      )
        config(
          remove
            ? { provider: "", model: "" }
            : { provider: edit.id, model: edit.model },
        );
    } catch (e) {
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  async function catalog(id) {
    wait(true);
    try {
      const v = await api("catalog", { id });
      update(v);
      notify("已更新可用模型清單");
    } catch (e) {
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  const prop = (k) => (v) => config({ [k]: v });
  return (
    <Modal title="設定" close={close} wide>
      <div className="settings">
        <nav>
          {tabs.map(([id, t, I]) => (
            <button
              key={id}
              className={section === id ? "selected" : ""}
              onClick={() => {
                go(id);
                change(null);
              }}
            >
              <I />
              {t}
            </button>
          ))}
        </nav>
        <section key={section + edit?.id}>
          <h2>
            {edit
              ? edit.name || "自訂服務"
              : tabs.find((t) => t[0] === section)?.[1]}
          </h2>
          {section === "cli" && (
            <>
              <p>
                指定已登入的本機
                CLI，儲存後從輸入框的模型清單選取。可取得模型清單或指定模型
                ID，沿用 CLI 的登入帳戶。
              </p>
              <small>
                限一般及角色文字對話。CLI
                會接收本段上下文，可能保留自己的紀錄。請只選擇信任的執行檔。
              </small>
              {(creds.cli || [])
                .filter((item) => !item.custom)
                .map((item) => (
                  <CliPath key={item.id} {...{ item, update, notify }} />
                ))}
              <h3>自訂 CLI</h3>
              <small>
                可接入任何「讀 stdin 或參數、輸出回覆」的 CLI（例如 Claude
                Code、Gemini CLI、Ollama、Kiro CLI）。參數以 argv
                陣列傳遞，不經過命令列解譯器。
              </small>
              {(creds.cli || [])
                .filter((item) => item.custom)
                .map((item) => (
                  <CustomCli
                    key={item.id}
                    {...{ item, creds, update, notify, cfg, config }}
                  />
                ))}
              <CustomCliForm
                key={creds.cli?.filter((x) => x.custom).length}
                {...{ creds, update, notify }}
              />
            </>
          )}
          {section === "models" && (
            <ModelAdmin {...{ cfg, config, creds, catalog, loading }} />
          )}
          {section === "mcp" && (
            <Connections {...{ creds, update, notify, insert }} />
          )}
          {section === "api" &&
            (edit ? (
              <>
                {["name", "url", "model"].map((k, i) => (
                  <Field
                    key={k}
                    label={
                      ["服務名稱", "OpenAI 相容 API 基底網址", "預設模型 ID"][i]
                    }
                    value={edit[k]}
                    set={(v) => setEdit({ ...edit, [k]: v })}
                  />
                ))}
                {edit.id === "nv" && (
                  <small>
                    一組金鑰適用此帳號可用的 NVIDIA
                    模型。儲存後按重新整理取得模型清單。
                  </small>
                )}
                <Keys list={edit.keys} {...{ changes, set }} />
                <div className="actions">
                  <button onClick={() => change(null)}>取消</button>
                  {creds.providers.some((p) => p.id === edit.id) && (
                    <button
                      disabled={loading}
                      className="danger"
                      onClick={() => (deleting ? save(true) : del(true))}
                    >
                      {deleting ? "確認刪除服務和全部 Key" : "刪除服務"}
                    </button>
                  )}
                  <button
                    className="primary"
                    disabled={loading}
                    onClick={() => save()}
                  >
                    儲存
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="muted">
                  使用自己的服務金鑰。金鑰由 Windows 保護，僅儲存在此電腦。
                </p>
                {creds.providers.map((p) => (
                  <div key={p.id} className="provider">
                    <button onClick={() => change(p)}>
                      <span>
                        {p.name}
                        <small>
                          {p.keys.length
                            ? p.keys.length + " 把 Key"
                            : "尚未設定"}{" "}
                          · {p.model}
                        </small>
                      </span>
                      <ChevronRight />
                    </button>
                    {!!p.keys.length && (
                      <Icon
                        icon={RefreshCw}
                        label="更新模型清單"
                        disabled={loading}
                        onClick={() => catalog(p.id)}
                      />
                    )}
                  </div>
                ))}
                <button
                  className="soft"
                  onClick={() =>
                    change({
                      id: crypto.randomUUID(),
                      name: "",
                      model: "",
                      url: "https://",
                      keys: [],
                    })
                  }
                >
                  <Plus />
                  新增自訂 API
                </button>
                {creds.templates
                  .filter((t) => !creds.providers.some((p) => p.id === t.id))
                  .map((t) => (
                    <button key={t.id} onClick={() => change(t)}>
                      加回 {t.name}
                    </button>
                  ))}
              </>
            ))}
          {section === "look" && (
            <>
              <div className="themes">
                {[
                  ["native", "原生外觀"],
                  ["pixel", "Pixel"],
                  ["sakura", "玻璃櫻"],
                ].map(([t, n]) => (
                  <button
                    key={t}
                    aria-label={n}
                    className={t + (cfg.skin === t ? " chosen" : "")}
                    onClick={() => config({ skin: t })}
                  >
                    <strong>Aa</strong>
                    {n}
                  </button>
                ))}
              </div>
              <h3>顯示模式</h3>
              <div className="actions">
                {["深色", "淺色", "跟隨系統"].map((t) => (
                  <button
                    key={t}
                    className={cfg.theme === t ? "primary" : ""}
                    onClick={() => config({ theme: t })}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <Field
                label={"內文字級　" + cfg.font + " px"}
                type="range"
                min="14"
                max="24"
                value={cfg.font}
                set={(v) => config({ font: +v })}
              />
              <Toggle
                label="減少動態效果"
                on={cfg.reduce}
                set={prop("reduce")}
              />
            </>
          )}
          {section === "gen" && (
            <>
              <div className="actions">
                {["省量", "平衡", "完整"].map((t) => (
                  <button
                    key={t}
                    className={cfg.usage === t ? "primary" : ""}
                    onClick={() => config({ usage: t })}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <p className="muted">
                近期訊息約 {{ 省量: 6000, 平衡: 12000, 完整: 24000 }[cfg.usage]}{" "}
                字元。另計系統提示、圖片、搜尋與記憶。
              </p>
              {["temperature", "top_p"].map((k, i) => (
                <div key={k}>
                  <Field
                    label={
                      (i ? "Top P" : "Temperature") +
                      "　" +
                      (cfg[k] ?? "模型預設")
                    }
                    type="range"
                    min="0"
                    max={i ? 1 : 2}
                    step=".05"
                    value={cfg[k] ?? 1}
                    set={(v) => prop(k)(+v)}
                  />
                  <button onClick={() => prop(k)(null)}>恢復預設</button>
                </div>
              ))}
              <Toggle
                label="圖片直接送給視覺模型"
                on={cfg.vision}
                set={prop("vision")}
              />
              <small>
                關閉時使用電腦離線辨識中英文文字。圖片須重新加入才會套用。
              </small>
            </>
          )}
          {section === "memory" && (
            <>
              {[
                ["chatHistory", "帶入一般對話上下文"],
                ["roleHistory", "帶入角色對話上下文"],
                ["memory", "帶入該對話的記憶與摘要"],
                ["auto", "自動壓縮"],
              ].map(([k, l]) => (
                <Toggle key={k} label={l} on={cfg[k]} set={prop(k)} />
              ))}
              <small>
                每段對話的記憶獨立。自動壓縮在啟用記憶時會額外呼叫一次目前模型，原文仍保留。關閉上下文不會刪除紀錄。
              </small>
              <Field
                label={"壓縮閾值　" + cfg.threshold + "%"}
                type="range"
                min="30"
                max="95"
                step="5"
                value={cfg.threshold}
                set={(v) => prop("threshold")(+v)}
              />
              <Field
                multi
                rows={4}
                label="壓縮提示詞"
                value={cfg.prompt}
                set={prop("prompt")}
                placeholder="留空使用內建提示詞"
              />
            </>
          )}
          {section === "web" && (
            <>
              <label>
                搜尋順序
                <select
                  value={cfg.search}
                  onChange={(e) => prop("search")(e.target.value)}
                >
                  <option value="auto">Bing 優先，Tavily 備援</option>
                  <option value="bing">只用 Bing</option>
                  <option value="tavily">只用 Tavily</option>
                </select>
              </label>
              <p>
                按「網路搜尋」只搜尋下一則問題。查詢使用問題前 400
                字，不包含對話記錄及附件。
              </p>
              <Toggle
                label="偵測到明確的上網查詢指令時自動搜尋"
                on={cfg.autoSearch}
                set={prop("autoSearch")}
              />
              <h3>Tavily</h3>
              <Keys list={creds.tavily} {...{ changes, set }} />
              <button
                className="primary"
                onClick={() => save()}
                disabled={loading}
              >
                儲存
              </button>
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}
export function EditRole({ providers, role, save, close, notify, cfg = {} }) {
  const [picking, setPicking] = useState(false);
  const [r, set] = useState(
    role || {
      id: crypto.randomUUID(),
      name: "",
      bio: "",
      scene: "",
      hello: "",
    },
  );
  const fixedP =
    r.preferredProvider && providers.find((p) => p.id === r.preferredProvider);
  // 固定模型後，思考檔位依該模型可用的 levels 決定；未固定則沿用目前模型，維持全部檔位。
  const supported =
    fixedP && r.preferredModel
      ? levels(fixedP.url, r.preferredModel, fixedP.efforts).length > 1
      : null;
  const thinking = supported === true;
  return (
    <>
    <Modal title={role ? "編輯角色" : "新增角色"} close={close}>
      <div className="inside">
        <label
          className="banner"
          style={r.banner ? { backgroundImage: "url(" + r.banner + ")" } : {}}
        >
          <ImagePlus /> 自訂橫幅
          <input
            hidden
            type="file"
            accept="image/*"
            onChange={async (e) => {
              try {
                if (e.target.files[0])
                  set({ ...r, banner: await photo(e.target.files[0], 960) });
              } catch {
                notify("無法讀取圖片");
              }
            }}
          />
        </label>
        {r.banner && (
          <button onClick={() => set({ ...r, banner: "" })}>移除橫幅</button>
        )}
        {["name", "bio", "scene", "hello"].map((k, i) => (
          <Field
            key={k}
            label={["角色名稱", "性格與設定", "故事背景", "開場白"][i]}
            value={r[k]}
            multi={i > 0}
            rows={i === 1 ? 4 : 2}
            set={(v) => set({ ...r, [k]: v })}
          />
        ))}
        <section className="role-options">
          <div className="role-model">
            <span id="role-model-label">固定模型</span>
            <button
              type="button"
              className="model-trigger"
              aria-haspopup="dialog"
              aria-labelledby="role-model-label role-model-value"
              onClick={() => setPicking(true)}
            >
              <span id="role-model-value" className="model-trigger-text">
                {fixedP || r.preferredProvider ? (
                  <>
                    <span className="model-trigger-provider">
                      {fixedP?.name || r.preferredProvider}
                    </span>
                    <span className="model-trigger-sep">·</span>
                    <span className="model-trigger-model">
                      {fixedP?.cli && fixedP.name === r.preferredModel
                        ? "預設模型"
                        : r.preferredModel}
                    </span>
                  </>
                ) : (
                  <span className="model-trigger-model">沿用一般對話</span>
                )}
              </span>
              {thinking && (
                <span className="tag-effort">
                  思考 {r.preferredEffort ? names[r.preferredEffort] : "預設"}
                </span>
              )}
              <ChevronDown aria-hidden="true" />
            </button>
          </div>
          <label>
            固定思考檔位
            <select
              disabled={supported === false}
              value={supported === false ? "" : r.preferredEffort || ""}
              onChange={(e) =>
                set({ ...r, preferredEffort: e.target.value || undefined })
              }
            >
              <option value="">
                {supported === false ? "此模型沒有可調的思考檔位" : "沿用模型設定"}
              </option>
              {["auto", ...presets].map((v) => (
                <option key={v} value={v}>
                  {v === "auto" ? "模型預設" : names[v]}
                </option>
              ))}
            </select>
          </label>
          <small>
            日常互動建議「中」，長篇劇情用「高」，多線伏筆用「極高」。Max、Ultra
            會提高回覆上限。不支援的模型使用預設。
          </small>
          {["temperature", "top_p"].map((k, i) => (
            <div key={k}>
              <Field
                label={
                  (i ? "Top P" : "Temperature") +
                  "　" +
                  (r[k] === undefined
                    ? "沿用"
                    : r[k] === null
                      ? "模型預設"
                      : r[k].toFixed(2))
                }
                type="range"
                min="0"
                max={i ? 1 : 2}
                step=".05"
                value={r[k] ?? 1}
                set={(v) => set({ ...r, [k]: +v })}
              />
              <button onClick={() => set({ ...r, [k]: null })}>模型預設</button>
            </div>
          ))}
          <small>
            建議只調一項。溫度可從日常 0.8、創意劇情 1.0
            開始。部分模型不支援抽樣設定。
          </small>
          <button
            onClick={() => {
              const { temperature, top_p, ...rest } = r;
              set(rest);
            }}
          >
            抽樣參數沿用全域設定
          </button>
        </section>
        <button
          className="primary"
          disabled={!r.name.trim()}
          onClick={() => save({ ...r, name: r.name.trim() })}
        >
          儲存角色
        </button>
      </div>
    </Modal>
    {picking && (
      <ModelPicker
        nested
        title="固定模型"
        available={providers}
        provider={fixedP || undefined}
        model={r.preferredModel}
        cfg={cfg}
        temp={false}
        close={() => setPicking(false)}
        none={{ label: "不固定（沿用一般對話）", hint: "跟隨目前選用的模型" }}
        onSelect={(preferredProvider, preferredModel) => {
          const next = { ...r, preferredProvider, preferredModel };
          const p = providers.find((x) => x.id === preferredProvider);
          if (p && levels(p.url, preferredModel, p.efforts).length <= 1)
            delete next.preferredEffort;
          set(next);
        }}
      />
    )}
    </>
  );
}

const modelId = ruleKey;
export function capabilities(p, m, cfg) {
  const key = modelId(p, m),
    rule = cfg.modelRules?.[key] || {},
    meta = p.metadata?.[m] || {};
  const name = m
    .split("/")
    .pop()
    .toLowerCase()
    .replace(/:free$/, "");
  const oss = /^gpt-oss-(20b|120b)$/.test(name),
    multi = ["gpt-4o-mini", "gemini-2.5-flash"].includes(name);
  const vision =
    rule.vision ??
    rule.tests?.vision?.ok ??
    rule.report?.vision ??
    (Array.isArray(meta.inputs) && meta.inputs.length
      ? meta.inputs.includes("image")
      : oss
        ? false
        : multi ||
            /^(gemma-3-(4|12|27)b-it|llama-3\.2-(11|90)b-vision-instruct)$/.test(
              name,
            )
          ? true
          : null);
  const tools =
    rule.tools ??
    rule.tests?.tools?.ok ??
    rule.report?.tools ??
    (Array.isArray(meta.params) && meta.params.length
      ? meta.params.includes("tools")
      : oss || multi
        ? true
        : null);
  return {
    key,
    rule,
    vision,
    tools,
    thinking:
      rule.tests?.think?.ok ??
      (rule.report?.think ||
      meta.params?.some?.((v) =>
        ["reasoning", "reasoning_effort", "thinking"].includes(v),
      ) ||
      levels(p.url, m, p.efforts).length > 1
        ? true
        : null),
  };
}
export function Badges({ p, m, cfg }) {
  const { thinking, vision, tools } = capabilities(p, m, cfg);
  return (
    <span className="signals">
      {[
        [Lightbulb, "思考", thinking],
        [Eye, "視覺", vision],
        [Wrench, "工具", tools],
      ].map(([Glyph, name, on], i) => {
        const label =
          name +
          " · " +
          (on ? "支援" : on === null ? "尚未確認" : i ? "不支援" : "未開放");
        return (
          <span
            key={name}
            title={label}
            aria-label={label}
            className={on ? "lit" : ""}
          >
            <Glyph size={15} />
            {on === null && "?"}
          </span>
        );
      })}
    </span>
  );
}
const PAGE = 50;
function ModelAdmin({ cfg, config, creds, catalog, loading }) {
  const sources = [...creds.providers, ...(creds.cli || []).filter((x) => x.ready)];
  const [id, choose] = useState(cfg.provider),
    [query, search] = useState(""),
    [editing, edit] = useState(null),
    [freeOnly, setFree] = useState(false),
    [shown, more] = useState(PAGE),
    [confirm, ask] = useState(null),
    [cliList, setCliList] = useState({}),
    [revision, reload] = useState(0);
  const p = sources.find((x) => x.id === id) || sources[0];
  // CLI 的清單來自 cliPath models；API 供應商用已儲存的 models。
  React.useEffect(() => {
    if (!p?.cli) return;
    let alive = true;
    setCliList({ id: p.id, loading: true });
    api("cliPath", { key: p.key, action: "models" })
      .then((ids) => alive && setCliList({ id: p.id, ids }))
      .catch((e) => alive && setCliList({ id: p.id, error: e.message }));
    return () => {
      alive = false;
    };
  }, [p?.id, p?.file, revision]);
  const cliState = cliList.id === p?.id ? cliList : {};
  const list = p?.cli
    ? (cliState.ids || []).filter((m) => m !== p.name)
    : p?.models || [];
  const [expanded, expandBatch] = useState(false);
  const [chosen, pick] = useState([]),
    [kinds, setKinds] = useState(["text"]),
    [progress, status] = useState(""),
    [busy, run] = useState(false),
    [filter, scope] = useState("all"),
    stop = React.useRef(false);
  React.useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  React.useEffect(() => {
    pick([]);
    status("");
    more(PAGE);
    ask(null);
  }, [p?.id, query, filter, freeOnly]);
  if (!p) return <p>請先新增 API 服務，或在「CLI 連接」設定已登入的 CLI。</p>;
  // matches 為全部符合的項目（不分頁）；全選會選到全部，畫面只先顯示一頁。
  const matches = filterModels(list, {
    rules: cfg.modelRules,
    p,
    query,
    scope: filter,
    free: freeOnly,
  });
  const page = matches.slice(0, shown);
  const selected = matches.filter((m) => chosen.includes(m));
  const changeRules = (items, fn) =>
    config((prev) => {
      const modelRules = { ...prev.modelRules };
      for (const m of items) {
        const { key, rule } = capabilities(p, m, prev);
        modelRules[key] = { ...rule, ...fn(rule) };
      }
      return { modelRules };
    });
  function visibility(hidden) {
    config((prev) => ({
      modelRules: setHidden(prev.modelRules, p, selected, hidden),
    }));
    status(
      "已" + (hidden ? "隱藏" : "顯示") + " " + selected.length + " 個模型",
    );
    pick([]);
  }
  // 快捷操作作用於此供應商的全部模型（不受搜尋與篩選影響），先確認再執行。
  const keepFree = planKeepFree(list, cfg.modelRules, p),
    showAll = planShowAll(list, cfg.modelRules, p);
  function applyConfirmed() {
    const c = confirm;
    ask(null);
    if (!c) return;
    config((prev) => {
      let rules = setHidden(prev.modelRules, p, c.hide, true);
      rules = setHidden(rules, p, c.show, false);
      return { modelRules: rules };
    });
    pick([]);
    status(
      "已隱藏 " + c.hide.length + " 個、顯示 " + c.show.length + " 個模型",
    );
  }
  async function batch() {
    if (!selected.length || busy || !kinds.length) return;
    stop.current = false;
    run(true);
    let count = 0,
      ok = 0,
      reason = "";
    try {
      // 逐項送出，遇到共用金鑰或額度問題即結束，不重試整批。
      outer: for (const m of selected) {
        for (const kind of kinds) {
          if (stop.current) break outer;
          status(
            count +
              1 +
              " / " +
              selected.length * kinds.length +
              " · " +
              m +
              " · " +
              checks[kind],
          );
          const row = await api("probe", {
            id: p.id,
            url: p.url,
            model: m,
            kind,
          });
          count++;
          if (row.ok) ok++;
          changeRules([m], (rule) => ({
            tests: { ...rule.tests, [kind]: row },
            checkedAt: Date.now(),
          }));
          if (row.stop) {
            reason = row.label;
            break outer;
          }
          if (kind === "text" && !row.ok) break;
        }
      }
    } catch {
      reason = "連線失敗";
    } finally {
      run(false);
      status(
        (reason || (stop.current ? "已停止" : "完成")) +
          " · 已測 " +
          count +
          " 項，通過 " +
          ok +
          " 項",
      );
    }
  }
  return (
    <div className="admin">
      <div className="admin-tools" inert={busy || undefined}>
        <select
          aria-label="服務商"
          value={p.id}
          onChange={(e) => {
            choose(e.target.value);
            search("");
            edit(null);
          }}
        >
          {sources.map((x) => (
            <option key={x.id} value={x.id}>
              {x.cli ? "CLI · " : ""}
              {x.name}
            </option>
          ))}
        </select>
        <button
          disabled={p.cli ? !!cliState.loading : loading || !p.keys.length}
          onClick={() => (p.cli ? reload((x) => x + 1) : catalog(p.id))}
        >
          <RefreshCw />
          更新清單
        </button>
      </div>
      <div inert={busy || undefined}>
        <Field placeholder="搜尋模型 ID" value={query} set={search} />
        {p.cli && (
          <small role="status">
            {cliState.loading
              ? "正在讀取 CLI 模型清單…"
              : cliState.error
                ? "取得失敗：" + cliState.error
                : "CLI 模型 · 共 " + list.length + " 個"}
          </small>
        )}
        <div className="batch-actions">
          <div className="seg" role="group" aria-label="顯示狀態">
            {[
              ["all", "全部"],
              ["visible", "已顯示"],
              ["hidden", "已隱藏"],
            ].map(([v, t]) => (
              <button key={v} aria-pressed={filter === v} onClick={() => scope(v)}>
                {t}
              </button>
            ))}
          </div>
          <button
            className="pill"
            aria-pressed={freeOnly}
            onClick={() => setFree(!freeOnly)}
          >
            {freeOnly && <Check />}
            只看免費
          </button>
          <button
            className="batch-toggle"
            aria-expanded={expanded}
            aria-controls="batch-tools"
            onClick={() => expandBatch(!expanded)}
          >
            批量操作 · {selected.length} / {matches.length}{" "}
            <span aria-hidden="true">{expanded ? "▴" : "▾"}</span>
          </button>
        </div>
      </div>
      {expanded && (
        <div id="batch-tools">
          <div inert={busy || undefined}>
            <div className="batch-actions">
              <button onClick={() => pick(matches)}>全選符合項目</button>
              <button
                onClick={() => pick(matches.filter((m) => !chosen.includes(m)))}
              >
                反選
              </button>
              <button onClick={() => pick([])}>清除選取</button>
            </div>
            <div className="batch-actions quick">
              <button
                disabled={!keepFree.free || !(keepFree.hide.length + keepFree.show.length)}
                title={keepFree.free ? "" : "此清單沒有免費模型"}
                onClick={() => ask({ kind: "free", ...keepFree })}
              >
                只保留免費（隱藏其他全部）
              </button>
              <button
                disabled={!showAll.length}
                onClick={() => ask({ kind: "all", hide: [], show: showAll })}
              >
                全部顯示
              </button>
            </div>
            {confirm && (
              <div className="batch-confirm" role="alertdialog" aria-label="確認批量操作">
                <p>
                  {confirm.kind === "free"
                    ? "將隱藏 " +
                      confirm.hide.length +
                      " 個非免費模型，並顯示 " +
                      confirm.show.length +
                      " 個免費模型（共影響 " +
                      (confirm.hide.length + confirm.show.length) +
                      " 個，範圍為此供應商全部模型）。"
                    : "將顯示 " +
                      confirm.show.length +
                      " 個目前被隱藏的模型。"}
                </p>
                <button className="primary" onClick={applyConfirmed}>
                  確認
                </button>
                <button onClick={() => ask(null)}>取消</button>
              </div>
            )}
            <div className="batch-actions">
              <button
                disabled={!selected.length}
                onClick={() => visibility(true)}
              >
                批量隱藏
              </button>
              <button
                disabled={!selected.length}
                onClick={() => visibility(false)}
              >
                批量顯示
              </button>
            </div>
            {!p.cli && (
            <div className="batch-actions">
              <span className="batch-label">測試項目</span>
              {Object.entries(checks).map(([k, label]) => (
                <button
                  key={k}
                  className="pill"
                  aria-pressed={kinds.includes(k)}
                  onClick={() =>
                    setKinds(
                      Object.keys(checks).filter((x) =>
                        x === k ? !kinds.includes(x) : kinds.includes(x),
                      ),
                    )
                  }
                >
                  {kinds.includes(k) && <Check />}
                  {label.replace("請求", "")}
                </button>
              ))}
            </div>
            )}
          </div>
          {p.cli ? (
            <small>CLI 模型不支援能力測試，僅提供隱藏／顯示與設為預設。</small>
          ) : (
          <div className="batch-actions">
            {busy ? (
              <button
                onClick={() => {
                  stop.current = true;
                  status("本次請求結束後停止");
                }}
              >
                停止測試
              </button>
            ) : (
              <button
                className="primary"
                disabled={!p.keys.length || !selected.length || !kinds.length}
                onClick={batch}
              >
                批量測試
              </button>
            )}
            <small>
              最多 {selected.length * kinds.length} 次請求，會使用 API 額度
            </small>
          </div>
          )}
        </div>
      )}
      <small role="status" style={{ overflowWrap: "anywhere" }}>
        {progress}
      </small>
      {!matches.length && <p>沒有符合條件的模型</p>}
      {matches.length > page.length && (
        <small role="status">
          已顯示 {page.length} / {matches.length}（全選會包含未顯示的項目）
        </small>
      )}
      {page.map((m) => {
        const { key, rule, vision, tools } = capabilities(p, m, cfg);
        const patch = (v) => changeRules([m], () => v);
        return (
          <div className="model-entry" key={key} inert={busy || undefined}>
            <div>
              <label className="batch-name">
                <input
                  type="checkbox"
                  checked={selected.includes(m)}
                  onChange={(e) =>
                    pick(
                      e.target.checked
                        ? [...selected, m]
                        : selected.filter((x) => x !== m),
                    )
                  }
                />
                <strong>{m}</strong>
              </label>
              {rule.hidden && <small>已隱藏</small>}
              {rule.tests && (
                <small className="batch-report">
                  {Object.keys(checks)
                    .filter((k) => rule.tests[k])
                    .map(
                      (k) =>
                        checks[k].replace("請求", "") +
                        " " +
                        rule.tests[k].label,
                    )
                    .join(" · ")}
                </small>
              )}
              {!p.cli && <Badges {...{ p, m, cfg }} />}
            </div>
            {!p.cli && <Probe {...{ p, m, rule, patch }} />}
            <button
              aria-label={"管理 " + m}
              onClick={() => edit(key === editing ? null : key)}
            >
              <SlidersHorizontal />
            </button>
            <button onClick={() => patch({ hidden: !rule.hidden })}>
              {rule.hidden ? "顯示" : "隱藏"}
            </button>
            {editing === key && (
              <section>
                {(p.cli ? [] : [
                  ["vision", "視覺", vision],
                  ["tools", "工具", tools],
                ]).map(([k, label, val]) => (
                  <label key={k}>
                    {label} ·{" "}
                    {val === null ? "尚未確認" : val ? "支援" : "不支援"}
                    <select
                      value={String(rule[k] ?? "")}
                      onChange={(e) =>
                        patch({
                          [k]:
                            e.target.value === ""
                              ? null
                              : e.target.value === "true",
                        })
                      }
                    >
                      <option value="">自動判斷</option>
                      <option value="true">支援</option>
                      <option value="false">不支援</option>
                    </select>
                  </label>
                ))}
                <button
                  disabled={!p.cli && !p.keys.length}
                  onClick={() =>
                    config({
                      provider: p.id,
                      model: m,
                      modelRules: {
                        ...cfg.modelRules,
                        [key]: { ...rule, hidden: false },
                      },
                    })
                  }
                >
                  {cfg.provider === p.id && cfg.model === m
                    ? "目前預設"
                    : "設為預設"}
                </button>
              </section>
            )}
          </div>
        );
      })}
      {matches.length > page.length && (
        <button onClick={() => more((n) => n + PAGE)}>
          顯示更多（還有 {matches.length - page.length} 個）
        </button>
      )}
    </div>
  );
}
function Connections({ creds, update, notify, insert }) {
  const [url, setUrl] = useState(creds.remote || ""),
    [token, setToken] = useState(""),
    [tools, list] = useState([]),
    [selected, choose] = useState(null),
    [args, setArgs] = useState("{}"),
    [result, preview] = useState(null),
    [busy, wait] = useState(false),
    [status, setStatus] = useState("");
  const reset = () => {
    list([]);
    choose(null);
    preview(null);
    setStatus("");
  };
  async function run(op) {
    wait(true);
    preview(null);
    setStatus("");
    try {
      if (op === "save" || op === "remove") {
        const data = await api("mcp", {
          save: true,
          url,
          token,
          remove: op === "remove",
        });
        update(data);
        setUrl(data.remote);
        setToken("");
        reset();
        setStatus(data.remote ? "已儲存，請測試連線。" : "已移除連線");
        return;
      }
      if (op === "list") {
        reset();
        const rows = await api("mcp", { url });
        list(rows);
        setStatus("已連線 · " + rows.length + " 個工具");
        return;
      }
      const params = JSON.parse(args);
      if (!params || typeof params !== "object" || Array.isArray(params))
        throw Error("參數須為 JSON 物件");
      preview(
        await api("mcp", {
          url,
          call: { name: selected.name, arguments: params },
        }),
      );
    } catch (e) {
      setStatus(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="admin">
      <small>
        Streamable HTTP · 僅傳送你確認的工具參數，不會自動傳送對話。
      </small>
      <Field
        label="伺服器網址"
        disabled={busy}
        placeholder="https://example.com/mcp"
        value={url}
        set={(v) => {
          reset();
          setUrl(v);
          setToken("");
        }}
      />
      <Field
        label="Bearer Token（選填）"
        type="password"
        disabled={busy}
        placeholder="留空沿用同網址憑證，移除連線可清除"
        value={token}
        set={(v) => {
          reset();
          setToken(v);
        }}
      />
      <div className="admin-tools">
        <button
          className="primary"
          disabled={busy || !url}
          onClick={() => run("save")}
        >
          儲存連線
        </button>
        <button
          disabled={busy || !url || url !== creds.remote || !!token}
          onClick={() => run("list")}
        >
          測試連線
        </button>
        {creds.remote && (
          <button disabled={busy} onClick={() => run("remove")}>
            移除連線
          </button>
        )}
      </div>
      <small role="status">{busy ? "處理中…" : status}</small>
      {!!tools.length && (
        <select
          aria-label="選擇工具"
          disabled={busy}
          value={selected?.name || ""}
          onChange={(e) => {
            choose(tools.find((t) => t.name === e.target.value));
            setArgs("{}");
            preview(null);
          }}
        >
          <option value="">選擇工具</option>
          {tools.map((t) => (
            <option key={t.name}>{t.name}</option>
          ))}
        </select>
      )}
      {selected && (
        <>
          <p>{selected.description}</p>
          <details>
            <summary>參數格式</summary>
            <pre>{JSON.stringify(selected.inputSchema, null, 2)}</pre>
          </details>
          <Field
            label="工具參數 JSON"
            multi
            disabled={busy}
            value={args}
            set={(v) => {
              setArgs(v);
              preview(null);
            }}
          />
          <small>請先核對網址、工具與參數，執行可能改動遠端資料。</small>
          <button
            className="primary"
            disabled={busy}
            onClick={() => run("call")}
          >
            確認執行 {selected.name}
          </button>
        </>
      )}
      {result && (
        <>
          <strong>{result.failed ? "工具執行失敗" : "結果預覽"}</strong>
          <pre>{result.text}</pre>
          {!result.failed && insert && (
            <button onClick={() => insert(result.text)}>加入草稿</button>
          )}
        </>
      )}
    </div>
  );
}

const checks = {
  text: "文字請求",
  vision: "視覺請求",
  tools: "工具使用請求",
  think: "思考請求",
};
function Probe({ p, m, rule, patch }) {
  const ref = React.useRef(),
    [selected, set] = useState(Object.keys(checks)),
    [busy, wait] = useState(false),
    [results, show] = useState(null),
    [info, describe] = useState("");
  async function inspect() {
    wait(true);
    try {
      const { inputs, params } = await api("inspectModel", {
        id: p.id,
        model: m,
        url: p.url,
      });
      const report = {
        vision:
          Array.isArray(inputs) && inputs.length
            ? inputs.includes("image")
            : null,
        tools:
          Array.isArray(params) && params.length
            ? params.includes("tools")
            : null,
        think:
          Array.isArray(params) &&
          params.some((v) =>
            ["reasoning", "reasoning_effort", "thinking"].includes(v),
          )
            ? true
            : null,
      };
      patch({ report });
      describe(
        "供應商資料 · " +
          ["vision", "tools", "think"]
            .map(
              (k) =>
                checks[k] +
                " " +
                (report[k] == null ? "未提供" : report[k] ? "支援" : "不支援"),
            )
            .join(" / "),
      );
    } catch (e) {
      describe(e.message);
    } finally {
      wait(false);
    }
  }
  async function start() {
    wait(true);
    const rows = {};
    show({});
    for (const kind of selected) {
      if (!ref.current?.open) break;
      try {
        rows[kind] = await api("probe", {
          id: p.id,
          url: p.url,
          model: m,
          kind,
        });
      } catch {
        rows[kind] = { label: "連線失敗", stop: true };
      }
      show({ ...rows });
      if (rows[kind].stop) break;
    }
    if (ref.current?.open)
      patch({ tests: { ...rule.tests, ...rows }, checkedAt: Date.now() });
    wait(false);
  }
  return (
    <>
      <button
        disabled={!p.keys.length}
        onClick={() => {
          show(null);
          describe("");
          ref.current.showModal();
        }}
      >
        檢查
      </button>
      <dialog
        ref={ref}
        className="probe"
        onKeyDown={(e) => e.stopPropagation()}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header>
          <b>{results ? "模型測試結果" : "檢查模型"}</b>
          <Icon
            icon={X}
            label="關閉檢查"
            disabled={busy}
            onClick={() => ref.current.close()}
          />
        </header>
        <h3>{m}</h3>
        {!results && (
          <>
            <button disabled={busy} onClick={inspect}>
              取得供應商資料
            </button>
            <small role="status">
              {info || "僅讀取清單，不送出生成請求。"}
            </small>
          </>
        )}
        <p>
          {busy
            ? "測試中…"
            : results
              ? Object.values(results).some((r) => r.ok)
                ? "連線成功，個別結果如下"
                : "未確認支援，請檢查服務回應"
              : "每項最多一次請求，可能消耗額度。視覺僅傳四色測試圖，不傳對話，不實際執行工具。"}
        </p>
        <section>
          {Object.entries(checks)
            .filter(([k]) => !results || selected.includes(k))
            .map(([k, label]) => (
              <label key={k}>
                {label}
                {results ? (
                  <span className={results[k]?.ok ? "pass" : ""}>
                    {results[k]?.ok
                      ? "✓ "
                      : results[k]?.ok === false
                        ? "× "
                        : ""}
                    {results[k]?.label || "未測試"}
                  </span>
                ) : (
                  <input
                    type="checkbox"
                    checked={selected.includes(k)}
                    onChange={(e) =>
                      set(
                        e.target.checked
                          ? [...selected, k]
                          : selected.filter((v) => v !== k),
                      )
                    }
                  />
                )}
              </label>
            ))}
        </section>
        <small>
          工具只檢查呼叫格式。未回報推理資訊時，思考結果顯示無法確認。手動設定優先。
        </small>
        <button
          className="primary"
          disabled={busy || !selected.length}
          onClick={() => (results ? ref.current.close() : start())}
        >
          {results ? "確認" : "開始檢查"}
        </button>
      </dialog>
    </>
  );
}

function CliPath({ item, update, notify }) {
  const [file, set] = useState(item.file),
    [busy, wait] = useState(false),
    [msg, report] = useState("");
  async function act(action, value = file) {
    wait(true);
    report(
      {
        check: "正在測試收發…",
        version: "正在讀取版本…",
        login: "等待瀏覽器登入…",
      }[action] || "",
    );
    try {
      const result = await api("cliPath", {
        key: item.key,
        action,
        file: value,
      });
      if (["login", "version", "check"].includes(action)) {
        report(result);
        return;
      }
      if (action === "save") {
        update(result);
        set(result.cli.find((x) => x.key === item.key).file);
        report(value ? "已儲存，登入狀態由 CLI 管理。" : "已移除路徑");
      } else if (result) {
        set(result);
        report("按儲存套用路徑");
      } else if (action === "detect") report("未偵測到執行檔，請手動選取");
    } catch (e) {
      report(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="cli-path">
      <strong>{item.name}</strong>
      <small>
        {item.ready ? "路徑有效" : item.file ? "找不到檔案" : "未設定"}
      </small>
      <input
        aria-label={item.name + " 執行檔路徑"}
        placeholder={item.key === "opencode"
          ? "opencode-cli.exe、opencode.exe、opencode.cmd 或所在資料夾"
          : item.key + ".cmd、" + item.key + ".exe 或所在資料夾"}
        value={file}
        disabled={busy}
        onChange={(e) => {
          set(e.target.value);
          report("請先儲存路徑");
        }}
      />
      <div className="batch-actions">
        <button disabled={busy} onClick={() => act("detect")}>
          自動偵測
        </button>
        <button disabled={busy} onClick={() => act("browse")}>
          瀏覽…
        </button>
        <button
          className="primary"
          disabled={busy || !file.trim()}
          onClick={() => act("save")}
        >
          儲存
        </button>
        {item.ready && (
          <>
            <button
              disabled={busy || file !== item.file}
              onClick={() => act("login")}
            >
              登入
            </button>
            <button
              disabled={busy || file !== item.file}
              onClick={() => act("version")}
            >
              檢查版本
            </button>
            <button
              disabled={busy || file !== item.file}
              onClick={() => act("check")}
            >
              測試收發
            </button>
          </>
        )}
        {item.file && (
          <button disabled={busy} onClick={() => act("save", "")}>
            移除路徑
          </button>
        )}
      </div>
      {item.ready && (
        <small style={{ gridColumn: "1/-1" }}>
          測試收發會送出一則隨機代碼，可能消耗額度。測試不會傳送對話紀錄。
        </small>
      )}
      <small role="status" aria-live="polite">
        {msg}
      </small>
    </div>
  );
}

// ---- 自訂 CLI ----
const lines = (v) => (Array.isArray(v) ? v.join("\n") : v || "");
function formFrom(c) {
  return {
    id: c?.id,
    name: c?.name || "",
    file: c?.file || "",
    args: lines(c?.args),
    input: c?.input || "stdin",
    mode: c?.output?.mode || "text",
    path: c?.output?.path || "",
    modelArgs: lines(c?.modelArgs),
    defaultModel: c?.defaultModel || "",
    listArgs: lines(c?.listArgs),
    versionArgs: lines(c?.versionArgs?.length ? c.versionArgs : ["--version"]),
    effortArgs: lines(c?.effortArgs),
    efforts: (c?.efforts || []).join(", "),
    timeout: String(c?.timeout || 180),
    env: Object.entries(c?.env || {})
      .map(([k, v]) => k + "=" + v)
      .join("\n"),
  };
}
function CustomCli({ item, update, notify, cfg, config }) {
  const [busy, wait] = useState(false),
    [msg, report] = useState(""),
    [editing, edit] = useState(false),
    [removing, ask] = useState(false);
  async function act(action) {
    wait(true);
    report(
      { check: "正在測試收發…", version: "正在讀取版本…" }[action] || "",
    );
    try {
      report(await api("cliPath", { key: item.key, action }));
    } catch (e) {
      report(e.message);
    } finally {
      wait(false);
    }
  }
  async function remove() {
    wait(true);
    try {
      update(await api("customCli", { action: "remove", id: item.custom.id }));
      // 清除該 CLI 的模型規則與思考設定，並重設目前選取。
      config((prev) => purgeProvider(prev, item.id));
      notify("已移除自訂 CLI，並清除其模型規則與思考設定");
    } catch (e) {
      report(e.message);
      wait(false);
    }
  }
  if (editing)
    return (
      <CustomCliForm
        initial={item.custom}
        {...{ update, notify }}
        creds={{}}
        done={() => edit(false)}
      />
    );
  return (
    <div className="cli-path">
      <strong>{item.name}</strong>
      <small>
        {item.ready ? "路徑有效" : item.note || "找不到檔案"} ·{" "}
        {item.custom.input === "arg" ? "參數 {prompt}" : "stdin"}
      </small>
      <small style={{ gridColumn: "1/-1", overflowWrap: "anywhere" }}>
        {item.file}
      </small>
      <div className="batch-actions">
        <button disabled={busy || !item.ready} onClick={() => act("version")}>
          檢查版本
        </button>
        <button disabled={busy || !item.ready} onClick={() => act("check")}>
          測試收發
        </button>
        <button disabled={busy} onClick={() => act("login")}>
          登入
        </button>
        <button disabled={busy} onClick={() => edit(true)}>
          編輯
        </button>
        {removing ? (
          <>
            <button className="danger" disabled={busy} onClick={remove}>
              確認移除
            </button>
            <button disabled={busy} onClick={() => ask(false)}>
              取消
            </button>
          </>
        ) : (
          <button disabled={busy} onClick={() => ask(true)}>
            移除
          </button>
        )}
      </div>
      <small role="status" aria-live="polite">
        {msg}
      </small>
    </div>
  );
}
function CustomCliForm({ initial, update, notify, creds, done }) {
  const [open, setOpen] = useState(!!initial),
    [f, setF] = useState(() => formFrom(initial)),
    [busy, wait] = useState(false),
    [msg, report] = useState(""),
    [tpl, setTpl] = useState("");
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const templates = creds?.customTemplates || [];
  if (!open)
    return (
      <div className="batch-actions">
        <button className="soft" onClick={() => setOpen(true)}>
          <Plus />
          新增自訂 CLI
        </button>
      </div>
    );
  function applyTemplate(id) {
    setTpl(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setF({ ...formFrom({ ...t.config }), file: f.file });
    report(t.verified);
  }
  async function pick(action) {
    wait(true);
    try {
      const v = await api("customCli", {
        action,
        name: (templates.find((x) => x.id === tpl)?.detect) || f.name.trim(),
      });
      if (v) {
        set("file")(v);
        report("已填入路徑，請確認後儲存。");
      } else if (action === "detect") report("未偵測到執行檔，請手動選取");
    } catch (e) {
      report(e.message);
    } finally {
      wait(false);
    }
  }
  async function save() {
    wait(true);
    try {
      const { mode, path, ...rest } = f;
      update(
        await api("customCli", {
          action: "save",
          config: { ...rest, output: { mode, path } },
        }),
      );
      notify("已儲存自訂 CLI");
      if (done) done();
      else {
        setOpen(false);
        setF(formFrom());
      }
    } catch (e) {
      report(e.message);
      wait(false);
    }
  }
  return (
    <div className="cli-path">
      <strong>{initial ? "編輯自訂 CLI" : "新增自訂 CLI"}</strong>
      {!initial && (
        <label className="field" style={{ gridColumn: "1/-1" }}>
          快速套用範本
          <select value={tpl} onChange={(e) => applyTemplate(e.target.value)}>
            <option value="">不使用範本</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div style={{ gridColumn: "1/-1" }}>
        <Field label="顯示名稱" value={f.name} set={set("name")} />
        <Field
          label="執行檔路徑（.exe 或 .cmd 完整路徑）"
          value={f.file}
          set={set("file")}
          placeholder="例如 C:\Users\你\AppData\Roaming\npm\claude.cmd"
        />
        <div className="batch-actions">
          <button disabled={busy} onClick={() => pick("detect")}>
            自動偵測
          </button>
          <button disabled={busy} onClick={() => pick("browse")}>
            瀏覽…
          </button>
        </div>
        <Field
          multi
          rows={3}
          label="對話參數（每行一個，或 JSON 陣列；可用 {model}、{effort}、{prompt}）"
          value={f.args}
          set={set("args")}
        />
        <label className="field">
          提示輸入方式
          <select value={f.input} onChange={(e) => set("input")(e.target.value)}>
            <option value="stdin">stdin（預設，推薦）</option>
            <option value="arg">作為參數 {"{prompt}"}（僅限 .exe 或可解析的 shim）</option>
          </select>
        </label>
        <label className="field">
          輸出解析
          <select value={f.mode} onChange={(e) => set("mode")(e.target.value)}>
            <option value="text">純文字（stdout 全部）</option>
            <option value="jsonl">JSON Lines（指定欄位）</option>
            <option value="json">單一 JSON（指定欄位）</option>
          </select>
        </label>
        {f.mode !== "text" && (
          <Field
            label="欄位路徑（例如 text 或 message.content）"
            value={f.path}
            set={set("path")}
          />
        )}
        <Field
          multi
          rows={2}
          label="模型參數（選填，例如 --model {model}）"
          value={f.modelArgs}
          set={set("modelArgs")}
        />
        <Field label="預設模型（選填）" value={f.defaultModel} set={set("defaultModel")} />
        <Field
          multi
          rows={2}
          label="模型清單指令（選填，輸出每行一個 ID 或 JSON）"
          value={f.listArgs}
          set={set("listArgs")}
        />
        <Field label="版本參數" value={f.versionArgs} set={set("versionArgs")} />
        <Field
          label="思考參數範本（選填，例如 --effort {effort}）"
          value={f.effortArgs}
          set={set("effortArgs")}
        />
        <Field
          label="思考允許值（逗號分隔，由小到大；與範本需一起填）"
          value={f.efforts}
          set={set("efforts")}
          placeholder="low, medium, high"
        />
        <Field label="逾時秒數（5-3600）" value={f.timeout} set={set("timeout")} />
        <Field
          multi
          rows={2}
          label="額外環境變數（KEY=value，每行一個；以明文存放，請勿放金鑰）"
          value={f.env}
          set={set("env")}
        />
      </div>
      <div className="batch-actions">
        <button className="primary" disabled={busy} onClick={save}>
          儲存
        </button>
        <button
          disabled={busy}
          onClick={() => (done ? done() : (setOpen(false), setF(formFrom())))}
        >
          取消
        </button>
      </div>
      <small role="status" aria-live="polite">
        {msg}
      </small>
    </div>
  );
}

// 篩選只改變預覽，點選模型才切換供應商。
export function ModelPicker({
  available,
  provider,
  model,
  cfg,
  role,
  temp,
  updateRole,
  config,
  close,
  dialog: go,
  onSelect,
  nested = false,
  none,
  title = "選擇模型",
}) {
  // 內嵌（角色表單）時不跳轉到其他視窗，避免遺失尚未儲存的內容。
  const dialog = nested ? () => {} : go;
  const root = React.useRef();
  React.useEffect(() => {
    if (!nested) return;
    // 只關閉選擇器，不讓 Esc 連帶關閉下層的角色表單。
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [nested]);
  const choices = available.filter((p) =>
    p.cli ? p.ready && !temp : p.keys.length,
  );
  const [id, choose] = useState(provider?.id);
  const [query, search] = useState(""),
    [freeOnly, setFree] = useState(false);
  const p = choices.find((v) => v.id === id) ?? choices[0];
  const [result, setResult] = useState({}),
    [revision, reload] = useState(0);
  React.useEffect(() => {
    if (!p?.cli) return;
    let alive = true;
    setResult({ id: p.id, loading: true });
    api("cliPath", { key: p.key, action: "models" })
      .then((ids) => {
        if (alive) setResult({ id: p.id, ids });
      })
      .catch(() => {
        if (alive) setResult({ id: p.id, error: true });
      });
    return () => {
      alive = false;
    };
  }, [p?.id, p?.file, revision]);
  const catalog = result.id === p?.id ? result : {};
  const choicesForModel = p?.cli
    ? [
        ...new Set([
          p.name,
          ...(catalog.ids || []),
          ...(p.id === provider?.id && model ? [model] : []),
        ]),
      ]
    : p?.models || [];
  const term = query.trim();
  // 套用設定中的隱藏規則（CLI 與 API 相同）；CLI 的預設項目不受影響。
  const pool = choicesForModel.filter(
    (m) =>
      (p?.cli && m === p.name) ||
      (nested && p.id === provider?.id && m === model) ||
      !isHidden(cfg.modelRules, p, m),
  );
  const hiddenCount = choicesForModel.filter(
    (m) =>
      !(p?.cli && m === p.name) &&
      !(nested && p.id === provider?.id && m === model) &&
      isHidden(cfg.modelRules, p, m),
  ).length;
  const visible = pool.filter(
    (m) =>
      m.toLowerCase().includes(term.toLowerCase()) &&
      (!freeOnly || (!(p?.cli && m === p.name) && isFree(m))),
  );
  const allHidden =
    p?.cli &&
    hiddenCount > 0 &&
    !pool.some((m) => m !== p.name) &&
    !catalog.loading;
  const manual =
    p?.cli &&
    (p.custom
      ? /^[a-z0-9][a-z0-9_.:/+@#-]{0,199}$/i
      : /^[a-z0-9][a-z0-9_.:/+@-]{0,199}$/i
    ).test(term) &&
    !pool.includes(term) &&
    (p.key !== "opencode" || /^[^/]+\/.+/.test(term));
  function selectModel(m) {
    if (onSelect) onSelect(p.id, m);
    else if (role) updateRole({ preferredProvider: p.id, preferredModel: m });
    else config({ provider: p.id, model: m });
    close();
  }
  const defName = p?.cli ? p.name : null;
  const matched = pool.filter(
    (m) => m !== defName && m.toLowerCase().includes(term.toLowerCase()),
  );
  const freeCount = matched.filter(isFree).length;
  const shownCount = visible.filter((m) => m !== defName).length;
  const cliNote = !p?.cli
    ? ""
    : catalog.loading
      ? "正在讀取模型…"
      : catalog.error
        ? "取得失敗，可手動輸入模型 ID"
        : catalog.ids?.length === 1 && catalog.ids[0] === "auto"
          ? "CLI 只回傳 auto，可手動指定其他 ID"
          : "";
  const empty =
    manual || visible.length || allHidden
      ? null
      : !p
        ? { icon: KeyRound, text: "尚未設定供應商", act: "API 設定", go: () => dialog("api") }
        : freeOnly
          ? {
              icon: SearchX,
              text: query ? "沒有符合搜尋的免費模型" : "沒有免費模型",
              act: "顯示全部",
              local: true,
              go: () => setFree(false),
            }
          : query
            ? {
                icon: SearchX,
                text: "找不到符合「" + term + "」的模型",
                act: "清除搜尋",
                local: true,
                go: () => search(""),
              }
            : {
                icon: SlidersHorizontal,
                text: "沒有可選模型",
                act: "前往模型管理",
                go: () => dialog("admin"),
              };
  return (
    <Modal title={title} close={close}>
      <div
        className="model-picker"
        ref={root}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          const rows = [...root.current.querySelectorAll(".model-row")];
          if (!rows.length) return;
          const at = rows.indexOf(document.activeElement);
          const next =
            e.key === "ArrowDown"
              ? rows[at + 1] || (at < 0 ? rows[0] : rows[at])
              : at > 0
                ? rows[at - 1]
                : null;
          if (!next && e.target.matches("button.model-row")) {
            e.preventDefault();
            root.current.querySelector("input[type=search]")?.focus();
          } else if (next) {
            e.preventDefault();
            next.focus();
          }
        }}
      >
        <div className="picker-tools">
          <label>
            供應商
            <select
              aria-label="供應商"
              disabled={!p}
              value={p?.id ?? ""}
              onChange={(e) => {
                choose(e.target.value);
                search("");
              }}
            >
              {!p && <option value="">尚未設定</option>}
              {choices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.cli ? "CLI · " : ""}
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <input
            type="search"
            placeholder={
              p?.cli
                ? p.key === "opencode"
                  ? "搜尋或輸入 供應商/模型"
                  : "搜尋或輸入模型 ID"
                : "搜尋此供應商的模型"
            }
            aria-label="搜尋模型"
            autoFocus={nested}
            disabled={!p}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <div className="picker-filter">
          <div className="seg" role="group" aria-label="篩選模型">
            <button aria-pressed={!freeOnly} onClick={() => setFree(false)}>
              全部
            </button>
            <button aria-pressed={freeOnly} onClick={() => setFree(true)}>
              免費
            </button>
          </div>
          <span className="model-count" role="status">
            {p ? (query ? "符合 " : "") + shownCount + " 個 · 免費 " + freeCount : ""}
          </span>
          {p?.cli && (
            <button
              className="icon-btn refresh"
              aria-label="重新整理模型清單"
              title="重新整理"
              disabled={catalog.loading}
              onClick={() => reload((x) => x + 1)}
            >
              <RefreshCw className={catalog.loading ? "spin" : ""} />
            </button>
          )}
        </div>
        <div
          className="models"
          key={JSON.stringify([p?.id, query, freeOnly])}
          aria-label="模型清單"
          role="group"
        >
          {cliNote && (
            <div className="picker-note" role="status">
              {cliNote}
            </div>
          )}
          {none && !term && !freeOnly && (
            <button
              className="model-row default"
              aria-pressed={!provider}
              onClick={() => {
                onSelect("", "");
                close();
              }}
            >
              <span className="model-main">
                <span className="model-name">{none.label}</span>
                {none.hint && <small>{none.hint}</small>}
              </span>
              <span className="model-mark" aria-hidden="true">
                {!provider && <Check />}
              </span>
            </button>
          )}
          {manual && (
            <button className="model-row" onClick={() => selectModel(term)}>
              <span className="model-main">
                <span className="model-name">手動指定 · {term}</span>
              </span>
            </button>
          )}
          {allHidden && (
            <div className="picker-empty">
              <EyeOff />
              <p>此 CLI 的 {hiddenCount} 個模型都已隱藏</p>
              {!nested && (
                <button onClick={() => dialog("admin")}>前往模型管理</button>
              )}
            </div>
          )}
          {empty && (
            <div className="picker-empty">
              <empty.icon />
              <p>{empty.text}</p>
              {(!nested || empty.local) && (
                <button onClick={empty.go}>{empty.act}</button>
              )}
            </div>
          )}
          {visible.map((m) => {
            const selected = p.id === provider?.id && m === model;
            const isDefault = m === defName;
            return (
              <button
                key={m}
                className={"model-row" + (isDefault ? " default" : "")}
                aria-pressed={selected}
                onClick={() => selectModel(m)}
              >
                <span className="model-main">
                  <span className="model-name">
                    {isDefault ? "使用 CLI 預設模型" : m}
                  </span>
                  {isDefault && <small>由 CLI 自行決定模型</small>}
                  {!isDefault && isFree(m) && (
                    <span className="tag-free">免費</span>
                  )}
                </span>
                {!p.cli && <Badges {...{ p, m, cfg }} />}
                <span className="model-mark" aria-hidden="true">
                  {selected && <Check />}
                </span>
              </button>
            );
          })}
        </div>
        {!nested && (
        <div className="picker-actions">
          <button className="ghost" onClick={() => dialog("admin")}>
            <SlidersHorizontal />
            模型管理
          </button>
          {(!p || !p.cli) && (
            <button className="ghost" onClick={() => dialog("api")}>
              <KeyRound />
              API 設定
            </button>
          )}
          {(!p || p.cli) && (
            <button className="ghost" onClick={() => dialog("cli")}>
              <Plug />
              CLI 路徑
            </button>
          )}
        </div>
        )}
      </div>
    </Modal>
  );
}
