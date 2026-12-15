// 選用測試：查詢已安裝的 CLI，只列模型，不生成訊息。
const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nynex-cli-ui-"));
  const app = await _electron.launch({
    executablePath: require("electron"),
    args: ["."],
    env: { ...process.env, NYNEX_TEST_DIR: dir },
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(35000);
    await page.locator(".composer .model").first().waitFor();
    for (const key of ["codex", "copilot"])
      await page.evaluate(async (key) => {
        const api = window.desktop.invoke;
        const file = await api("cliPath", { key, action: "detect" });
        if (!file) throw Error(key);
        await api("cliPath", { key, action: "save", file });
      }, key);
    await page.reload();
    const btn = page.locator(".composer .model").first();
    await btn.click();
    for (const key of ["codex", "copilot"]) {
      await page.locator(".model-picker select").selectOption("cli-" + key);
      await page.locator(".picker-filter button.refresh:enabled").waitFor();
      const ids = await page
        .locator(".models button[aria-pressed]")
        .allTextContents();
      assert(ids.length > 1, key + " empty");
      assert.equal(
        await page.locator(".model-count").textContent(),
        (ids.length - 1) + " 個 · 免費 " + (await page.locator(".models .tag-free").count()),
      );
      console.log(key, ids.length - 1, ids[1]);
      await page.waitForTimeout(320);
      const screenshot = await app.evaluate(async ({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0];
        const rect = await win.webContents.executeJavaScript(
          "JSON.stringify(document.querySelector('.dialog').getBoundingClientRect())",
        );
        const { x, y, width, height } = JSON.parse(rect);
        return (
          await win.webContents.capturePage(
            {
              x: Math.floor(x),
              y: Math.floor(y),
              width: Math.ceil(width),
              height: Math.ceil(height),
            },
            { stayHidden: true, stayAwake: true },
          )
        )
          .toPNG()
          .toString("base64");
      });
      fs.writeFileSync(
        "tests/cli-" + key + ".png",
        Buffer.from(screenshot, "base64"),
      );
      await page.locator(".models button[aria-pressed]").nth(1).click();
      assert.equal(await btn.getAttribute("title"), ids[1]);
      await btn.click();
    }
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
