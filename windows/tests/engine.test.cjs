const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { requestBody, search, complete } = require("../engine.cjs");
const chat = {
  messages: [
    { role: "user", content: "記住小貓叫阿福" },
    { role: "assistant", content: "知道了" },
    { role: "user", content: "牠叫什麼？" },
  ],
  note: "喜歡魚",
  summary: "小貓領養於秋天",
};
test("切換模型與記憶、暫存模式", () => {
  const a = requestBody(chat, null, {}, "m"),
    b = requestBody(chat, null, {}, "other");
  assert.deepEqual(a.messages, b.messages);
  assert.match(a.messages[0].content, /喜歡魚/);
  assert(
    !JSON.stringify(
      requestBody({ ...chat, temp: true }, null, {}, "m"),
    ).includes("喜歡魚"),
  );
  assert.equal(
    requestBody(chat, null, { chatHistory: false }, "m").messages.length,
    2,
  );
});
test("省量與生成參數", () => {
  const b = requestBody(
    { messages: [{ role: "user", content: "字".repeat(50000) }] },
    null,
    { usage: "省量", temperature: 0 },
    "m",
  );
  assert.equal(b.messages.at(-1).content.length, 6000);
  assert.equal(b.temperature, 0);
  assert.equal(b.top_p, undefined);
});
test("額度耗盡時請求內容保持一致且不重複使用同一把", async () => {
  const bodies = [];
  const response = await complete(
    { url: "https://mock.invalid", keys: ["a", "a", "b"], id: "test1" },
    { messages: [chat.messages[0]] },
    new AbortController().signal,
    () => {},
    async (url, init) => {
      bodies.push(init.body);
      return bodies.length === 1
        ? new Response("quota", { status: 402 })
        : Response.json({ choices: [{ message: { content: "ok" } }] });
    },
  );
  assert.equal(response, "ok");
  assert.deepEqual(bodies, [bodies[0], bodies[0]]);
});
test("串流中斷不另送一次", async () => {
  let count = 0;
  await assert.rejects(
    complete(
      { id: "stream", url: "https://mock.invalid", keys: ["s1", "s2"] },
      {},
      new AbortController().signal,
      () => {},
      async () => {
        count++;
        return new Response(
          'data: {"choices":[{"delta":{"content":"a"}}]}\n\n',
          { headers: { "content-type": "text/event-stream" } },
        );
      },
    ),
  );
  assert.equal(count, 1);
});
test("Bing 相關時不送 Tavily，無關才切換", async () => {
  const signal = new AbortController().signal;
  const calls = [];
  const fake = async (url) => {
    calls.push(url);
    return url.includes("bing.com")
      ? new Response(
          "<item><title>天氣</title><link>https://example.org/</link><description>天氣晴朗</description></item>",
        )
      : Response.json({
          results: [
            { url: "https://example.org", title: "交通", content: "列車" },
          ],
        });
  };
  assert.equal(
    (await search("天氣", "auto", ["mock"], signal, fake))[0].source,
    "Bing",
  );
  assert.equal(calls.length, 1);
  assert.equal(
    (await search("交通", "auto", ["mock"], signal, fake))[0].source,
    "Tavily",
  );
  assert.equal(calls.length, 3);
});
const { levels, key, applyEffort } = require("../effort.cjs");
test("思考強度分服務與模型保存；未知模型不注入參數", () => {
  const p = { id: "x", url: "https://api.groq.com/openai/v1" },
    m = "qwen/qwen3.8-27b";
  const opts = { efforts: { [key("x", m)]: "medium" } };
  const body = { model: m, max_tokens: 768 };
  applyEffort(body, p, opts);
  assert.deepEqual(body, {
    model: m,
    max_tokens: 768,
    reasoning_effort: "medium",
  });
  for (const [id, model] of [
    ["y", m],
    ["x", "google/gemma-3-12b-it"],
  ]) {
    const plain = { model };
    applyEffort(plain, { ...p, id }, opts);
    assert.deepEqual(plain, { model });
  }
  assert.deepEqual(levels(p.url, "openai/gpt-oss-20b"), [
    "auto",
    "low",
    "medium",
    "high",
  ]);
});
test("GPT、DeepSeek 和 Gemini 的推理參數與輸出預算", () => {
  for (const [url, model, value, params] of [
    [
      "https://api.openai.com/v1",
      "gpt-5.2",
      "xhigh",
      { max_completion_tokens: 2304, reasoning_effort: "xhigh" },
    ],
    [
      "https://api.deepseek.com/v1",
      "deepseek-v4-flash",
      "none",
      { max_tokens: 1536, thinking: { type: "disabled" } },
    ],
    [
      "https://api.deepseek.com/v1",
      "deepseek-v4-pro",
      "high",
      {
        max_tokens: 1536,
        thinking: { type: "enabled" },
        reasoning_effort: "high",
      },
    ],
    [
      "https://generativelanguage.googleapis.com/v1beta/openai",
      "gemini-2.5-flash",
      "low",
      { max_tokens: 1536, reasoning_effort: "low" },
    ],
  ]) {
    const body = { model, max_tokens: 1536 };
    applyEffort(
      body,
      { id: "test", url },
      { efforts: { [key("test", model)]: value } },
    );
    assert.deepEqual(body, { model, ...params });
  }
});
test("六段用量各自生效，不發送不存在的 ultra 參數", () => {
  const { presets } = require("../effort.cjs");
  const model = "openai/gpt-oss-20b";
  const outputs = presets.map((level) => {
    const b = { model, max_tokens: 1536 };
    applyEffort(
      b,
      { id: "nv", url: "https://integrate.api.nvidia.com/v1" },
      { efforts: { [key("nv", model)]: level } },
    );
    return [b.reasoning_effort, b.max_tokens];
  });
  assert.deepEqual(outputs, [
    ["low", 1536],
    ["medium", 1536],
    ["high", 1536],
    ["high", 2304],
    ["high", 3072],
    ["high", 4608],
  ]);
});
