const test = require("node:test");
const assert = require("node:assert/strict");
const { inflateSync } = require("node:zlib");
const { probe } = require("../probe.cjs");
const p = {
  id: "demo",
  url: "https://example.org",
  keys: ["sample", "unused"],
};
test("視覺測試必須讀對 PNG 的四個色塊", async () => {
  let calls = 0;
  const result = await probe(p, "example", "vision", async (url, opts) => {
    calls++;
    const b = JSON.parse(opts.body);
    assert.equal(b.messages.length, 1);
    const data = b.messages[0].content[1].image_url.url;
    const png = Buffer.from(data.split(",")[1], "base64");
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 64);
    const raw = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    const map = { ff0000: "R", "00ff00": "G", "0000ff": "B", ffff00: "Y" };
    const content = [0, 1, 2, 3]
      .map((i) => map[raw.subarray(1 + i * 192, 4 + i * 192).toString("hex")])
      .join("");
    return Response.json({ choices: [{ message: { content } }] });
  });
  assert.equal(result.ok, true);
  assert.equal(calls, 1);
});
test("配額不足不誤判能力，也不輪換重送", async () => {
  let calls = 0;
  const result = await probe(p, "example", "vision", async () => {
    calls++;
    return new Response("quota", { status: 429 });
  });
  assert.equal(result.stop, true);
  assert.equal(result.ok, undefined);
  assert.equal(calls, 1);
});
