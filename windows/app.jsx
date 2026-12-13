import { contextWindow } from "./window.cjs";
import { Effort } from "./effort.jsx";
import { key as effortKey, names, plan } from "./effort.cjs";
import React, {
  useState as state,
  useEffect as effect,
  useRef as ref,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Gauge,
  Plug,
  PanelLeft,
  ChevronLeft,
  ChevronRight,
  Minus,
  Square,
  X,
  Search,
  SquarePen,
  Drama,
  Settings2,
  SlidersHorizontal,
  Globe,
  KeyRound,
  Pin,
  PinOff,
  MoreHorizontal,
  Trash2,
  Plus,
  Paperclip,
  Mic,
  ArrowUp,
  ArrowDown,
  HatGlasses,
  PanelRight,
  Brain,
  ChevronDown,
  Copy,
  RotateCcw,
  Check,
  Files,
  MessageCircle,
  FileText,
  Zap,
  Pencil,
  Settings,
  UserRound,
  BookOpen,
  Sparkles,
  Image as Photo,
  Menu,
  StopCircle,
  Archive,
  Sun,
  Moon,
  MessagesSquare,
  ScanText,
  ListFilter,
  CornerDownLeft,
  ArrowUpRight,
  CloudOff,
  History,
} from "lucide-react";
import Answer from "./answer.jsx";
import {
  Badges,
  capabilities,
  Icon,
  Modal,
  Field,
  Settings as Prefs,
  EditRole,
} from "./panels.jsx";
import { extract } from "./attachments.js";
const api = window.desktop.invoke;
const uid = () => crypto.randomUUID();
const defaults = {
  theme: "深色",
  skin: "native",
  usage: "平衡",
  threshold: 85,
  font: 17,
  search: "auto",
  memory: true,
  auto: true,
  autoSearch: true,
  chatHistory: true,
  roleHistory: true,
};
const fresh = (role, temp = false) => ({
  id: uid(),
  roleId: role?.id,
  temp,
  title: "新對話",
  messages: role?.hello ? [{ role: "assistant", content: role.hello }] : [],
  updated: Date.now(),
});
const ideas = [
  [
    "整理重點",
    "將一段文字整理成摘要與待辦清單",
    "請幫我整理以下內容，列出重點與待辦事項：\n",
    FileText,
  ],
  [
    "協助撰寫",
    "把草稿改寫成一封清晰的信件",
    "請把以下草稿改成一封自然、有禮貌的信：\n",
    Pencil,
  ],
  [
    "比較選項",
    "用表格分析優缺點，找出合適的選擇",
    "請用表格比較以下選項的優缺點，並說明適合的情境：\n",
    SlidersHorizontal,
  ],
];
function App({ data }) {
  const [creds, update] = state(data),
    [cfg, setCfg] = state({ ...defaults, ...data.workspace.settings }),
    [chats, setChats] = state(data.workspace.chats || []),
    [roles, setRoles] = state(data.workspace.roles || []);
  const [roleMode, setMode] = state(false),
    [ids, setIds] = state({}),
    [temp, setTemp] = state(null),
    [modal, show] = state(""),
    [menu, pop] = state(""),
    [query, filter] = state(""),
    [note, alert] = state(""),
    [target, pick] = state(null),
    [input, edit] = state(""),
    [drafts, setDrafts] = state({}),
    [running, busy] = state(false),
    [status, report] = state(""),
    [stream, write] = state(""),
    [drag, hover] = state(false),
    [side, expand] = state(innerWidth >= 960),
    [right, details] = state(false),
    [width, resize] = state(innerWidth),
    [tip, next] = state(0),
    [pending, parse] = state(false),
    [system, dark] = state(matchMedia("(prefers-color-scheme: dark)").matches),
    [scrolled, scrollBtn] = state(false),
    [back, trail] = state([]),
    [forward, ahead] = state([]),
    [pinned, pins] = state(false);
  const box = ref(),
    file = ref(),
    timer = ref(),
    feed = ref(),
    follow = ref(true),
    previous = ref(null);
  const mode = roleMode ? "role" : "chat",
    current = temp || chats.find((c) => c.id === ids[mode]),
    role = roles.find((r) => r.id === current?.roleId);
  const key = current?.id || mode,
    draft = drafts[key] || {},
    text = draft.text || "",
    files = draft.files || [];
  const fixed =
    role?.preferredProvider &&
    creds.providers.find((p) => p.id === role.preferredProvider);
  const provider =
    fixed ||
    creds.providers.find((p) => p.id === cfg.provider) ||
    creds.providers.find((p) => p.keys.length) ||
    creds.providers[0];
  const model =
    (fixed && role.preferredModel) ||
    (provider?.id === cfg.provider && cfg.model) ||
    provider?.model ||
    "";
  // 角色覆寫只套用到這次請求，切回一般聊天不會沿用。
  const modelKey = effortKey(provider?.id, model);
  const inheritedCfg = role
    ? {
        ...cfg,
        ...Object.fromEntries(
          ["temperature", "top_p"]
            .filter((k) => Object.hasOwn(role, k))
            .map((k) => [k, role[k]]),
        ),
        efforts: {
          ...cfg.efforts,
          [modelKey]: role.preferredEffort ?? cfg.efforts?.[modelKey],
        },
      }
    : cfg;
  const activeCfg =
    inheritedCfg.efforts?.[modelKey] === "none"
      ? {
          ...inheritedCfg,
          efforts: { ...inheritedCfg.efforts, [modelKey]: "auto" },
        }
      : inheritedCfg;
  const updateRole = (fields) =>
    setRoles((list) =>
      list.map((r) => (r.id === role.id ? { ...r, ...fields } : r)),
    );
  const isDark = cfg.theme === "深色" || (cfg.theme === "跟隨系統" && system);
  const library = roleMode && !current;
  const items = chats
    .filter((c) => !!c.roleId === roleMode && (!pinned || c.pin))
    .sort((a, b) => Number(!!b.pin) - Number(!!a.pin) || b.updated - a.updated);
  const config = (v) => setCfg((c) => ({ ...c, ...v }));
  const change = (v) =>
    setDrafts((d) => ({ ...d, [key]: { ...d[key], ...v } }));
  const notify = (s) => {
    alert(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => alert(""), 3600);
  };
  const close = () => {
    show("");
    pop("");
    filter("");
  };
  function save(c) {
    if (c.temp) setTemp(c);
    else setChats((list) => [c, ...list.filter((x) => x.id !== c.id)]);
  }
  function resetTemp() {
    if (temp) {
      setDrafts((d) => {
        const v = { ...d };
        delete v[temp.id];
        return v;
      });
      setTemp(null);
    }
  }
  function goto(nextMode, id, record = true) {
    if (running || pending) {
      notify("請先停止生成或等待附件解析完成");
      return;
    }
    if (record && !temp && (roleMode !== nextMode || id !== current?.id)) {
      trail((x) => [...x.slice(-40), [roleMode, current?.id]]);
      ahead([]);
    }
    resetTemp();
    setMode(nextMode);
    setIds((old) => ({ ...old, [nextMode ? "role" : "chat"]: id }));
    follow.current = true;
    details(false);
    pins(false);
    close();
    if (width < 960) expand(false);
  }
  function travel(dir) {
    const stack = dir ? forward : back;
    if (!stack.length || running || pending || temp) return;
    const add = dir ? trail : ahead,
      sub = dir ? ahead : trail;
    add((x) => [...x, [roleMode, current?.id]]);
    sub((x) => x.slice(0, -1));
    goto(...stack.at(-1), false);
  }
  function open(c) {
    goto(!!c.roleId, c.id);
  }
  function enter(r) {
    if (running || pending) return;
    const c = fresh(r);
    save(c);
    open(c);
  }
  function temporary() {
    if (running || pending) return;
    if (temp) {
      resetTemp();
      return;
    }
    goto(false, undefined);
    setTemp(fresh(null, true));
  }
  function dialog(id, obj) {
    pick(obj);
    edit(obj?.title || "");
    filter("");
    show(id);
    pop("");
  }
  function act(fn) {
    pop("");
    fn();
  }
  effect(() => {
    api("save", { settings: cfg, roles, chats }).catch((e) =>
      notify("儲存失敗：" + e.message),
    );
  }, [cfg, roles, chats]);
  effect(
    () =>
      window.desktop.listen((v) => {
        if (v.status) report(v.status);
        if (v.part) write((old) => old + v.part);
      }),
    [],
  );
  effect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)"),
      theme = () => dark(media.matches);
    let last = innerWidth;
    function size() {
      const w = innerWidth;
      resize(w);
      if (w < 960 && last >= 960) expand(false);
      else if (w >= 960 && last < 960) expand(true);
      last = w;
      if (w < 1120) details(false);
    }
    addEventListener("resize", size);
    media.addEventListener("change", theme);
    return () => {
      removeEventListener("resize", size);
      media.removeEventListener("change", theme);
    };
  }, []);
  effect(() => {
    const t = box.current;
    if (t) {
      t.style.height = "auto";
      t.style.height = Math.min(175, Math.max(48, t.scrollHeight)) + "px";
    }
  }, [text, key, width]);
  effect(() => {
    if (!modal && !library) box.current?.focus();
  }, [key, modal]);
  effect(() => {
    if (feed.current && follow.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [key, current?.messages, stream, status]);
  effect(() => {
    const failed = () => notify("無法開啟網頁，請檢查瀏覽器設定");
    window.addEventListener("web-open-error", failed);
    const keydown = (e) => {
      if (e.key === "Escape") {
        close();
        if (width < 960) expand(false);
        return;
      }
      if (e.ctrlKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "u" && !modal && !library) {
          e.preventDefault();
          pop("");
          file.current.click();
          return;
        }
        if (k === "k") {
          e.preventDefault();
          dialog("find");
        }
        if (k === "n" && !modal) {
          e.preventDefault();
          goto(false);
        }
        if (k === ",") {
          e.preventDefault();
          dialog("look");
        }
        if (k === "b" && !modal) {
          e.preventDefault();
          expand(!side);
        }
        if (["=", "+", "-", "0"].includes(k)) {
          e.preventDefault();
          api("window", k === "0" ? "reset" : k === "-" ? "smaller" : "larger");
        }
      }
    };
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("web-open-error", failed);
    };
  });
  async function attach(list) {
    if (!list.length || pending || running || library) return;
    parse(true);
    try {
      if (files.length + list.length > 5) throw Error("每次最多 5 個附件");
      const result = [...files];
      for (const f of list)
        result.push(
          await extract(
            f,
            cfg.vision &&
              (!provider ||
                capabilities(provider, model, cfg).vision !== false),
          ),
        );
      change({ files: result });
    } catch (e) {
      notify(e.message);
    } finally {
      parse(false);
    }
  }
  async function send(retry = false, onlySummary = false) {
    if (running || pending || library) return;
    if (!provider?.keys.length) {
      dialog("api");
      notify("先設定服務金鑰，草稿會保留。");
      return;
    }
    if (!retry && !onlySummary && !text.trim() && !files.length) return;
    let c = current || fresh(),
      ms = [...c.messages];
    let q = text.trim(),
      pictures = [],
      modeOverride;
    if (retry) {
      if (ms.at(-1)?.role === "assistant") ms.pop();
      if (ms.at(-1)?.role !== "user") return;
      if (ms.at(-1).vision) {
        notify("請重新加入原圖再傳送。");
        return;
      }
      q = ms.at(-1).question;
      modeOverride = ms.at(-1).web;
    } else if (!onlySummary) {
      pictures = files.map((f) => f.image).filter(Boolean);
      if (
        pictures.length &&
        capabilities(provider, model, cfg).vision === false
      ) {
        notify("此模型不支援圖片，請切換模型或重新加入圖片以辨識文字");
        return;
      }
      q = q || (pictures.length ? "請分析圖片" : "請整理附件內容");
      const web =
        draft.web ||
        (cfg.autoSearch && /(上網查|網路搜尋|連網查|上網搜|搜尋網路)/.test(q));
      modeOverride = web ? cfg.search : null;
      ms.push({
        role: "user",
        question: q,
        web: modeOverride,
        vision: !!pictures.length,
        files: files.map((x) => x.name),
        content:
          q + files.map((f) => "\n\n附件 " + f.name + "\n" + f.text).join(""),
      });
      if (!ms.slice(0, -1).some((m) => m.role === "user"))
        c = { ...c, title: q.slice(0, 44) };
      change({ text: "", files: [], web: false });
    }
    c = { ...c, messages: ms, updated: Date.now() };
    if (!onlySummary) {
      if (!current?.messages.length)
        flight.current = anchor.current
          ?.closest(".compose-wrap")
          ?.getBoundingClientRect();
      save(c);
      setIds((o) => ({ ...o, [mode]: c.id }));
      follow.current = true;
    }
    busy(true);
    write("");
    report("準備中…");
    const summary =
      !c.temp &&
      cfg.memory &&
      (onlySummary || contextWindow(c, cfg, role).ready);
    try {
      const res = await api("ask", {
        id: provider.id,
        model,
        chat: c,
        role,
        opts: activeCfg,
        pictures,
        query: modeOverride ? q : null,
        mode: modeOverride,
        summary,
        onlySummary,
      });
      if (onlySummary) {
        if (res.memo) save({ ...c, ...res.memo });
        notify(res.memo ? "已更新這段對話的摘要" : "沒有需要整理的新訊息");
      } else
        save({
          ...c,
          ...res.memo,
          messages: [
            ...ms,
            {
              role: "assistant",
              model,
              content: res.text,
              stats: res.stats,
              sources: res.sources,
            },
          ],
        });
    } catch (e) {
      notify(e.message);
      if (!onlySummary)
        save({
          ...c,
          messages: [
            ...ms,
            { role: "assistant", error: true, content: e.message },
          ],
        });
    } finally {
      write("");
      report("");
      busy(false);
    }
  }
  const nav = (name, icon, fn, hint) => (
    <button key={name} onClick={() => act(fn)}>
      {React.createElement(icon)}
      {name}
      {hint && <kbd>{hint}</kbd>}
    </button>
  );
  const recent = (c) => (
    <div
      className={"recent " + (current?.id === c.id ? "selected" : "")}
      key={c.id}
    >
      <button title={c.title} onClick={() => open(c)}>
        {c.pin && <Pin />}
        <span>{c.title}</span>
      </button>
      <Icon
        icon={MoreHorizontal}
        label={"管理 " + c.title}
        onClick={() => dialog("manage", c)}
      />
    </div>
  );
  const [toolSpace, setToolSpace] = state({});
  const anchor = ref(),
    flight = ref();
  const selected = activeCfg.efforts?.[modelKey];
  const effort = plan(provider?.url, model, selected, 0).value;
  // 首次傳送時從原位置平滑停靠，切換對話不攜帶前一段的內容。
  React.useLayoutEffect(() => {
    if (!flight.current) return;
    const el = anchor.current?.closest(".compose-wrap"),
      from = flight.current;
    flight.current = null;
    if (
      !el ||
      cfg.reduce ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const dy = from.top - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 10)
      el.animate(
        [
          { transform: "translateY(" + dy + "px)" },
          { transform: "translateY(0)" },
        ],
        { duration: 270, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
  }, [key, current?.messages.length]);
  const [usage, setUsage] = state(null);
  effect(() => {
    if (menu !== "usage") {
      setUsage(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      const input =
        text.trim() +
        files.map((f) => "\n\n附件 " + f.name + "\n" + f.text).join("");
      api("estimate", {
        chat: current || { messages: [] },
        role,
        opts: cfg,
        model,
        input,
      })
        .then((v) => {
          if (active) setUsage(v);
        })
        .catch(() => {
          if (active) pop("");
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [menu, current, role, cfg, model, text, files.length]);
  const meter =
    menu === "usage"
      ? contextWindow(
          current || { messages: [] },
          cfg,
          role,
          text.trim() +
            files.map((f) => "\n\n附件 " + f.name + "\n" + f.text).join(""),
        )
      : null;
  const modelButton = (
    <button
      className="model"
      ref={anchor}
      aria-label={"思考模式與模型，" + model + "，" + names[effort]}
      aria-expanded={modal === "effort"}
      title={model || "選擇模型"}
      onClick={() => dialog(provider?.keys.length ? "effort" : "models")}
    >
      <Zap fill="currentColor" />
      <span>
        {provider?.keys.length ? model.split("/").at(-1) : "選擇模型"}
      </span>
      {provider?.keys.length > 0 &&
        capabilities(provider, model, cfg).thinking && (
          <b className="effort-value">{names[effort]}</b>
        )}
      <ChevronDown />
    </button>
  );
  const sendable = !!text.trim() || !!files.length;
  const [headline, description, prompt, Idea] = ideas[tip];
  const composer = (
    <div
      className={
        "compose-wrap " +
        (!current || !current.messages.length ? "landing" : "")
      }
    >
      {scrolled && current?.messages.length > 0 && menu !== "usage" && (
        <Icon
          className="icon down"
          icon={ArrowDown}
          label="回到最新訊息"
          onClick={() => (feed.current.scrollTop = feed.current.scrollHeight)}
        />
      )}
      <div
        className="composer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) box.current?.focus();
        }}
      >
        {(files.length > 0 || pending || draft.web) && (
          <div className="chips">
            {draft.web && (
              <button onClick={() => change({ web: false })}>
                <Globe />
                連網回答
                <X />
              </button>
            )}
            {files.map((f, i) => (
              <button
                key={i}
                title={f.text.slice(0, 300)}
                onClick={() => change({ files: files.filter((x) => x !== f) })}
              >
                <Paperclip />
                <span>{f.name}</span>
                <X />
              </button>
            ))}
            {pending && <small>正在解析附件…</small>}
          </div>
        )}
        <textarea
          ref={box}
          placeholder={
            temp
              ? "傳送暫存訊息…"
              : role
                ? "對 " + role.name + " 說話…"
                : "詢問 Nynex"
          }
          rows="1"
          value={text}
          onChange={(e) => change({ text: e.target.value })}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              attach([...e.clipboardData.files]);
            }
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="bar">
          <Icon
            icon={Plus}
            label="工具與附件"
            active={menu === "tools"}
            aria-expanded={menu === "tools"}
            onClick={(e) => {
              const r = e.currentTarget
                .closest(".composer")
                .getBoundingClientRect();
              const up = r.top - 52,
                down = innerHeight - r.bottom - 14;
              setToolSpace(
                up >= 255 || up >= down
                  ? { bottom: "calc(100% + 6px)", maxHeight: up }
                  : {
                      top: "calc(100% + 6px)",
                      bottom: "auto",
                      maxHeight: down,
                    },
              );
              pop(menu === "tools" ? "" : "tools");
            }}
          />
          {menu === "tools" && (
            <div className="popup tools" style={toolSpace}>
              <small>新增</small>
              {nav(
                "檔案與圖片",
                Paperclip,
                () => file.current.click(),
                "Ctrl+U",
              )}
              <button onClick={() => act(() => change({ web: !draft.web }))}>
                <Globe />
                {draft.web ? "取消連網" : "連網回答"}
                <span>搜尋資料並引用來源</span>
                {draft.web && <Check />}
              </button>
              <button onClick={() => dialog("mcp")}>
                <Plug />
                MCP 工具<span>連線並執行遠端工具</span>
              </button>
              <small>{role ? "角色與對話" : "對話工具"}</small>
              {role && (
                <button onClick={() => dialog("editRole", role)}>
                  <Drama />
                  角色設定<span>固定模型、檔位與回覆風格</span>
                </button>
              )}
              <button onClick={() => dialog("gen")}>
                <SlidersHorizontal />
                生成設定<span>調整溫度與 Top P</span>
              </button>
              <button onClick={() => dialog("memory")}>
                <Brain />
                歷史與記憶<span>管理對話上下文</span>
              </button>
              <button onClick={() => dialog("api")}>
                <KeyRound />
                模型與 API<span>管理服務與金鑰</span>
              </button>
            </div>
          )}
          {current?.messages.length > 0 && (
            <Icon
              icon={Globe}
              label="網路搜尋"
              active={draft.web}
              onClick={() => change({ web: !draft.web })}
            />
          )}
          <div className="stretch" />
          {!roleMode && (
            <>
              {" "}
              <Icon
                icon={Gauge}
                label="預估 Token 用量"
                active={menu === "usage"}
                onClick={() => pop(menu === "usage" ? "" : "usage")}
              />
              {menu === "usage" && (
                <div className="popup token-meter">
                  <strong>
                    上下文視窗 ·{" "}
                    {Math.min(
                      100,
                      Math.floor((100 * meter.used) / meter.limit),
                    )}
                    %
                  </strong>
                  <progress
                    max={meter.limit}
                    value={meter.used}
                    aria-label="上下文用量"
                  />
                  <small>
                    預估 {meter.used.toLocaleString()} /{" "}
                    {meter.limit.toLocaleString()} 個字元（本機預算）
                    <br />
                    {meter.auto
                      ? "達 " +
                        meter.threshold +
                        "% 時，送出前自動摘要較早對話，另計用量。"
                      : "自動壓縮已停用"}
                  </small>
                  {current?.messages.length > 0 && !temp && (
                    <button
                      type="button"
                      className="soft"
                      disabled={running || !cfg.memory}
                      title="整理較早的對話，會額外消耗 API 額度"
                      onClick={() => {
                        pop("");
                        send(false, true);
                      }}
                    >
                      手動壓縮
                    </button>
                  )}
                  <strong>預估 Token 用量</strong>
                  {usage &&
                    ["當前輸入", "上下文", "總計"].map((v, i) => (
                      <div key={v}>
                        {v}
                        <b>
                          {(usage[i] ?? usage[0] + usage[1]).toLocaleString()}
                        </b>
                      </div>
                    ))}
                  <small>含系統提示與記憶，不含圖片、待搜尋內容與回覆。</small>
                </div>
              )}
            </>
          )}
          {modelButton}
          <Icon
            icon={Mic}
            label="Windows 語音輸入（Win + H）"
            onClick={() => {
              box.current.focus();
              notify("請按 Win + H 啟動 Windows 語音輸入。");
            }}
          />
          <Icon
            icon={running ? Square : sendable ? ArrowUp : AudioMark}
            label={running ? "停止生成" : sendable ? "傳送" : "語音輸入說明"}
            className="icon send"
            disabled={pending}
            onClick={() => {
              if (running) api("stop");
              else if (sendable) send();
              else {
                box.current.focus();
                notify("在輸入框按 Win + H，即可使用 Windows 語音輸入。");
              }
            }}
          />
        </div>
      </div>
      {!current?.messages.length && (
        <div className="under">
          {nav("加入檔案", Paperclip, () => file.current.click())}
          {nav(draft.web ? "取消搜尋" : "網路搜尋", Globe, () =>
            change({ web: !draft.web }),
          )}
          {nav("生成設定", SlidersHorizontal, () => dialog("gen"))}
        </div>
      )}
    </div>
  );
  const newPage = !current?.messages.length;
  return (
    <div
      className={
        "app " +
        cfg.skin +
        (isDark ? " dark" : " light") +
        (cfg.reduce ? " reduced" : "") +
        (side ? " expanded" : "")
      }
      style={{ "--font": cfg.font + "px" }}
      onClick={(e) => {
        if (
          !e.target.closest(
            '.popup,.menu-trigger,.bar > .icon:first-child,.bar > [aria-label="預估 Token 用量"]',
          )
        )
          pop("");
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!modal && !library) hover(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) hover(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        hover(false);
        if (!modal) attach([...e.dataTransfer.files]);
      }}
    >
      <input
        hidden
        multiple
        type="file"
        ref={file}
        onChange={(e) => {
          attach([...e.target.files]);
          e.target.value = "";
        }}
      />
      <header className="titlebar">
        <Icon
          icon={PanelLeft}
          label="切換側邊欄"
          onClick={() => expand(!side)}
        />
        <Icon
          icon={ChevronLeft}
          label="返回"
          disabled={!back.length || !!temp}
          onClick={() => travel(false)}
        />
        <Icon
          icon={ChevronRight}
          label="前進"
          disabled={!forward.length || !!temp}
          onClick={() => travel(true)}
        />
        {Object.entries({
          檔案: [
            nav("新對話", SquarePen, () => goto(false), "Ctrl+N"),
            nav("角色庫", Drama, () => goto(true)),
            nav("設定", Settings, () => dialog("look"), "Ctrl+,"),
          ],
          編輯: [
            nav("搜尋對話", Search, () => dialog("find"), "Ctrl+K"),
            nav("模型與 API", KeyRound, () => dialog("api")),
            nav("歷史與記憶", Brain, () => dialog("memory")),
          ],
          檢視: [
            nav("切換側邊欄", PanelLeft, () => expand(!side), "Ctrl+B"),
            ...["放大", "縮小", "實際大小"].map((t, i) =>
              nav(
                t,
                [Plus, Minus, Square][i],
                () => api("window", ["larger", "smaller", "reset"][i]),
                ["Ctrl++", "Ctrl+-", "Ctrl+0"][i],
              ),
            ),
          ],
          說明: [nav("關於 Nynex", BookOpen, () => dialog("about"))],
        }).map(([t, list]) => (
          <div className="menu-trigger" key={t}>
            <button onClick={() => pop(menu === t ? "" : t)}>{t}</button>
            {menu === t && <div className="popup">{list}</div>}
          </div>
        ))}
        <div className="stretch" />
        {[Minus, Square, X].map((I, i) => (
          <Icon
            key={i}
            icon={I}
            className="icon sys"
            label={["最小化", "最大化", "關閉視窗"][i]}
            onClick={() => api("window", ["min", "max", "close"][i])}
          />
        ))}
      </header>
      <div className="layout">
        {side && width < 960 && (
          <div className="shield" onClick={() => expand(false)} />
        )}
        <aside className="side" inert={!side}>
          <div className="inner">
            <header>
              <button className="brand" onClick={() => goto(false)}>
                Nynex
              </button>
              <div className="stretch" />
              <Icon
                icon={ListFilter}
                label="只看釘選"
                active={pinned}
                onClick={() => pins(!pinned)}
              />
              <Icon
                icon={Search}
                label="搜尋對話"
                onClick={() => dialog("find")}
              />
            </header>
            <nav>
              {nav("新對話", SquarePen, () => goto(false))}
              {nav("角色庫", Drama, () => goto(true))}
              {nav("暫存對話", HatGlasses, temporary)}
              {nav("模型與 API", KeyRound, () => dialog("api"))}
            </nav>
            <div className="recents">
              {items.some((c) => c.pin) && (
                <>
                  <h4>已釘選</h4>
                  {items.filter((c) => c.pin).map(recent)}
                </>
              )}
              {!pinned && <h4>{roleMode ? "角色對話" : "最近對話"}</h4>}
              {items.filter((c) => !c.pin).map(recent)}
              {!items.length && (
                <small>{pinned ? "尚未釘選對話" : "還沒有對話紀錄"}</small>
              )}
            </div>
            <footer>
              <button onClick={() => dialog("look")}>
                <img src="assets/logo.png" />
                我的工作區
                <Settings />
              </button>
            </footer>
          </div>
        </aside>
        <main>
          <header className="top">
            <div className="tabs" data-mode={mode}>
              <button
                className={!roleMode ? "on" : ""}
                onClick={() => goto(false, ids.chat)}
              >
                對話
              </button>
              <button
                className={roleMode ? "on" : ""}
                onClick={() => goto(true, roleMode ? undefined : ids.role)}
              >
                角色
              </button>
            </div>
            <div className="right">
              {!roleMode && (
                <Icon
                  icon={HatGlasses}
                  label={temp ? "結束暫存" : "開啟暫存"}
                  active={!!temp}
                  onClick={temporary}
                />
              )}
              <Icon
                icon={PanelRight}
                label="對話資訊"
                active={right}
                onClick={() => details(!right)}
              />
            </div>
          </header>
          <div className="workspace">
            <div className="center">
              {library ? (
                <div className="library page">
                  <header>
                    <h1>角色庫</h1>
                    <button
                      className="primary"
                      onClick={() => dialog("editRole")}
                    >
                      <Plus />
                      新增角色
                    </button>
                  </header>
                  {!roles.length ? (
                    <div className="empty">
                      <Drama />
                      <h2>建立你的第一個角色</h2>
                      <p>設定性格與故事背景，每段對話都有獨立記憶。</p>
                      <button
                        className="soft"
                        onClick={() => dialog("editRole")}
                      >
                        建立角色
                      </button>
                    </div>
                  ) : (
                    <div className="cards">
                      {roles.map((r) => (
                        <article key={r.id}>
                          <div
                            className="banner"
                            style={
                              r.banner
                                ? { backgroundImage: "url(" + r.banner + ")" }
                                : {}
                            }
                          >
                            {!r.banner && <Drama />}
                          </div>
                          <section>
                            <h2>{r.name}</h2>
                            <p>{r.bio || r.scene}</p>
                            <div className="actions">
                              <button className="soft" onClick={() => enter(r)}>
                                開始新對話
                              </button>
                              <Icon
                                icon={Pencil}
                                label="編輯角色"
                                onClick={() => dialog("editRole", r)}
                              />
                              <Icon
                                icon={Trash2}
                                label="移除角色"
                                onClick={() => dialog("removeRole", r)}
                              />
                            </div>
                          </section>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              ) : newPage ? (
                <section className="home page" key={key}>
                  <div className="welcome">
                    <h1>
                      {temp
                        ? "暫存對話"
                        : role
                          ? role.name
                          : "今天想聊些什麼？"}
                    </h1>
                    {temp && (
                      <p>
                        這段對話不會寫入歷史與記憶。模型供應商仍會收到訊息。
                      </p>
                    )}
                    {composer}
                    {!temp && !role && (
                      <div className="suggest" key={tip}>
                        <button
                          onClick={() => {
                            change({ text: prompt });
                            box.current.focus();
                          }}
                        >
                          <i />
                          <Idea />
                          <span>
                            <b>{headline}</b>
                            <small>{description}</small>
                          </span>
                        </button>
                        <Icon
                          icon={ChevronRight}
                          label="下一個建議"
                          onClick={() => next((tip + 1) % ideas.length)}
                        />
                      </div>
                    )}
                  </div>
                </section>
              ) : (
                <>
                  <div
                    className="thread"
                    ref={feed}
                    key={key}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      follow.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 65;
                      scrollBtn(!follow.current);
                    }}
                  >
                    <div className="conversation page">
                      {role && (
                        <button
                          className="role-title"
                          onClick={() => goto(true)}
                        >
                          <Drama />
                          {role.name}
                          <ChevronDown />
                        </button>
                      )}
                      {temp && <small>暫存對話 · 不寫入歷史與記憶</small>}
                      {current.messages.map((m, i) =>
                        m.role === "user" ? (
                          <div className="question" key={i}>
                            {m.files?.map((f, j) => (
                              <small key={j}>
                                <Paperclip />
                                {f}
                              </small>
                            ))}
                            {m.question || m.content}
                          </div>
                        ) : (
                          <article className="reply" key={i}>
                            <small>{role?.name || "Nynex"}</small>
                            {m.error ? (
                              <p className="danger">{m.content}</p>
                            ) : (
                              <Answer text={m.content} />
                            )}
                            {m.sources?.length > 0 && (
                              <details>
                                <summary>
                                  {m.sources[0].source} · {m.sources.length}{" "}
                                  個來源
                                </summary>
                                {m.sources.map((s, j) => (
                                  <button
                                    key={j}
                                    onClick={() =>
                                      api("open", s.url).catch(() =>
                                        notify("無法開啟網頁"),
                                      )
                                    }
                                  >
                                    {j + 1}. {s.title}
                                    <ArrowUpRight />
                                  </button>
                                ))}
                              </details>
                            )}
                            {!current.roleId && !roleMode && !m.error && (
                              <Stats message={m} />
                            )}
                            <div className="actions">
                              <Icon
                                icon={Copy}
                                label="複製回答"
                                onClick={() => {
                                  navigator.clipboard.writeText(m.content);
                                  notify("已複製");
                                }}
                              />
                              {i > 0 &&
                                i === current.messages.length - 1 &&
                                !running && (
                                  <Icon
                                    icon={RotateCcw}
                                    label="重新生成"
                                    onClick={() => send(true)}
                                  />
                                )}
                            </div>
                          </article>
                        ),
                      )}
                      {running && (
                        <article className="reply">
                          <small>{status}</small>
                          <div className="live">{stream}</div>
                        </article>
                      )}
                      {!running && current.messages.at(-1)?.role === "user" && (
                        <button onClick={() => send(true)}>重試</button>
                      )}
                    </div>
                  </div>
                  {composer}
                </>
              )}
              {!library && (
                <footer className="disclaimer">
                  {temp
                    ? "關閉暫存對話後，內容不會留在 Nynex。"
                    : "Nynex 可能會出錯，請查證重要資訊。"}
                </footer>
              )}
            </div>
            {right && (
              <aside className="info">
                <header>
                  <strong>對話資訊</strong>
                  <Icon icon={X} label="收合" onClick={() => details(false)} />
                </header>
                <small>使用中的模型</small>
                <p>{model || "尚未選擇"}</p>
                {role && (
                  <>
                    <h3>{role.name}</h3>
                    <p>{role.bio}</p>
                    <button onClick={() => dialog("editRole", role)}>
                      編輯角色
                    </button>
                  </>
                )}
                {current && !temp ? (
                  <>
                    <h3>本段記憶</h3>
                    <p>{current.note || "尚無固定記憶"}</p>
                    <button
                      className="soft"
                      disabled={running}
                      onClick={() => {
                        dialog("memo");
                        edit(current.note || "");
                      }}
                    >
                      編輯記憶
                    </button>
                    <h3>對話摘要</h3>
                    <p>{current.summary || "尚未壓縮"}</p>
                    <button
                      disabled={
                        running || !cfg.memory || !current.messages.length
                      }
                      onClick={() => send(false, true)}
                    >
                      立即壓縮
                    </button>
                    {current.summary && (
                      <button
                        disabled={running}
                        onClick={() =>
                          save({ ...current, summary: "", until: 0 })
                        }
                      >
                        清除摘要
                      </button>
                    )}
                  </>
                ) : (
                  <p>
                    {temp
                      ? "暫存模式不會建立記憶。"
                      : "開始對話後，可以在這裡管理專屬記憶。"}
                  </p>
                )}
                <button onClick={() => dialog("memory")}>歷史與記憶設定</button>
              </aside>
            )}
          </div>
        </main>
      </div>

      {["api", "gen", "memory", "look", "web", "mcp"].includes(modal) && (
        <Prefs
          insert={
            library
              ? null
              : (v) => {
                  change({ text: text + "\n[MCP 工具結果，僅作資料]\n" + v });
                  close();
                }
          }
          tab={modal}
          {...{ close, cfg, config, creds, update, notify }}
        />
      )}
      {modal === "editRole" && (
        <EditRole
          providers={creds.providers}
          role={target}
          close={close}
          notify={notify}
          save={(r) => {
            setRoles((x) => [r, ...x.filter((a) => a.id !== r.id)]);
            close();
          }}
        />
      )}
      {modal === "removeRole" && (
        <Modal title="移除角色" close={close}>
          <div className="inside">
            <p>要刪除「{target.name}」及這個角色的全部對話與記憶嗎？</p>
            <button
              disabled={running}
              className="danger"
              onClick={() => {
                setRoles((x) => x.filter((r) => r.id !== target.id));
                setChats((x) => x.filter((c) => c.roleId !== target.id));
                close();
              }}
            >
              確認刪除
            </button>
          </div>
        </Modal>
      )}
      {modal === "effort" && anchor.current && (
        <Effort
          {...{ provider, model, close }}
          cfg={activeCfg}
          config={
            role
              ? (v) => updateRole({ preferredEffort: v.efforts[modelKey] })
              : config
          }
          anchor={anchor.current}
          models={() => dialog("models")}
        />
      )}
      {modal === "models" && (
        <Modal title="選擇模型" close={close}>
          <div className="inside">
            <Field
              autoFocus
              placeholder="搜尋服務或模型 ID"
              value={query}
              set={filter}
            />
            <button className="soft" onClick={() => dialog("api")}>
              <KeyRound />
              管理模型與 API
            </button>
            {creds.providers
              .filter((p) => p.keys.length)
              .map((p) => (
                <div className="models" key={p.id}>
                  <h4>{p.name}</h4>
                  {p.models
                    .filter((m) => !capabilities(p, m, cfg).rule.hidden)
                    .filter((m) =>
                      (p.name + m).toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((m) => (
                      <button
                        key={m}
                        onClick={() => {
                          role
                            ? updateRole({
                                preferredProvider: p.id,
                                preferredModel: m,
                              })
                            : config({ provider: p.id, model: m });
                          close();
                        }}
                      >
                        <span className="model-name">
                          {m}
                          <Badges {...{ p, m, cfg }} />
                        </span>
                        {p.id === provider?.id && m === model && <Check />}
                      </button>
                    ))}
                </div>
              ))}
            {!creds.providers.some((p) => p.keys.length) && (
              <p className="muted">請先新增 API Key，便能在這裡切換模型。</p>
            )}
          </div>
        </Modal>
      )}
      {modal === "find" && (
        <Modal title="搜尋對話" close={close}>
          <div className="inside">
            <Field
              autoFocus
              value={query}
              set={filter}
              placeholder="在所有對話和角色中搜尋"
            />
            {chats
              .filter((c) =>
                (
                  c.title +
                  " " +
                  (roles.find((r) => r.id === c.roleId)?.name || "") +
                  " " +
                  c.messages.map((m) => m.content).join(" ")
                )
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .sort((a, b) => b.updated - a.updated)
              .map(recent)}
            {!chats.length && <small>沒有已儲存的對話</small>}
          </div>
        </Modal>
      )}
      {modal === "memo" && (
        <Modal title="編輯本段記憶" close={close}>
          <div className="inside">
            <Field
              multi
              rows={8}
              maxLength={1600}
              label="只帶入這段對話"
              value={input}
              set={edit}
            />
            <button
              className="primary"
              onClick={() => {
                save({ ...current, note: input.trim() });
                close();
              }}
            >
              儲存
            </button>
          </div>
        </Modal>
      )}
      {modal === "manage" && (
        <Modal title="管理對話" close={close}>
          <div className="inside">
            <Field label="對話名稱" value={input} set={edit} maxLength={100} />
            <div className="actions">
              <button
                disabled={!input.trim() || running}
                className="primary"
                onClick={() => {
                  save({ ...target, title: input.trim() });
                  close();
                }}
              >
                儲存名稱
              </button>
              <button
                disabled={running}
                onClick={() => {
                  save({ ...target, pin: !target.pin });
                  close();
                }}
              >
                {target.pin ? "取消釘選" : "釘選"}
              </button>
              <button
                disabled={running}
                className="danger"
                onClick={() => dialog("delete", target)}
              >
                刪除
              </button>
            </div>
          </div>
        </Modal>
      )}
      {modal === "delete" && (
        <Modal title="刪除對話？" close={close}>
          <div className="inside">
            <p>「{target.title}」與這段對話的記憶將一併刪除。</p>
            <button
              className="danger"
              onClick={() => {
                setChats((x) => x.filter((c) => c.id !== target.id));
                close();
              }}
            >
              確認刪除
            </button>
          </div>
        </Modal>
      )}
      {modal === "about" && (
        <Modal title="關於 Nynex" close={close}>
          <div className="inside">
            <h2>Nynex 3.4.3 · Windows</h2>
            <p>
              Ctrl + N　新對話
              <br />
              Ctrl + K　搜尋對話
              <br />
              Ctrl + B　收合側欄
              <br />
              Shift + Enter　換行
              <br />
              Win + H　Windows 語音輸入
            </p>
            <p>
              歷史、角色和摘要儲存在本機。金鑰由 Windows
              保護。模型服務會收到送出的內容。資料夾位於
              %APPDATA%\\Nynex-Windows。
            </p>
          </div>
        </Modal>
      )}
      {drag && <div className="drop">放開以加入附件</div>}
      {note && (
        <div className="toast" role="status">
          {note}
        </div>
      )}
    </div>
  );
}
function AudioMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4" />
    </svg>
  );
}
const root = createRoot(document.querySelector("#root"));
api("load")
  .then((data) => root.render(<App data={data} />))
  .catch(() =>
    root.render(
      <p>
        無法讀取工作區。原始檔案保留在 %APPDATA%\Nynex-Windows，請檢查讀寫權限。
      </p>,
    ),
  );

// 不將統計列拼入對話內容，避免污染後續上下文或複製結果。
function Stats({ message: m }) {
  const { provider, tokens, time, ms } = m.stats || {};
  const estimate = Math.ceil(
    Array.from(m.content).reduce(
      (n, c) => n + (c.codePointAt(0) < 128 ? 1 : 4),
      0,
    ) / 4,
  );
  const label = [provider, m.model?.split("/").at(-1)]
    .filter(Boolean)
    .join(" / ");
  const words =
    m.content.match(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\d]+/gu,
    )?.length || 0;
  return (
    <div className="message-stats" title="本次回覆的輸出用量，約表示本機估算">
      {[
        label,
        (tokens == null ? "約 " + estimate : tokens) + " tokens",
        words + " 字",
        ms != null ? (ms / 1000).toFixed(1) + " 秒" : "",
        time ? new Date(time).toTimeString().slice(0, 5) : "",
      ]
        .filter(Boolean)
        .join("  ·  ")}
    </div>
  );
}
