// 選填的視覺檢查：以暫存 userData 開啟 App，截取模型選單／模型管理／自訂 CLI 表單。
const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nynex-shots-"));
const out = path.join(__dirname, "ui-shots");
fs.mkdirSync(out, { recursive: true });
const ids = [
  ...["llama-3.3-70b:free", "qwen3-coder:free", "gemma-3-27b-it:free", "deepseek-r1:free"],
  ...Array.from({ length: 36 }, (_, i) => "vendor/model-" + (i + 1) + "-instruct"),
];
const server = http.createServer((req, res) => {
  if (req.url.endsWith("/models"))
    return res.end(
      JSON.stringify({
        data: ids.map((id, i) => ({
          id,
          architecture: { input_modalities: i % 3 ? ["text"] : ["text", "image"] },
          supported_parameters: i % 2 ? ["tools"] : ["tools", "reasoning"],
        })),
      }),
    );
  res.writeHead(404);
  res.end();
});
(async () => {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const url = "http://127.0.0.1:" + server.address().port + "/v1";
  const app = await _electron.launch({
    executablePath: require("electron"),
    args: ["."],
    env: { ...process.env, NYNEX_TEST_DIR: dir },
    timeout: 25000,
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(8000);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.locator(".composer textarea").waitFor();
    const snap = async (name) => {
      await p.waitForTimeout(300);
      fs.writeFileSync(
        path.join(out, name + ".png"),
        Buffer.from(
          await app.evaluate(async ({ BrowserWindow }) =>
            (
              await BrowserWindow.getAllWindows()[0].webContents.capturePage(
                undefined,
                { stayHidden: true, stayAwake: true },
              )
            )
              .toPNG()
              .toString("base64"),
          ),
          "base64",
        ),
      );
    };
    const btn = (n) => p.getByRole("button", { name: n, exact: true }).first();
    const click = async (n) => {
      await btn(n).evaluate((b) => b.click());
      await p.waitForTimeout(80);
    };
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1100, 800),
    );
    await click("模型與 API");
    await click("新增自訂 API");
    for (const [n, v] of [
      ["服務名稱", "範例服務"],
      ["基底網址", url],
      ["預設模型 ID", "vendor/model-1-instruct"],
      ["加入 API Key", "mock01"],
    ])
      await p.getByLabel(n).fill(v);
    await click("儲存");
    await p.locator(".provider").filter({ hasText: "範例服務" }).waitFor();
    await click("模型管理");
    await click("更新清單");
    await p.locator(".model-entry").nth(3).waitFor();
    await snap("model-admin");
    await p.locator(".batch-toggle").click();
    await click("只保留免費（隱藏其他全部）");
    await snap("model-admin-batch-confirm");
    await click("取消");
    await p.getByRole("button", { name: "只看免費" }).first().click();
    await snap("model-admin-free");
    await click("關閉");
    await p.locator(".composer .model").first().click();
    if (await p.locator(".model-link").count())
      await p.locator(".model-link").click();
    await p.locator(".model-picker").waitFor();
    await snap("picker-all");
    await p.locator(".seg button", { hasText: "免費" }).click();
    await snap("picker-free");
    await p.locator(".picker-tools input").fill("zzzz");
    await snap("picker-empty");
    await p.keyboard.press("Escape");
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(640, 560),
    );
    await p.waitForTimeout(300);
    await p.locator(".composer .model").first().click();
    if (await p.locator(".model-link").count())
      await p.locator(".model-link").click();
    await p.locator(".model-picker").waitFor();
    await snap("picker-narrow");
    await p.keyboard.press("Escape");
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1100, 800),
    );
    // 角色編輯：固定模型選擇器
    const assert = require("node:assert/strict");
    await click("角色");
    await click("新增角色");
    await p.getByLabel("角色名稱").fill("小葵");
    await p.getByLabel("性格與設定").fill("花店店長");
    await snap("role-form-empty");
    const trigger = p.getByRole("button", { name: /固定模型/ });
    assert((await trigger.textContent()).includes("沿用一般對話"));
    await trigger.click();
    await p.locator(".model-picker").waitFor();
    await snap("role-model-picker");
    // Esc 只關閉選擇器，不關閉角色表單
    await p.keyboard.press("Escape");
    await p.locator(".model-picker").waitFor({ state: "detached" });
    assert.equal(await p.getByLabel("角色名稱").count(), 1);
    await trigger.click();
    await p.locator(".model-picker input[type=search]").fill("model-7");
    await p.keyboard.press("ArrowDown");
    await p.locator(".model-picker .models button.model-row").first().evaluate((b) => b.click());
    await p.locator(".model-picker").waitFor({ state: "detached" });
    const label = (await trigger.textContent()).replace(/\s+/g, "");
    assert(label.includes("範例服務") && label.includes("model-7"), label);
    await snap("role-form");
    await click("儲存角色");
    await p.getByLabel("編輯角色").first().click();
    assert(
      (await p.getByRole("button", { name: /固定模型/ }).textContent()).includes("model-7"),
    );
    await p.getByRole("button", { name: /固定模型/ }).click();
    assert.equal(
      await p.locator(".model-picker .model-row[aria-pressed=true]").count(),
      1,
    );
    await p.keyboard.press("Escape");
    await click("關閉");
    await click("模型與 API");
    await click("CLI 連接");
    await btn("新增自訂 CLI").click();
    await p.locator(".cli-path").last().scrollIntoViewIfNeeded();
    await p.waitForTimeout(200);
    await snap("custom-cli-form");
    console.log("shots ok", out);
  } finally {
    await app.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
