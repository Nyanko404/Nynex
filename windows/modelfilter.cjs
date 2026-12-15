// 模型清單的免費判斷、隱藏規則與篩選。純函式，供介面與測試共用。
// 免費命名：opencode/*-free、*:free、以及 id 以 /free 結尾（例如 openrouter/openrouter/free）。
function isFree(id) {
  if (typeof id !== "string") return false;
  const s = id.trim().toLowerCase();
  const parts = s.split("/");
  const last = parts.at(-1);
  if (s.endsWith(":free")) return true;
  if (parts.length > 1 && last === "free") return true;
  return parts[0] === "opencode" && parts.length > 1 && last.endsWith("-free");
}
// 與設定頁的規則鍵一致：JSON.stringify([供應商 id, 端點, 模型])。
const ruleKey = (p, m) => JSON.stringify([p.id, p.url, m]);
const isHidden = (rules, p, m) => !!rules?.[ruleKey(p, m)]?.hidden;
// 回傳新的 modelRules；其他規則欄位保留。
function setHidden(rules, p, items, hidden) {
  const next = { ...rules };
  for (const m of items) {
    const k = ruleKey(p, m);
    next[k] = { ...next[k], hidden: !!hidden };
  }
  return next;
}
// scope: all | visible | hidden；free 為 true 時只留免費。
function filterModels(list, { rules, p, query = "", scope = "all", free = false }) {
  const q = query.trim().toLowerCase();
  return list.filter(
    (m) =>
      m.toLowerCase().includes(q) &&
      (!free || isFree(m)) &&
      (scope === "all" || isHidden(rules, p, m) === (scope === "hidden")),
  );
}
// 只保留免費：回傳需要隱藏與需要顯示的模型（只列出狀態會改變者）。
function planKeepFree(list, rules, p) {
  const hide = [],
    show = [];
  for (const m of list) {
    const hidden = isHidden(rules, p, m);
    if (isFree(m)) {
      if (hidden) show.push(m);
    } else if (!hidden) hide.push(m);
  }
  return { hide, show, free: list.filter(isFree).length };
}
const planShowAll = (list, rules, p) => list.filter((m) => isHidden(rules, p, m));
// 刪除供應商（例如自訂 CLI）時，回傳清掉其 modelRules 與 efforts 後的設定片段。
// 兩者的鍵皆為 JSON.stringify([供應商 id, ...])；目前選取的供應商一併重設。
function purgeProvider(cfg, id) {
  const keep = (obj) =>
    Object.fromEntries(
      Object.entries(obj || {}).filter(([k]) => {
        try {
          return JSON.parse(k)?.[0] !== id;
        } catch {
          return true;
        }
      }),
    );
  const patch = { modelRules: keep(cfg?.modelRules), efforts: keep(cfg?.efforts) };
  if (cfg?.provider === id) Object.assign(patch, { provider: "", model: "" });
  return patch;
}
module.exports = {
  purgeProvider,
  isFree,
  ruleKey,
  isHidden,
  setHidden,
  filterModels,
  planKeepFree,
  planShowAll,
};
