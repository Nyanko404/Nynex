# Nynex_v1.1.5

繁體中文 AI 對話與角色扮演用戶端，支援 Windows x64 和 Android 8 以上。需自行提供模型供應商 API Key，手機不執行本地語言模型。

[下載安裝檔及 SHA-256 校驗碼](https://github.com/Nyanko404/Nynex/releases/latest)

|檔案|適用情境|
|---|---|
|Nynex_v1.1.5_Windows_x64_Setup.exe|Windows x64 安裝程式，未簽署 Authenticode|
|Nynex_v1.1.5_Share_Universal.apk|Android 新安裝、分享，套件 ai.nynex.mobile.share|
|Nynex_v1.1.5_Original.apk|原版使用者更新，套件 ai.nynex.mobile，沿用舊版測試簽章|

兩個 APK 都是完整安裝包，資料分開。更新前請先備份。相同套件須有相同簽章且裝置上的版本碼不得高於 40。自行建置時請使用自己的簽署金鑰。

## 模型選單

先在上方選供應商，再搜尋或捲動該服務的模型。選定模型才會套用，關閉選單會保留原本設定。

## 模型批量管理

在「模型管理」先搜尋或篩選，再勾選模型。可全選符合項目、反選、清除選取、批量隱藏、批量顯示或測試。全選包含未展開的項目。測試預設只送文字，可加選視覺、工具和思考。每項會呼叫供應商，遇到授權、餘額或限流問題會中止。隱藏不會刪除供應商或重設已選模型。

## CLI 使用方式

Windows 在「設定 → CLI 連接」選擇本機 opencode.exe、copilot.exe 或 codex.exe，儲存後可從模型選單使用已登入的帳號。自動偵測不代表已登入。從模型選單選擇本機 CLI 後會載入目錄。若只列出 auto，代表該次 CLI 沒有列出其他模型。可在搜尋框輸入完整 ID 手動指定，實際使用仍依帳號權限。

Windows 也可在「自訂 CLI」新增其他 CLI，並使用思考等級、只看免費與批量隱藏。CLI 仍需網路、雲端帳號及可用額度，僅接收文字。

Android 自 v1.1.5 起不再內建 CLI，更新後會自動移除舊版的 CLI 設定與檔案。

## 開始使用

1. 在設定的模型與 API 頁面加入供應商和金鑰，選擇模型。能力測試會發出請求，可能消耗額度。
2. 選擇一般對話或角色。對話各自保留記憶，切換金鑰不會改變記憶歸屬。暫存對話不寫入歷史與記憶。
3. 一般對話點輸入區的用量圖示，查看上下文百分比、字元預算及 Token 估計。程式碼支援語法上色，另支援 Markdown 表格、靜態 SVG、圖表及附件。

## 手動壓縮

一般對話中，點輸入框的用量圖示即可使用「手動壓縮」。其他入口如下。

- Windows 開啟右上角「對話資訊」→「對話摘要」→「立即壓縮」。需啟用記憶並選好模型。
- Android 點「＋」→「更多工具」→「壓縮上下文」→「立即壓縮」。至少完成兩輪對話，使用最近回覆的模型。
- 即使自動壓縮停用，仍可主動整理。摘要會消耗 API 額度，清除摘要會保留原始對話。

## 自動壓縮

百分比以本機預算估算，無法代表供應商的精確 Token 上限。圖片、回覆及搜尋內容可能額外佔用額度。系統預設啟用自動壓縮，可在設定調整或停用。摘要會額外呼叫模型，可能省略細節，原文留在對話內。重要資訊建議固定在該對話的記憶中。

- Windows 預設 85%，送出前檢查，保留近期訊息。
- Android 預設 90%，回覆完成後檢查字數和訊息數，保留最新一輪。
- 需要有可整理的舊對話。單一超長輸入仍可能被節錄。暫存對話不會產生持久摘要。

## 隱私

雲端模型供應商可接收送出的訊息、圖片與附件內容。搜尋與 MCP 會將相關資料送至所選服務。請只連接可信任的服務。Android 設定與金鑰置於應用程式私有 SharedPreferences，未另外加密。Windows 使用 Electron safeStorage 儲存金鑰。請勿公開本機資料或簽章金鑰。

## 從原始碼建置

Windows 請安裝 Node.js 與 npm，在 PowerShell 執行

```powershell
cd windows
npm.cmd ci
npm.cmd test
npm.cmd run build
node tests/smoke.cjs
npm.cmd run pack
```

安裝檔輸出於 windows/release。開發啟動可執行 npm.cmd start。

Android 請準備 JDK 17、Gradle 7.6.4、Android SDK 35 與 Build Tools 35.0.0，設定 ANDROID_HOME。在 android/share 或 android/original 個別執行

```powershell
gradle :app:assembleRelease :app:lintRelease
```

輸出位於 app/build/outputs/apk/release。分享版需自行使用 apksigner 簽署。原版預設使用開發環境的 debug 金鑰。tools 下提供回歸測試原始碼，ScreenTest 需另設 Robolectric 測試環境，未整合進 Gradle 建置。

## 貢獻者

- [Nyanko404](https://github.com/Nyanko404)：作者與維護者
- [Claude](https://claude.com/claude-code)（Anthropic）：v1.1.5 的 CLI 修正、CLI 思考與模型管理、自訂 CLI、模型選單改版與 Android CLI 移除

## 授權

Nynex 自有原始碼採 [GPL-3.0-only](LICENSE)。第三方元件沿用各自授權，詳見 [第三方說明](THIRD_PARTY.md)。
