const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { contextWindow } = require("../window.cjs");
const { requestBody } = require("../engine.cjs");
test("門檻含等號，歷史、無痕、記憶開關獨立", () => {
  const chat = {
    messages: Array.from({ length: 5 }, () => ({ content: "文".repeat(1020) })),
  };
  const config = { usage: "省量", auto: true };
  assert.equal(contextWindow(chat, config).ready, true);
  for (const key of ["memory", "auto", "chatHistory"])
    assert.equal(contextWindow(chat, { ...config, [key]: false }).ready, false);
  assert.equal(contextWindow({ ...chat, temp: true }, config).ready, false);
  assert.equal(contextWindow({ ...chat, until: 2 }, config).ready, false);
});
test("失敗訊息不影響摘要索引", () => {
  const chat = {
    until: 2,
    summary: "摘要",
    messages: [
      { error: true, content: "錯誤" },
      { role: "assistant", content: "過去" },
      { role: "user", content: "保留" },
      { role: "assistant", content: "答" },
      { role: "user", content: "現在" },
    ],
  };
  assert.deepEqual(
    requestBody(chat, null, {}, "test")
      .messages.slice(-3)
      .map((m) => m.content),
    ["保留", "答", "現在"],
  );
});
