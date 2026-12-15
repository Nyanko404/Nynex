const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nynex-ui-"));
const http = require("node:http"),
  calls = [];
const cpp =
  '#include <iostream>\n#include <vector>\n\n// 計算 n 的階乘\nunsigned long long factorial(int n) {\n    if (n < 0) return 0;\n    unsigned long long result = 1;\n    for (int i = 2; i <= n; ++i) result *= i;\n    return result;\n}\n\nint main() {\n    std::cout << "https://example.org/中文";\n    return 0;\n}';
const server = http.createServer((req, res) => {
  let buf = "";
  req.on("data", (d) => (buf += d));
  req.on("end", () => {
    if (req.url.endsWith("/models"))
      return res.end(
        JSON.stringify({
          data: [
            {
              id: "sample-model",
              architecture: { input_modalities: ["text", "image"] },
              supported_parameters: ["tools"],
            },
          ],
        }),
      );
    if (JSON.parse(buf).stream === false) {
      const b = JSON.parse(buf);
      const message = {
        content: "OK",
        tool_calls: b.tools ? [{ function: { name: "nynex_echo" } }] : [],
        reasoning_content: b.reasoning_effort ? "ok" : "",
      };
      return res.end(JSON.stringify({ choices: [{ message }] }));
    }
    calls.push([req.headers.authorization, JSON.parse(buf)]);
    if (req.headers.authorization === "Bearer mock01") {
      res.writeHead(429);
      return res.end("quota");
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const content =
      JSON.parse(buf).messages.at(-1).content === "語法上色"
        ? "~~~cpp\n" + cpp + "\n~~~"
        : '參考：https://example.org/a?q=1&b=2。另見 [官網](https://example.com/page#intro) 或 \x60https://code.example\x60。\n|地點|日期|備註|\n|---|---|---|\n|淡水|週三|[帶雨傘](https://example.net/weather)|\n\n~~~svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><!--背景--><rect width="240" height="80" fill="#ebc8d5"/><circle cx="120" cy="40" r="27" fill="#874251"/></svg>\n~~~';
    res.end(
      "data: " +
        JSON.stringify({
          usage: { completion_tokens: 73 },
          choices: [{ delta: { content } }],
        }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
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
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 240));
    });
    p.setDefaultTimeout(6000);
    const size = async (w, h) => {
      await app.evaluate(
        ({ BrowserWindow }, [w, h]) =>
          BrowserWindow.getAllWindows()[0].setSize(w, h),
        [w, h],
      );
      await p.waitForTimeout(350);
    };
    const snap = async (n) => {
      await p.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect.getTiming().iterations))
          .forEach((a) => a.finish()),
      );
      await p.waitForTimeout(240);
      fs.writeFileSync(
        "tests/" + n + ".png",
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
    const btn = (name) => p.getByRole("button", { name, exact: true }).first();
    const click = async (name) => {
      await btn(name).evaluate((b) => b.click());
      await p.waitForTimeout(60);
    };
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.locator(".composer textarea").waitFor();
    await snap("home");
    if (fs.statSync("tests/home.png").size < 10000) await snap("home");
    assert(fs.statSync("tests/home.png").size > 10000);
    console.log("start passed");
    await click("模型與 API");
    await snap("settings");
    await click("新增自訂 API");
    for (const [n, v] of [
      ["服務名稱", "模擬服務"],
      ["基底網址", url],
      ["預設模型 ID", "openai/gpt-oss-20b"],
      ["加入 API Key", "mock01\nmock02"],
    ])
      await p.getByLabel(n).fill(v);
    await click("儲存");
    await p.locator(".provider").filter({ hasText: "模擬服務" }).waitFor();
    await click("模型管理");
    await click("更新清單");
    await p.locator(".model-entry").nth(1).waitFor();
    assert.equal(
      await p.locator(".model-entry").nth(1).locator(".lit").count(),
      2,
    );
    await snap("admin");
    await p
      .locator(".model-entry")
      .nth(1)
      .getByText("檢查", { exact: true })
      .click();
    await click("取得供應商資料");
    await p.getByText(/供應商資料 · 視覺請求 支援/).waitFor();
    await snap("provider-report");
    await click("關閉檢查");
    await click("檢查");
    await click("開始檢查");
    await p.locator("dialog.probe[open] button.primary:enabled").waitFor();
    assert.equal(await p.locator("dialog.probe[open] .pass").count(), 3);
    await snap("checks");
    await click("確認");
    await click("隱藏");
    await click("顯示");
    await click("MCP 連線");
    await p.getByLabel("伺服器網址").fill("https://example.org/mcp");
    await p.getByLabel(/Bearer Token/).fill("sampletoken");
    await click("儲存連線");
    await btn("移除連線").waitFor();
    await snap("mcp");
    await click("移除連線");
    await click("關閉");
    await p
      .locator(".model")
      .first()
      .evaluate((b) => b.click());
    const slider = p.getByRole("slider", { name: "思考強度" });
    const rangeRect = await slider.boundingBox();
    await p.mouse.move(rangeRect.x + 17, rangeRect.y + 20);
    await p.mouse.down();
    await p.mouse.move(rangeRect.x + rangeRect.width - 15, rangeRect.y + 20, {
      steps: 10,
    });
    await p.mouse.up();
    assert.equal(await slider.getAttribute("aria-valuetext"), "Ultra");
    await slider.press("Home");
    assert.equal(await slider.getAttribute("aria-valuetext"), "輕度");
    await slider.press("End");
    assert.equal(await slider.getAttribute("aria-valuetext"), "Ultra");
    await click("重設思考強度");
    assert.equal(
      await p.locator(".model .effort-value").first().textContent(),
      "預設",
    );
    assert.equal(await slider.getAttribute("aria-valuetext"), "預設");
    await slider.press("ArrowRight");
    assert.equal(await slider.getAttribute("aria-valuetext"), "中");
    assert.equal(
      await p
        .locator(".track em")
        .evaluate((e) => getComputedStyle(e).transitionDuration),
      "0s",
    );
    await snap("thinking");
    for (const [idx, level] of ["高", "極高", "Max", "Ultra"].entries()) {
      await slider.press("ArrowRight");
      assert.equal(await slider.getAttribute("aria-valuetext"), level);
      await snap("effort-" + (idx + 2));
    }
    await slider.press("Home");
    await slider.press("ArrowRight");
    await p.keyboard.press("Escape");
    await p.emulateMedia({ reducedMotion: "no-preference" });
    const send = async (str) => {
      const t = p.locator(".composer textarea");
      await t.fill(str);
      await t.press("Enter");
      await p.locator(".svg-preview").last().waitFor();
    };
    await send("測試表格與圖形");
    assert.equal(calls[0][1].reasoning_effort, "medium");
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0][1], calls[1][1]);
    assert.equal(await p.locator("table").count(), 1);
    await p.waitForFunction(
      () => document.querySelector(".svg-preview")?.naturalWidth > 0,
    );
    assert.match(
      await p.locator(".message-stats").first().innerText(),
      /73 tokens/,
    );
    await snap("chat");
    await click("下載 PNG");
    await p.getByText("已儲存", { exact: true }).first().waitFor();
    await p.waitForFunction(() =>
      document.querySelector(".codebox").textContent.includes("已儲存"),
    );
    const png = fs.readFileSync(path.join(dir, "test.png"));
    assert.equal(png.readUInt32BE(16), 2048);
    assert.equal(png.readUInt32BE(20), 683);
    assert(
      await app.evaluate(
        ({ nativeImage }, f) => !nativeImage.createFromPath(f).isEmpty(),
        path.join(dir, "test.png"),
      ),
    );
    console.log("PNG passed");
    await p.locator(".composer textarea").fill("測試");
    await click("預估 Token 用量");
    await p.locator(".token-meter b").first().waitFor();
    const counts = await p.locator(".token-meter b").allTextContents();
    assert.equal(Number(counts[0]), 2);
    assert.equal(Number(counts[2]), 2 + Number(counts[1]));
    assert.equal(await p.locator(".token-meter progress").count(), 1);
    assert.equal(await btn("手動壓縮").count(), 1);
    await snap("usage");
    for (const [w, h] of [
      [640, 480],
      [720, 540],
      [1024, 720],
      [1240, 810],
    ]) {
      await size(w, h);
      assert.ok(
        await p.evaluate(() => {
          const r = document
            .querySelector(".token-meter")
            .getBoundingClientRect();
          const bars = Array.from(document.querySelectorAll(".bar > button"))
            .map((b) => b.getBoundingClientRect())
            .filter((b) => b.width);
          return (
            r.top >= 0 &&
            r.right <= innerWidth &&
            bars.every(
              (b, i) =>
                b.right <= innerWidth &&
                (!i || b.left >= bars[i - 1].right - 1),
            )
          );
        }),
        "控制項溢出 " + w,
      );
    }
    await p.keyboard.press("Escape");
    await p.locator(".composer textarea").fill("");
    // 手動摘要未達自動門檻也能使用，清除摘要不應移除原文。
    await click("預估 Token 用量");
    await click("手動壓縮");
    await click("對話資訊");
    await btn("清除摘要").waitFor({ timeout: 5000 });
    assert.equal(calls.at(-1)[1].max_tokens, 650);
    await click("清除摘要");
    await click("收合");
    assert.ok(await p.locator(".markdown table").count());
    console.log("manual compression passed");
    const opened = path.join(dir, "opened.jsonl");
    assert(!fs.existsSync(opened));
    assert.equal(await p.locator(".markdown code a").count(), 0);
    for (const locator of [
      ".markdown a[title*='example.org']",
      ".markdown a[title*='intro']",
      "table a",
    ])
      await p.locator(locator).first().click();
    await click("逐列閱讀");
    await p.locator("article a:visible").last().click();
    await click("返回表格");
    await p.waitForTimeout(100);
    assert.deepEqual(
      fs
        .readFileSync(opened, "utf8")
        .trim()
        .split("\n")
        .map((v) => JSON.parse(v)),
      [
        "https://example.org/a?q=1&b=2",
        "https://example.com/page#intro",
        "https://example.net/weather",
        "https://example.net/weather",
      ],
    );
    assert(
      await p.evaluate(() =>
        window.desktop.invoke("open", "file:///invalid").then(
          () => false,
          () => true,
        ),
      ),
    );
    console.log("web links passed");
    await p
      .locator(".model")
      .first()
      .evaluate((b) => b.click());
    await snap("thinking-chat");
    assert.equal(await slider.getAttribute("aria-valuetext"), "中");
    await p.keyboard.press("Escape");
    for (let i = 0; i < 4; i++) {
      await click("角色");
      await click("對話");
    }
    await p.waitForTimeout(300);
    assert.equal(await p.locator(".tabs .on").textContent(), "對話");
    assert.equal(await p.locator(".effort").count(), 0);
    assert.equal(await p.locator("table").count(), 1);
    await click("逐列閱讀");
    await click("返回表格");
    await click("角色");
    await click("新增角色");
    await p.getByLabel("角色名稱").fill("小葵");
    await p.getByLabel("性格與設定").fill("花店店長");
    await p.getByRole("button", { name: /固定模型/ }).click();
    await p.locator(".model-picker .models button.model-row:not(.default)").first().click();
    await p.locator(".model-picker").waitFor({ state: "detached" });
    await p.getByLabel("固定思考檔位").selectOption("high");
    await p.getByLabel(/Temperature/).press("ArrowLeft");
    await snap("role-model");
    await click("儲存角色");
    await snap("roles");
    await click("開始新對話");
    await click("工具與附件");
    await snap("tools");
    await p.keyboard.press("Escape");
    await send("第一段故事的秘密");
    assert.equal(await p.locator(".message-stats").count(), 0);
    assert.equal(await p.getByLabel("預估 Token 用量").count(), 0);
    assert.equal(calls.at(-1)[1].reasoning_effort, "high");
    assert.equal(calls.at(-1)[1].temperature, 0.95);
    await click("對話資訊");
    await click("編輯記憶");
    await p.getByLabel("只帶入這段對話").fill("秘密約定");
    await click("儲存");
    await click("角色庫");
    await click("開始新對話");
    await send("第二段故事");
    assert(!JSON.stringify(calls.at(-1)).includes("秘密"));
    assert(JSON.stringify(calls.at(-1)).includes("花店店長"));
    await click("暫存對話");
    await send("這是暫存訊息");
    assert.equal(calls.at(-1)[1].reasoning_effort, "medium");
    await click("結束暫存");
    await size(650, 510);
    await snap("narrow");
    await p
      .locator(".model")
      .first()
      .evaluate((b) => b.click());
    await snap("effort-narrow");
    const rect = await p.locator(".effort").boundingBox();
    assert(
      rect.x >= 0 &&
        rect.y >= 40 &&
        rect.x + rect.width <= 650 &&
        rect.y + rect.height <= 510,
    );
    await p.keyboard.press("Escape");
    const store = fs.readFileSync(path.join(dir, "workspace.json"), "utf8");
    assert(!store.includes("這是暫存訊息"));
    assert(!store.includes("mock01"));
    assert(store.includes("秘密約定"));
    assert(
      !fs
        .readFileSync(path.join(dir, "credentials.bin"), "utf8")
        .includes("mock02"),
    );
    console.log("rotation, role isolation, temporary and storage passed");
    await size(1240, 810);
    await click("新對話");
    await p
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "sample.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("中文文件"),
      });
    await p.locator(".chips button").first().waitFor();
    await p
      .locator(".chips button")
      .first()
      .evaluate((b) => b.click());
    await p.locator("input[type=file]").first().setInputFiles("tests/home.png");
    await p.locator(".chips button").first().waitFor({ timeout: 45000 });
    console.log(
      "ocr",
      (await p.locator(".chips button").first().getAttribute("title")).slice(
        0,
        65,
      ),
    );
    await p
      .locator(".chips button")
      .first()
      .evaluate((b) => b.click());
    await click("我的工作區");
    await click("Pixel");
    await click("關閉");
    await snap("pixel");
    await p
      .locator(".model")
      .first()
      .evaluate((b) => b.click());
    await p.locator(".track input").press("Home");
    await p.locator(".track input").press("ArrowRight");
    await snap("effort-pixel");
    assert(
      await p.evaluate(() =>
        getComputedStyle(
          document.querySelector(".track i"),
        ).backgroundImage.includes(
          getComputedStyle(document.querySelector(".send")).backgroundColor,
        ),
      ),
    );
    await p.keyboard.press("Escape");
    await click("我的工作區");
    await click("玻璃櫻");
    await click("淺色");
    await click("關閉");
    await snap("sakura");
    await p
      .locator(".model")
      .first()
      .evaluate((b) => b.click());
    await snap("effort-sakura");
    assert(
      await p.evaluate(() =>
        getComputedStyle(
          document.querySelector(".track i"),
        ).backgroundImage.includes(
          getComputedStyle(document.querySelector(".send")).backgroundColor,
        ),
      ),
    );
    await p.keyboard.press("Escape");
    await click("新對話");
    await p.locator(".composer textarea").fill("語法上色");
    await p.locator(".composer textarea").press("Enter");
    const colored = p.locator("code.language-cpp");
    await colored.locator(".hljs-title").first().waitFor();
    assert.equal((await colored.textContent()).trimEnd(), cpp);
    const colors = await colored.evaluate((e) =>
      ["keyword", "title", "comment", "string", "number", "type"].map(
        (k) => getComputedStyle(e.querySelector(".hljs-" + k)).color,
      ),
    );
    assert.equal(new Set(colors).size, 6);
    await snap("syntax-light");
    await click("我的工作區");
    await click("深色");
    await click("原生外觀");
    await click("關閉");
    await snap("syntax-dark");
    assert.equal(errors.length, 0);
    console.log("PASS");
  } finally {
    await app.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
