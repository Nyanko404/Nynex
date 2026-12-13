const test = require("node:test"),
  assert = require("node:assert/strict"),
  { mcp, endpoint } = require("../mcp.cjs");
test("MCP 握手、分頁、SSE 與工具呼叫", async () => {
  const methods = [];
  const send = async (url, opts) => {
    const { method, id, params } = JSON.parse(opts.body);
    methods.push(method);
    assert.equal(opts.redirect, "error");
    assert.equal(opts.headers.Authorization, "Bearer sample");
    if (method === "initialize")
      return Response.json(
        {
          id,
          result: {
            protocolVersion: "2025-06-18",
            capabilities: { tools: {} },
          },
        },
        { headers: { "Mcp-Session-Id": "session" } },
      );
    assert.equal(opts.headers["Mcp-Session-Id"], "session");
    if (!id) return new Response(null, { status: 202 });
    if (method === "tools/list")
      return Response.json({
        id,
        result: {
          tools: [{ name: params.cursor ? "b" : "a" }],
          nextCursor: params.cursor ? null : "2",
        },
      });
    assert.equal(params.arguments.n, 2);
    return new Response(
      "data: " +
        JSON.stringify({
          id,
          result: { content: [{ type: "text", text: "ok" }] },
        }) +
        "\n\n",
      { headers: { "Content-Type": "text/event-stream" } },
    );
  };
  const server = { url: "https://example.org/mcp", token: "sample" };
  assert.equal((await mcp(server, null, send)).length, 2);
  assert.equal(
    (await mcp(server, { name: "a", arguments: { n: 2 } }, send)).text,
    "ok",
  );
  assert.equal(methods.filter((m) => m === "tools/call").length, 1);
  assert.throws(() => endpoint("http://example.org"));
});
