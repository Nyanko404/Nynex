const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nynex-ui-"));
const http = require("node:http");
const server = http.createServer((req, res) => {
  let buf = "";
  req.on("data", (d) => (buf += d));
  req.on("end", () => {
    if (req.url.endsWith("/models"))
      return res.end(
        JSON.stringify({
          data: [
            ...Array.from({ length: 32 }, (_, i) => ({
              id: (i ? "sample" : "x".repeat(140)) + "-" + i,
            })),
            {
              id: "sample-model",
              architecture: { input_modalities: ["text", "image"] },
              supported_parameters: ["tools"],
            },
          ],
        }),
      );
    res.writeHead(404);
    res.end();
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
    for (const [name, model] of [
      ["服務甲", "sample-model"],
      ["服務乙", "b-example"],
    ]) {
      await click("模型與 API");
      await click("新增自訂 API");
      for (const [label, v] of [
        ["服務名稱", name],
        ["基底網址", url + "/" + model],
        ["預設模型 ID", model],
        ["加入 API Key", "mock01"],
      ])
        await p.getByLabel(label).fill(v);
      await click("儲存");
      await p.locator(".provider").filter({ hasText: name }).waitFor();
      await click("模型管理");
      await p
        .getByLabel("服務商", { exact: true })
        .selectOption({ label: name });
      await click("更新清單");
      await p.locator(".model-entry").nth(1).waitFor();
      await click("關閉");
    }
    for (const [w, h] of [
      [640, 480],
      [960, 640],
      [1280, 820],
    ]) {
      await size(w, h);
      await p.locator(".composer .model").first().click();
      if (await p.locator(".model-link").count())
        await p.locator(".model-link").click();
      const picker = p.locator(".model-picker"),
        choice = picker.locator("select");
      await choice.selectOption({ label: "服務甲" });
      const list = picker.locator(".models");
      const rows = list.locator("button[aria-pressed]");
      await picker.locator("input").fill("no-match");
      assert.equal(await rows.count(), 0);
      await choice.selectOption({ label: "服務乙" });
      assert.equal(await picker.locator("input").inputValue(), "");
      assert((await list.textContent()).includes("b-example"));
      assert(
        await list.evaluate((el) => {
          const [a, b] = [
            ...document.querySelectorAll(".picker-actions button"),
          ].map((x) => x.getBoundingClientRect());
          const t = document
            .querySelector(".picker-tools")
            .getBoundingClientRect().top;
          el.scrollTop = 500;
          return (
            el.scrollTop > 0 &&
            el.scrollWidth === el.clientWidth &&
            a.right + 9 < b.left &&
            a.top === b.top &&
            a.height === b.height &&
            t ===
              document.querySelector(".picker-tools").getBoundingClientRect()
                .top &&
            el.getBoundingClientRect().bottom <= innerHeight &&
            document.querySelector(".dialog header").getBoundingClientRect()
              .top >= 0
          );
        }),
      );
      await choice.selectOption({ label: "服務甲" });
      assert.equal(await list.evaluate((el) => el.scrollTop), 0);
      assert(!(await list.textContent()).includes("b-example"));
      assert(
        await list.evaluate((el) => {
          const inside = el.getBoundingClientRect();
          return [...el.querySelectorAll("button[aria-pressed]")].every((b) => {
            const name = b.querySelector(".model-name"),
              icons = b.querySelector(".signals"),
              mark = b.querySelector(".model-mark");
            return (
              name.scrollWidth <= name.clientWidth + 1 &&
              name.getBoundingClientRect().right + 4 <=
                icons.getBoundingClientRect().left &&
              icons.getBoundingClientRect().right <=
                mark.getBoundingClientRect().left &&
              mark.getBoundingClientRect().right <= inside.right
            );
          });
        }),
      );
      assert.equal(
        await picker.locator(".model-count").textContent(),
        (await rows.count()) +
          " 個 · 免費 " +
          (await list.locator(".tag-free").count()),
      );
      await snap("picker-" + w);
      await picker.locator("input").fill("sample-model");
      await list.locator("button").first().click();
      await picker.waitFor({ state: "hidden" });
      console.log("PASS", w, h);
    }
    // 暫存對話的模型切換應隨視窗結束清除。
    await size(1050, 720);
    const model = p.locator(".composer .model").first();
    assert.equal(await model.getAttribute("title"), "sample-model");
    await click("開啟暫存");
    await model.click();
    await p.locator(".model-link").click();
    await p.locator(".model-picker select").selectOption({ label: "服務乙" });
    await p
      .locator(".models button")
      .filter({ hasText: "b-example" })
      .first()
      .click();
    assert.equal(await model.getAttribute("title"), "b-example");
    await click("結束暫存");
    assert.equal(await model.getAttribute("title"), "sample-model");
    console.log("PASS temporary model isolation");
    // 逐頁測量窄視窗，內容允許上下捲動，文字和按鈕不可超出欄寬。
    await click("模型與 API");
    for (const width of [640, 900]) {
      await size(width, 510);
      const tabs = p.locator(".settings nav button");
      for (let i = 0; i < (await tabs.count()); i++) {
        await tabs.nth(i).click();
        await p.waitForTimeout(90);
        const result = await p.locator(".settings").evaluate((panel) => {
          const section = panel.querySelector("section");
          return [
            section.querySelector("h2").innerText,
            section.scrollWidth - section.clientWidth,
            [...panel.querySelectorAll("button,label,strong,h2")]
              .filter(
                (e) =>
                  e.clientWidth > 0 &&
                  (e.scrollWidth > e.clientWidth + 2 ||
                    e.scrollHeight > e.clientHeight + 2),
              )
              .map((e) => e.innerText.slice(0, 32)),
          ];
        });
        if (width === 640 && [1, 2, 6].includes(i)) await snap("audit-" + i);
        if (i === 1) {
          const visible = await p
            .locator(".model-entry")
            .first()
            .evaluate(
              (el) =>
                el.getBoundingClientRect().bottom <=
                el.closest(".settings").getBoundingClientRect().bottom,
            );
          assert(visible, "第一筆模型未完整顯示");
          await p.locator(".batch-toggle").click();
          await click("全選符合項目");
          assert.match(
            await p.locator(".batch-toggle").textContent(),
            /33 \/ 33/,
          );
          await click("清除選取");
          await p.locator(".batch-toggle").click();
          assert.equal(await p.locator("#batch-tools").count(), 0);
        }
        console.log(width, ...result);
        if (result[1] > 1 || result[2].length) errors.push(result);
      }
    }
    assert.equal(errors.length, 0);
  } finally {
    await app.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
