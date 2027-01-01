# Asterquire Studio · 星冊

[English](README.md) · **繁體中文** · [操作指南](docs/README.zh-TW.md) · [發行版本](https://github.com/r3xdj/asterquire-studio/releases) · [線上示範](https://asterquire.pages.dev/)

Asterquire Studio 是 [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire) 的專屬桌面編輯器，只能連接使用這套主題的網站。寫到一半，可以把照片拖進段落，在右邊試讀 Astro 頁面。幾篇散文寫完，還能挑出來編成一本書。網站文章和圖片都留在自己的網站目錄。

![寫作台](docs/guide/desk.png)

## 快速開始

從原始碼啟動 **v0.2.0-beta** 需要 Node.js 24.24.0 或更新的 24.x、npm、Git 和 GitHub CLI。先設定 Git 全域提交姓名和信箱，再用 `gh auth login` 登入。第一次啟動需要網路，完成驗證後保持同一帳號登入，暫時斷線仍可寫作。

[Windows x64 與 CachyOS Wayland 安裝](docs/README.zh-TW.md#安裝與首次啟動) · [Linux x64 套件](docs/README.zh-TW.md#linux-x64) · [Apple Silicon 安裝](docs/MACOS.md#繁體中文)

**Mac 首次開啟** · 請到[發行頁](https://github.com/r3xdj/asterquire-studio/releases)查看 arm64 DMG。完成[磁碟映像檔校驗](docs/MACOS.md#安裝與首次開啟)，請將 Studio 拖到「應用程式」，退出 DMG，再從「應用程式」打開。App 採臨時簽章，未經 Apple 公證。若 macOS 無法驗證開發者，請先確認來源與校驗碼，再到「系統設定 → 隱私權與安全性」按「強制打開」。若系統指出檔案已損壞或含惡意軟體，請停止安裝。

在新的工作目錄執行下列指令，建立示例站並啟動 Studio。PowerShell 可用 `npm.cmd`。想從**空白站**開始，在 `create.mjs` 那一行末尾加上 `--blank` 即可。

```sh
git clone https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
git checkout --detach d55eea8641ed0afa6f9b122e641380ac1007674c
node scripts/create.mjs ../my-site
cd ../my-site
npm ci --include=optional
cd ..
git clone https://github.com/r3xdj/asterquire-studio.git
cd asterquire-studio
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

連接前可切換繁體中文或 English。在「連接 Blog 專案」選 `my-site`，按「檢查」。核對路徑和專案指令，確認可信任後勾選「我信任這份專案，允許編輯檔案與執行專案指令」，按「進入工作室」。不勾選時可按「唯讀開啟」。

已有相容網站時，請從 `git clone https://github.com/r3xdj/asterquire-studio.git` 那一行開始。預覽用的網站相依套件另在網站目錄安裝。本版支援 Asterquire Theme 0.1.x 與 0.2.x，自 0.1.0-beta 起，主題與資料格式均為第 1 版。詳見[相容性表](docs/README.zh-TW.md#相容性更新與移除)。

## 寫第一篇文章

按 Ctrl+N，輸入標題，核對網址代稱，例如 `night-walk`。建立類型保留「草稿」。**「分類路徑」必填**，選一個分類，或在空白站直接輸入「筆記」，再按「建立草稿」。

拖進一張照片，輸入 `/` 插入區塊，用 `@` 引用另一篇文章。按 Ctrl+S 儲存，在右欄勾「含草稿」，按「啟動即時預覽」。想找其他操作可按 Ctrl+K。

![一邊寫草稿，一邊試讀](docs/guide/write.png)

到「文庫編輯室」挑幾篇文章編成文集，試著匯出 EPUB 或 PDF。示例站的「觀測站」則用虛構場景示範如何加入獨立 HTML 頁面。

**不想讓草稿進入 Git？** 可在[「Git 同步中心 → 本機草稿」](docs/README.zh-TW.md#本機草稿)寫下標題和 Markdown 正文，以明文存入網站目錄外的 Studio 本機資料夾。請另外備份。

## 調整網站

在「技能與領域」編輯自介，可選 58 款技能與工具圖示、34 款領域圖示，或換上自己的圖片。用視覺化網站設計器比較手機和桌面版。發布前記得在 `src/lib/services.json` 設定正式網址和子路徑。

![編輯網站設定](docs/guide/settings.png)

## 從草稿到上線

到[網站健康中心](docs/README.zh-TW.md#網站健康中心與發布預演)檢查失效連結、缺圖與 HTML 相容性。發布前可預演網址變動，也能替日後想再讀一次的文章設定複查日期。

按「發布草稿」，核對網址與時間，依序按「確認移動」和「確認發布」。文章與單篇圖片會移到本機文章區。執行「發布前檢查」。新站請先[在網站目錄建立 Git 版本庫](docs/README.zh-TW.md#git換機與發布)，再到 Git 同步中心核對差異，勾選要提交的檔案。推送可能觸發部署。正式站只發布 `dist/`。詳見 [Git 與部署指南](docs/README.zh-TW.md#git換機與發布)。

**需要在兩台電腦接續寫作？** 建議使用私人來源庫。在每台裝置分別開啟[「Git 同步中心 → 來源同步 → 檢查範圍」](docs/README.zh-TW.md#來源同步)，核對遠端差異後再快轉。Asterquire Cloud 的設定和看板另用獨立私人庫。

![逐項勾選要提交的檔案](docs/guide/git.png)

- **備份與復原**　新站預設忽略草稿、上鎖原稿與密碼檔，請另存備份。閱讀密碼無法保護原始檔或公開圖片。選用的 Asterquire Cloud 可同步指定偏好與計畫。想找回修改前的稿件，到「設定 → 版本紀錄」。[隱私與復原](docs/README.zh-TW.md#隱私與復原)
- **更新**　按左上角星芒查看 Studio 新版，安裝前核對來源。網站主題另在「升級與回退」預覽差異，也能從這裡回退至上次備份。[升級、回退與移除](docs/README.zh-TW.md#相容性更新與移除)
- **移除**　安裝版用系統解除安裝或原套件管理器。原始碼與 AppImage 版存檔退出後，只移除程式本身。請保留網站和工作室資料。

[完整操作指南](docs/README.zh-TW.md) · [F1 操作手冊](HANDBOOK.md) · [疑難排解](docs/README.zh-TW.md#疑難排解)

## 參與開發

送出 PR 前請跑 `npm run check` 和 `npm test`，詳見[測試指南](docs/README.zh-TW.md#開發測試與貢獻)。到 [Issues](https://github.com/r3xdj/asterquire-studio/issues) 回報問題時，請附上系統、版本與重現步驟，略去私人檔案及憑證。

由 [r3xdj](https://github.com/r3xdj) 與 OpenAI Codex 協作設計開發。[MIT 授權](LICENSE) · [製作與第三方授權](CREDITS.md)
