import { presets, names, levels } from "./effort.cjs";
import React, { useState } from "react";
import {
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
} from "lucide-react";
import { photo } from "./attachments.js";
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
export function EditRole({ providers, role, save, close, notify }) {
  const [r, set] = useState(
    role || {
      id: crypto.randomUUID(),
      name: "",
      bio: "",
      scene: "",
      hello: "",
    },
  );
  return (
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
          <label>
            固定模型
            <select
              value={JSON.stringify([
                r.preferredProvider || "",
                r.preferredModel || "",
              ])}
              onChange={(e) => {
                const [preferredProvider, preferredModel] = JSON.parse(
                  e.target.value,
                );
                set({ ...r, preferredProvider, preferredModel });
              }}
            >
              <option value={JSON.stringify(["", ""])}>沿用一般對話</option>
              {providers
                .filter((p) => p.keys.length)
                .map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {p.models.map((m) => (
                      <option key={m} value={JSON.stringify([p.id, m])}>
                        {p.name} · {m}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </label>
          <label>
            固定思考檔位
            <select
              value={r.preferredEffort || ""}
              onChange={(e) =>
                set({ ...r, preferredEffort: e.target.value || undefined })
              }
            >
              <option value="">沿用模型設定</option>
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
  );
}

const modelId = (p, m) => JSON.stringify([p.id, p.url, m]);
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
      levels(p.url, m).length > 1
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
function ModelAdmin({ cfg, config, creds, catalog, loading }) {
  const [id, choose] = useState(cfg.provider),
    [query, search] = useState(""),
    [editing, edit] = useState(null);
  const p = creds.providers.find((x) => x.id === id) || creds.providers[0];
  if (!p) return <p>請先新增 API 服務。</p>;
  return (
    <div className="admin">
      <div className="admin-tools">
        <select
          aria-label="服務商"
          value={p.id}
          onChange={(e) => {
            choose(e.target.value);
            search("");
            edit(null);
          }}
        >
          {creds.providers.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <button
          disabled={loading || !p.keys.length}
          onClick={() => catalog(p.id)}
        >
          <RefreshCw />
          更新清單
        </button>
      </div>
      <Field placeholder="搜尋模型 ID" value={query} set={search} />
      <small>
        燈泡為可調思考，眼睛為視覺，扳手為工具呼叫。灰色表示未開放或不支援，問號表示尚未確認。
      </small>
      {p.models
        .filter((m) => m.toLowerCase().includes(query.toLowerCase()))
        .map((m) => {
          const { key, rule, vision, tools } = capabilities(p, m, cfg);
          const patch = (v) =>
            config({
              modelRules: { ...cfg.modelRules, [key]: { ...rule, ...v } },
            });
          return (
            <div className="model-entry" key={key}>
              <div>
                <strong>{m}</strong>
                <Badges {...{ p, m, cfg }} />
              </div>
              <Probe {...{ p, m, rule, patch }} />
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
                  {[
                    ["vision", "視覺", vision],
                    ["tools", "工具", tools],
                  ].map(([k, label, val]) => (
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
                    disabled={!p.keys.length}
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
