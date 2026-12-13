const { deflateSync, crc32 } = require("node:zlib");
const { randomInt } = require("node:crypto");
const { applyEffort, key } = require("./effort.cjs");
// 每次隨機排列四個色塊，不讀取裝置或對話內的任何圖片。
function sample() {
  const colors = {
    R: [255, 0, 0],
    G: [0, 255, 0],
    B: [0, 0, 255],
    Y: [255, 255, 0],
  };
  let seq = "";
  while (seq.length < 4) {
    const c = "RGBY"[randomInt(4)];
    if (c !== seq.at(-1)) seq += c;
  }
  const u32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const chunk = (type, data) => {
    const t = Buffer.concat([Buffer.from(type), data]);
    return Buffer.concat([u32(data.length), t, u32(crc32(t))]);
  };
  const row = Buffer.alloc(769);
  for (let i = 0; i < 256; i++)
    row.set(colors[seq[Math.floor(i / 64)]], 1 + 3 * i);
  const png = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([u32(256), u32(64), Buffer.from([8, 2, 0, 0, 0])]),
    ),
    chunk("IDAT", deflateSync(Buffer.concat(Array(64).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return { seq, url: "data:image/png;base64," + png.toString("base64") };
}
async function probe(p, model, kind, send = fetch) {
  const body = {
    model,
    stream: false,
    max_tokens: kind === "think" ? 192 : 96,
  };
  const msg = { role: "user", content: "Reply with OK only." };
  body.messages = [msg];
  let expected = "";
  if (kind === "vision") {
    const img = sample();
    expected = img.seq;
    msg.content = [
      {
        type: "text",
        text: "Read the four colored stripes left to right. R=red, G=green, B=blue, Y=yellow. Return exactly four letters.",
      },
      { type: "image_url", image_url: { url: img.url } },
    ];
  } else if (kind === "tools") {
    msg.content = "Call nynex_echo once with no arguments.";
    body.tools = [
      {
        type: "function",
        function: {
          name: "nynex_echo",
          description: "Test only",
          parameters: { type: "object", properties: {} },
        },
      },
    ];
  } else if (kind === "think") {
    msg.content = "Calculate 37*43-19. Return the final number only.";
    applyEffort(body, p, { efforts: { [key(p.id, model)]: "medium" } });
    body.reasoning_effort ??= "medium";
  } else if (kind !== "text") throw Error("無效測試");
  if (/^(gpt-5|o[34])/.test(model.split("/").pop()) && body.max_tokens) {
    body.max_completion_tokens = body.max_tokens;
    delete body.max_tokens;
  }
  const res = await send(p.url + "/chat/completions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(25000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + p.keys[0],
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 3000);
    const feature = {
      vision: /image|vision/i,
      tools: /tool|function/i,
      think: /reasoning_effort|thinking/i,
    }[kind];
    if (
      [400, 422].includes(res.status) &&
      feature?.test(text) &&
      /not support|unsupported|does not accept|不支援/i.test(text)
    )
      return { ok: false, label: "不支援此請求" };
    return {
      label: "HTTP " + res.status,
      stop: [401, 402, 403, 429].includes(res.status),
    };
  }
  const data = await res.json(),
    m = data.choices?.[0]?.message;
  const ok =
    kind === "text"
      ? !!m?.content?.trim()
      : kind === "vision"
        ? m?.content?.toUpperCase().replace(/[\s,.-]/g, "") === expected
        : kind === "tools"
          ? m?.tool_calls?.some((t) => t.function?.name === "nynex_echo")
          : !!(
              m?.reasoning_content ||
              m?.reasoning ||
              data.usage?.completion_tokens_details?.reasoning_tokens > 0
            );
  return ok ? { ok: true, label: "通過" } : { label: "無法確認" };
}
module.exports = { probe };
