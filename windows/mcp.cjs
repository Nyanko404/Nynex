// 每次操作獨立握手，不重試可能有副作用的工具呼叫。
function endpoint(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
    throw Error("請輸入無帳密、查詢字串的 HTTPS 網址");
  return u.href;
}
async function mcp(server, call, transport = fetch) {
  const url = endpoint(server.url),
    signal = AbortSignal.timeout(30000);
  let version = "",
    session = "",
    id = 0;
  async function post(method, params, notice = false) {
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (server.token) headers.Authorization = "Bearer " + server.token;
    if (version) headers["MCP-Protocol-Version"] = version;
    if (session) headers["Mcp-Session-Id"] = session;
    const packet = { jsonrpc: "2.0", method, params };
    if (!notice) packet.id = ++id;
    const res = await transport(url, {
      method: "POST",
      headers,
      body: JSON.stringify(packet),
      signal,
      redirect: "error",
    });
    if (!res.ok) throw Error("MCP HTTP " + res.status);
    if (notice) {
      await res.body?.cancel();
      return;
    }
    if (method === "initialize")
      session = res.headers.get("mcp-session-id") || "";
    const sse = res.headers.get("content-type")?.includes("text/event-stream");
    let buffer = "",
      size = 0;
    function unpack(raw) {
      const obj = JSON.parse(raw);
      if (obj.id !== id) return;
      if (obj.error || !obj.result)
        throw Error("MCP 請求失敗 " + (obj.error?.code ?? ""));
      return obj.result;
    }
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      if ((size += chunk.length) > 1000000) throw Error("MCP 回應過大");
      buffer += chunk;
      if (!sse) continue;
      const groups = buffer.split(/\r?\n\r?\n/);
      buffer = groups.pop();
      for (const group of groups) {
        const data = group
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5))
          .join("\n");
        if (data) {
          const value = unpack(data);
          if (value) return value;
        }
      }
    }
    if (!sse) {
      const value = unpack(buffer);
      if (value) return value;
    }
    throw Error("未收到 MCP 回應");
  }
  const init = await post("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "Nynex", version: "3.4.4" },
  });
  version = init.protocolVersion;
  if (
    !["2025-03-26", "2025-06-18"].includes(version) ||
    !init.capabilities?.tools
  )
    throw Error("伺服器不支援此工具協定");
  await post("notifications/initialized", {}, true);
  if (call) {
    const r = await post("tools/call", call);
    return {
      failed: !!r.isError,
      text: (
        r.content
          ?.filter((x) => x.type === "text")
          .map((x) => x.text)
          .join("\n") || JSON.stringify(r.structuredContent ?? "無文字結果")
      ).slice(0, 16000),
    };
  }
  let cursor,
    tools = [];
  do {
    const page = await post("tools/list", cursor ? { cursor } : {});
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor && tools.length < 300 && id < 10);
  return tools.slice(0, 300);
}
module.exports = { mcp, endpoint };
