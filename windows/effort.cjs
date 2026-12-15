// 以服務和模型為單位保存。預設時不指定推理強度。
const names = {
  auto: "預設",
  none: "預設",
  minimal: "極低",
  low: "輕度",
  medium: "中",
  high: "高",
  xhigh: "極高",
  max: "Max",
  ultra: "Ultra",
};
const key = (id, model) => JSON.stringify([id, model]);
// CLI 可用的思考等級白名單（由小到大）。slider 的 max、ultra 會映射到最後一項。
// Codex：-c model_reasoning_effort；Copilot：--reasoning-effort；OpenCode：model#variant。
const cliLevels = {
  codex: ["low", "medium", "high", "xhigh"],
  copilot: ["low", "medium", "high", "xhigh"],
  opencode: ["low", "medium", "high"],
};
// 自訂 CLI 的 key 形式為 custom-<id>，其白名單由使用者設定（custom 參數）。
const customKey = /^custom-[a-z0-9]{4,16}$/;
function cliKey(endpoint) {
  const k = /^cli:\/\/([a-z]+|custom-[a-z0-9]{4,16})$/.exec(endpoint || "")?.[1];
  return k && (Object.hasOwn(cliLevels, k) || customKey.test(k)) ? k : "";
}
function levels(endpoint, model, custom) {
  const ck = cliKey(endpoint);
  if (ck && customKey.test(ck))
    return ["auto", ...(Array.isArray(custom) ? custom : [])];
  if (ck) {
    // OpenCode 的 variant 必須附在「供應商/模型」之後，預設模型無法指定。
    if (ck === "opencode" && !/^[^/]+\/.+/.test(model || "")) return ["auto"];
    return ["auto", ...cliLevels[ck]];
  }
  const m = model.toLowerCase().split("/").pop();
  const common = ["low", "medium", "high"];
  let host = "";
  try {
    host = new URL(endpoint).hostname;
  } catch {}
  let list = [];
  if (/^gpt-oss-(20b|120b)$/.test(m)) list = common;
  else if (host === "api.groq.com" && m === "qwen3.8-27b")
    list = ["none", ...common];
  else if (
    host === "api.deepseek.com" &&
    /^deepseek-v4(?:\.\d+)?-(flash|pro)$/.test(m)
  )
    list = ["none", "low", "high", "max"];
  else if (
    host === "generativelanguage.googleapis.com" &&
    /^gemini-(2\.5|3(?:\.\d+)?|4)-/.test(m) &&
    !/(image|audio|tts|live)/.test(m)
  )
    list = common;
  else if (/^gpt-5\.[245](?:-\d{4}-\d\d-\d\d)?$/.test(m))
    list = ["none", ...common, "xhigh"];
  else if (/^gpt-5\.1(?:-\d{4}-\d\d-\d\d)?$/.test(m))
    list = ["none", ...common];
  else if (/^gpt-5(?:-mini|-nano)?(?:-\d{4}-\d\d-\d\d)?$/.test(m))
    list = ["minimal", ...common];
  else if (/^(o3|o3-mini|o4-mini)(?:-\d{4}-\d\d-\d\d)?$/.test(m)) list = common;
  return ["auto", ...list];
}
const presets = ["low", "medium", "high", "xhigh", "max", "ultra"];
// 自訂 CLI：六段滑桿依序對應使用者白名單，超出者用最高值。
function customNative(list, wanted) {
  return list[Math.min(presets.indexOf(wanted), list.length - 1)];
}
function plan(url, model, wanted, cap, custom) {
  const available = levels(url, model, custom);
  if (customKey.test(cliKey(url))) {
    if (available.length === 1 || !presets.includes(wanted))
      return { value: "auto", native: "auto", cap };
    return { value: wanted, native: customNative(available.slice(1), wanted), cap };
  }
  if (available.length === 1 || !presets.includes(wanted)) {
    const value = available.includes(wanted) ? wanted : "auto";
    return { value, native: value, cap };
  }
  // Max、Ultra 為應用程式預算檔位，禁止把不支援的強度送給供應商。
  const native = available.includes(wanted)
    ? wanted
    : wanted === "medium"
      ? "high"
      : available.at(-1);
  const multiplier = { xhigh: 1.5, max: 2, ultra: 3 }[wanted] || 1;
  if (wanted === "medium" && native === "high") cap = Math.round(cap * 0.85);
  return { value: wanted, native, cap: Math.round(cap * multiplier) };
}
function applyEffort(body, p, opts) {
  if (cliKey(p.url)) {
    const id = key(p.id, body.model),
      choice = plan(p.url, body.model, opts.efforts?.[id], 0, p.efforts);
    if (
      choice.native === "auto" ||
      !levels(p.url, body.model, p.efforts).includes(choice.native)
    )
      return "auto";
    body.cliEffort = choice.native;
    return choice.value;
  }
  const m = body.model,
    choice = plan(p.url, m, opts.efforts?.[key(p.id, m)], body.max_tokens),
    effort = choice.native;
  if (body.max_tokens != null) body.max_tokens = choice.cap;
  const openai = /^(gpt-5|o[34])/.test(m.split("/").pop().toLowerCase());
  if (openai) {
    body.max_completion_tokens = body.max_tokens;
    delete body.max_tokens;
  }
  if (effort === "auto" || !levels(p.url, m).includes(effort)) return "auto";
  const deep = new URL(p.url).hostname === "api.deepseek.com";
  if (deep)
    body.thinking = { type: effort === "none" ? "disabled" : "enabled" };
  if (!deep || effort !== "none") body.reasoning_effort = effort;
  // 不混用不相容的抽樣參數。
  if (openai || deep) {
    delete body.temperature;
    delete body.top_p;
  }
  return choice.value;
}
module.exports = {
  names,
  key,
  levels,
  applyEffort,
  presets,
  plan,
  cliLevels,
  cliKey,
  customKey,
  customNative,
};
