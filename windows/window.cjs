// 共用送出前的字元預算。暫存對話與停用歷史時不產生新摘要。
function contextWindow(chat, opts, role, draft = "") {
  const limit = { 省量: 6000, 平衡: 12000, 完整: 24000 }[opts.usage] || 12000;
  const threshold = Math.min(95, Math.max(30, Number(opts.threshold) || 85));
  const history =
    chat.temp || opts[role ? "roleHistory" : "chatHistory"] !== false;
  const memory = !chat.temp && opts.memory !== false;
  const start = memory ? chat.until || 0 : 0;
  const used =
    draft.length +
    (memory ? (chat.summary || "").length : 0) +
    (history
      ? chat.messages
          .slice(start)
          .reduce((n, m) => n + (m.error ? 0 : (m.content || "").length), 0)
      : 0);
  const auto = history && memory && !!opts.auto;
  return {
    used,
    limit,
    threshold,
    auto,
    ready:
      auto &&
      used * 100 >= limit * threshold &&
      chat.messages.length - start > 3,
  };
}
module.exports = { contextWindow };
