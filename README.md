# Asterquire Studio · 星冊

[繁體中文](#繁體中文) · [English](#english) · [操作手冊](HANDBOOK.md) · [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire) · [Releases](https://github.com/r3xdj/asterquire-studio/releases)

**v0.1.0-beta**　從一張靈感卡到一本書，在桌面上寫 Markdown、整理素材、試讀 Astro 網站，再決定何時發布。

Write Markdown, arrange images and chapters, and preview the Astro site on your desktop. You decide when to publish.

![寫作台上的作品與工具 · The writing desk and its tools](docs/guide/desk.png)

## 繁體中文

Studio 是 [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire) 的桌面編輯器。文章、圖片與設定都是你自己網站裡的檔案。即使移除 Studio，仍能用文字編輯器管理和建置網站。程式沒有串接 AI 服務。初次設定需要網路及 GitHub 帳號，完成驗證後可暫時離線寫作。Asterquire Cloud 可自由選用。

### 安裝與首次啟動

本頁以原始碼啟動為準。安裝包依平台分批提供，請以 [Studio 預發行版](https://github.com/r3xdj/asterquire-studio/releases) 實際列出的檔案為準。兩者都需安裝 Git、GitHub CLI（`gh`）與 npm。從原始碼啟動請使用 Node.js **24.x（建議 24.24.0）**。封裝版優先使用內附的 Node 24，另檢查系統版本。在終端機操作網站仍需系統 Node。

| 平台 | 準備方式 |
| --- | --- |
| Windows x64 | 安裝 [Node.js 24 與 npm](https://nodejs.org/en/download/archive/v24.24.0)，依序執行 `winget install --exact --id Git.Git` 與 `winget install --exact --id GitHub.cli`。重開終端機。PowerShell 可把下文的 `npm` 換成 `npm.cmd` |
| CachyOS x86_64 | 在已更新的系統執行 `sudo pacman -S --needed git github-cli nodejs-lts-krypton npm`，再於 Wayland 桌面以一般使用者執行 |
| macOS arm64 或 x64 | 僅供原始碼開發，仍待實機驗證。依 [macOS 指南](docs/MACOS.md) 執行 `brew install node@24 git gh`，再用 `export PATH="$(brew --prefix node@24)/bin:$PATH"`。安裝相依後先跑 `node scripts/check-macos.mjs` |

先檢查工具、提交身分及登入狀態。姓名和信箱會寫入 Git 歷史，建議使用 GitHub 已驗證的信箱或帳號設定中的 noreply 信箱。

```sh
node -v
npm -v
git --version
gh --version
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
```

只補缺少的設定。請先將下方 NAME 和 EMAIL 換成自己的資料。`--global` 會影響同一使用者的其他儲存庫。登入時按 GitHub CLI 引導完成瀏覽器授權。

```sh
git config --global user.name "NAME"
git config --global user.email "EMAIL"
gh auth login --hostname github.com
```

在可寫入的工作目錄下載兩份原始碼，記下最後顯示的 Studio 提交編號，日後可用來回退。主題固定在本版相容的提交。若已安裝桌面版，建立新站只需要以下的 Theme 下載與切換版本步驟。

```sh
git clone https://github.com/r3xdj/asterquire-studio.git
git clone https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
git checkout --detach 1331658cddbf6a77c6ff51799701ce71088a7b31
cd ../asterquire-studio
git rev-parse HEAD
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

下次在 `asterquire-studio` 執行 `npm start` 即可。啟動時缺少必要條件會停在引導頁。逐項看原因、複製適用的指令，完成後按「重試」。首次驗證必須連線。已設定的裝置若只是暫時斷線，請使用原帳號，保留本機登入狀態。

### 建立或連接網站

將三個目錄並排存放。`asterquire-studio` 是程式，`astro-theme-asterquire` 是主題來源，`my-site` 才是要寫作、備份和部署的專案。

1. 在連接頁展開「建立新站或更新主題」。選「示例站」試讀技術文章、系列與小說，或選「空白站」開始自己的作品。示例都是可編輯、可移除的普通內容。
2. 主題資料夾選含 `scripts/create.mjs` 的 `astro-theme-asterquire`，新站存放位置選其上層，新資料夾名稱填 `my-site`。核對完整目的地後按「建立至新資料夾」。只允許可信任的主題執行指令。目的地必須尚不存在。
3. 已有相容站可以直接從「連接 Blog 專案」瀏覽到含 `package.json`、`astro.config.mjs`、`src/` 及 `source/` 的站點根目錄，按「檢查」。建立新站後也請確認畫面上的路徑。未勾信任時唯讀。確認專案及指令來源後再授權編輯和執行，按「進入工作室」。
4. 如需預覽，另開終端機切到 **`my-site`**，執行 `npm ci --include=optional`。首次可從指南針開始引導。引導會操作目前工作區，建議先用示例站。按 F1 開啟[圖文手冊](HANDBOOK.md)，Ctrl+F 搜尋，Esc 離開。

也能略過前兩步，在主題根目錄用 `node scripts/create.mjs ../my-site` 建立示例站，或用 `node scripts/create.mjs ../my-site --blank` 建立空白站。選其中一個。建立成功後，網站不依賴旁邊的主題目錄。

**練習用副本**　安裝好網站相依後，在 Studio 原始碼目錄執行 `npm run practice -- --name first "../my-site"`。下次用 `npm run practice -- --name first` 接續。副本存於家目錄的 `Asterquire Practice`，略過草稿及上鎖區，停用遠端與 Cloud。副本可能仍有私人素材，請妥善保管。

### 從第一篇草稿到正式預覽

![文章編輯、素材與預覽 · Editing a post with media and preview](docs/guide/write.png)

1. 用 Ctrl+N 建立草稿，填入標題與容易記住的網址代稱。正文輸入 `/` 選表格、公式或定理等區塊，`@` 插入文章引用。Ctrl+K 搜尋操作，Ctrl+Shift+Enter 切換專注模式。
2. 將圖片拖進素材列，再從縮圖拖到段落。可裁切、分資料夾、貼圖或匯入網址。全站共用圖和單篇素材分開管理。Ctrl+Z 能撤銷文中引用，已匯入的檔案仍在。移動或改名時先核對引用清單，外站及動態路徑要自行檢查。
3. Ctrl+S 存本篇，Ctrl+Shift+S 儲存全部。在右欄勾「含草稿」，按「啟動即時預覽」。若看不到右欄，按 Ctrl+Shift+E。寫作預覽適合反覆改字，完整預覽會先建置，可驗證 Pagefind 全站搜尋。作者預覽可能顯示未公開內容，請勿轉發連接埠。
4. 準備好才按「發布草稿」，將文章和單篇素材移到本機文章區。關閉「含草稿」，用「發布前檢查」核對網址、圖片、搜尋、訂閱與上鎖頁。也能在網站目錄依序執行以下指令，開啟終端機列出的網址。按 Ctrl+C 停止。

```sh
npm run check
npm run build
npm run preview
```

### 管理作品和網站

| 想做的事 | 入口與做法 |
| --- | --- |
| 留下靈感 | Ctrl+Shift+L 加入私人寫作計畫，可設定期限和字數目標。Ctrl+Shift+J 的便利貼屬於網站內容，請注意公開範圍 |
| 組織長篇作品 | 用星圖找關聯文章、預訂系列篇序，在文庫把同一篇收進多本文集，管理小說章節，匯出 PDF 或 EPUB |
| 整理站內資料 | 編輯分類、標籤、友站、專案、碎片、獨立頁和自介。批次處理前先預覽受影響檔案 |
| 製作個人徽章 | 寫作台選「技能與領域」。可用 58 款技能與工具、34 款領域圖示，改名、調色、用文字或 emoji，也可選站內圖片。拖曳或 Alt+左右鍵排序，套用後儲存 `source/about/index.md`。圖片位於 `source/img/`，記得一併提交 |
| 調整外觀 | 「網站設定 → 視覺化網站設計器」檢視手機、桌面與日夜配色。先比較變更，套用後再存檔。個人的寫作字體、版面與自動儲存另在工作室設定調整 |

「設定 → 介面語言」只改 Studio。網站語言在 `src/lib/site.json`，品牌和導覽在 `presentation.json` 與 `navigation.json`，正式網址、子路徑與選用服務請依[主題設定指南](https://github.com/r3xdj/astro-theme-asterquire/blob/main/CONFIGURATION.md) 核對 `services.json` 等檔案。預設未設定的外部服務維持停用。使用 `assets/custom.css` 保存個人樣式，避免直接改主題核心。

### Git、換機與發布

- 新站不會自動建立 Git 庫。**只在全新網站根目錄**執行 `git init -b main`。若需遠端，建立自己的空白私人儲存庫，再執行 `git remote add origin YOUR_PRIVATE_URL`，以不含密碼或權杖的實際網址替換最後一項。勿使用 Studio 或 Theme 的遠端。已有 Git 庫請先確認根目錄、分支和 `git remote -v`。
- 在「Git 同步中心」檢視差異，逐項勾選需要的內容、設定、圖片、新站執行檔及舊檔刪除，填訊息並確認 Commit。新站首次提交也要包含建置用程式、鎖檔及 `theme.lock.json`。本機提交不會自動推送。
- 協作時先儲存並處理本機變動。工作樹乾淨後 Fetch，核對遠端再 Pull --rebase。遇到衝突先比較並合併，暫存已解決的檔案後繼續，或中止 rebase。請勿以強制推送重試。
- gh 登入、Git 實際的 SSH 金鑰或 HTTPS 憑證、讀取權、寫入權和分支規則各自獨立。核對 fetch 與 push 網址、帳號和待送提交。需 PR 時走分支審查。只有伺服器接受實際推送，才能確認分支已更新。
- 按 Push 可能觸發正式部署。若採 [Cloudflare Pages](https://github.com/r3xdj/astro-theme-asterquire/blob/main/docs/deploy.md)，只部署網站的 `dist/`。推送後另查部署結果與公開網址。

**Asterquire Cloud**　可在「設定」用另一個由你管理的私人 GitHub 儲存庫，透過 SSH 配對各裝置的工作區。首次使用空庫，之後連到同一設定庫。逐項選擇偏好、釘選、已核准範本與計畫。完整看板會傳送標題與備忘，私人卡片先勾「只留本機」。曾送出的內容可能留在 Git 歷史。離線時先存本機，重連後可自動補送或按「立即同步」，檢查最後成功版本和待送數。網站原稿與照片另用 Git 和備份轉移。

### 隱私與復原

- 新站預設忽略 `source/_drafts/`、`source/_protected/` 與密碼表。被忽略的檔案不會隨新提交、換機或遠端建置傳送。既有 Git 歷史不受忽略規則保護。將原稿、素材和密碼表另作加密備份。
- 本機上鎖原稿和密碼表仍可讀取。靜態閱讀鎖會留下可見的中繼資料與可離線猜密碼的密文，無法保護公開圖片、過去部署或原始碼。請勿放置機密。直接引用外圖時讀者會連向外站，請確認權利和隱私。
- 磁碟和分頁都改過時，點「檔案已變動」進行合併，或保留兩份。需找回刪除或覆寫的內容，到「設定 → 版本紀錄」預覽自動版本、本機副本與回收桶。可只載入一篇為未存稿。整筆還原可能影響多個檔案。
- 換機、更新或移除前先完成儲存並退出。分別備份整份站點（含隱藏檔和未推送提交）與 Studio 本機資料目錄，保留 `recovery.key`、歷程和未存稿。設定匯出不含完整原稿或版本。能讀取整份資料目錄的人也可能讀取復原內容。

### 相容性、更新與移除

| Studio 0.1.0-beta | 相容條件 |
| --- | --- |
| 主題版本 | `package.json` 的 `asterquire.version` 自 `0.1.0-beta` 起，低於 `0.2.0-0` |
| 主題與資料格式 | `asterquire.theme` 和 `asterquire.format` 均為 `1`，且必要檔案及 `src/content.config.ts` 相符 |
| 能力宣告 | `articles`、`library`、`designer`、`site`、`services`、`theme-updates`、`profile-icons` |

**更新網站主題**　先保留獨立備份。重開 Studio 並檢查既有站，選「建立新站或更新主題 → 升級與回退」。選擇已固定到新版提交的乾淨主題副本，按「預覽差異」，核對提交、設定及增刪項目。將自訂內容移至覆寫區，先解決衝突再「建立備份並在本機套用」。需要回退時按「回退至上次備份」，或關閉 Studio 後在站內執行 `node scripts/theme.mjs rollback`。只用最近一次備份，若檔案已修改會停止覆寫。完成後重新安裝相依、檢查、建置並預覽，再自行決定是否提交。

**更新 Studio**　按左上角星芒看版本與發行說明，或按「立即檢查更新」。啟動後會在背景查詢 GitHub Releases，Beta 也會檢查更新的預發行版，可延後一天或略過。不同平台可能分批上架。

- Windows x64 NSIS 和 Linux x64 AppImage 可選擇自動下載有 GitHub SHA-256 摘要的相符檔案。Studio 只會驗證和快取。同站雜湊無法獨立驗證發行者，因此要自行確認來源、儲存、退出並手動安裝。pacman、deb 和 rpm 由原套件管理器更新與移除。
- 原始碼升級或回退請在新目錄下載 Studio，於安裝相依前執行 `git checkout --detach COMMIT`，將 COMMIT 換成核對過的提交。安裝版回退使用先前可信任的相容版本。舊版若讀不懂新格式，保留新資料，另用升級前的資料副本。
- 移除 Windows 安裝版用系統的「已安裝的應用程式」。AppImage 或原始碼版退出後只移除自己的檔案或程式目錄。網站、工作室資料、練習副本與私人遠端需另外管理。

### 疑難排解

| 情況 | 先檢查 |
| --- | --- |
| 啟動檢查未過 | 在同一終端機重跑版本和登入檢查，檢查 PATH、使用者資料目錄權限與系統 Node 版本。安裝工具後重啟 Studio |
| Electron 無法啟動 | 核對架構與下載連線，在 Studio 重跑 `npm ci --include=optional` 與 `node node_modules/electron/install.js` |
| 無法連接專案 | 選到站點根目錄，對照上方相容表。在副本套用正確主題或遷移內容，切勿只改版本號 |
| 預覽過舊或搜尋空白 | 確認網站相依已安裝，檢查最近一次成功時間，停止並重開完整預覽。發布前從站點目錄單獨建置 |
| 換機後找不到原稿 | 先在原裝置確認是否已存、已提交與已推送，再查忽略規則、版本紀錄及獨立備份 |
| 更新失敗 | 限流、斷線或尚無平台檔案時稍後重試。損毀或無法確認來源的檔案請勿執行 |

### 開發、測試與貢獻

使用上方兩份原始碼。另在固定提交的 Theme 目錄執行 `npm ci --include=optional`。回到 Studio 根目錄，在 PowerShell 設 `$env:ASTERQUIRE_THEME = (Resolve-Path ../astro-theme-asterquire).Path`，或在 Bash 設 `export ASTERQUIRE_THEME="$(cd ../astro-theme-asterquire && pwd)"`。

```sh
git config core.hooksPath .githooks
npm run check
npm test
npm run test:sync
npm run test:preview
npm run test:desktop
node tests/profile-badges.cjs
npm run pack
node scripts/public-check.mjs --history --clean
```

桌面測試需圖形環境。無螢幕的 Linux 可在兩條桌面指令前分別加 `xvfb-run -a`。`npm run pack` 用於 Windows 或 Linux x64 本機封裝檢查。歷史檢查需完整 clone 和乾淨工作樹。測試資料請在系統暫存目錄即時產生並清理，僅提交測試程式及斷言。

歡迎到 [Issues](https://github.com/r3xdj/asterquire-studio/issues) 提供系統架構、版本、最小重現步驟與預期行為，或送出範圍明確、附測試與文件的 PR。請勿附上私人原稿、完整記錄、憑證、工作區或測試產物。

由 [r3xdj](https://github.com/r3xdj) 與 OpenAI Codex 協作企劃、設計、實作、測試及撰寫文件。原創程式與原創圖文採 [MIT](LICENSE)，重散布請保留版權與授權聲明。你的文章和圖片由各自權利人決定授權。Electron、CodeMirror、Lucide、Simple Icons、Font Awesome Free 等依各自條款使用，詳見 [CREDITS](CREDITS.md)。

---

## English

Asterquire Studio is a desktop editor for [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire). Draft a technical note, arrange a novel into chapters or build a personal site. Your Markdown, images and settings live in your own Astro project. You can still edit and build it after removing Studio. There is no AI service in the application.

**First launch requires internet access and a GitHub account**, even for a local site. Once verified, you can write through a temporary outage. Asterquire Cloud is optional.

### Install and start

These steps run Studio from source. Check [Releases](https://github.com/r3xdj/asterquire-studio/releases) for available packages. Platforms may ship at different times. All installations need Git, GitHub CLI (`gh`) and npm. For source builds use Node.js **24.x (24.24.0 recommended)**. Desktop packages prefer the bundled Node 24 runtime and check the system version separately. Site commands in a terminal still rely on system Node.

| Platform | Setup |
| --- | --- |
| Windows x64 | Install [Node.js 24 with npm](https://nodejs.org/en/download/archive/v24.24.0). Run `winget install --exact --id Git.Git` and `winget install --exact --id GitHub.cli`. Open a new terminal. In PowerShell, use `npm.cmd` in place of `npm` if necessary |
| CachyOS x86_64 | On an up-to-date system, run `sudo pacman -S --needed git github-cli nodejs-lts-krypton npm`. Start Studio as a regular user in a Wayland session |
| macOS arm64 or x64 | Development from source only. Native behavior still needs verification. Follow the [macOS guide](docs/MACOS.md). Run `brew install node@24 git gh` and `export PATH="$(brew --prefix node@24)/bin:$PATH"`. Run `node scripts/check-macos.mjs` after installing Studio dependencies |

Check the tools, your commit identity and your GitHub session.

```sh
node -v
npm -v
git --version
gh --version
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
```

Run only the commands you need below. Replace NAME and EMAIL with the name and verified or GitHub noreply address you want recorded in commit history. Global settings affect other repositories under the same user account. Follow the CLI prompts to sign in through a browser.

```sh
git config --global user.name "NAME"
git config --global user.email "EMAIL"
gh auth login --hostname github.com
```

Choose a writable parent folder. Clone Studio and the matching Theme separately. Record the Studio commit printed by `git rev-parse HEAD` for rollback. If you already have the desktop app, only the Theme clone and checkout are needed to create a new site.

```sh
git clone https://github.com/r3xdj/asterquire-studio.git
git clone https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
git checkout --detach 1331658cddbf6a77c6ff51799701ce71088a7b31
cd ../asterquire-studio
git rev-parse HEAD
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

Run `npm start` in `asterquire-studio` on subsequent visits. If startup stops at the setup screen, switch to English, check each reason, copy the suggested commands as needed and retry. During temporary outages keep using the account previously verified on this device.

### Create or connect a site

Keep three sibling folders. `asterquire-studio` holds the application, `astro-theme-asterquire` holds the starter and `my-site` is your own project. Back up and deploy from that third folder.

1. Expand **Create a site or update a theme** (建立新站或更新主題). Choose **Example site** (示例站) for removable sample articles, series and fiction, or **Blank site** (空白站) for an empty project.
2. For **Theme folder** choose `astro-theme-asterquire` containing `scripts/create.mjs`. Choose its parent as the destination parent. Enter `my-site` as the new folder name. Check the full destination, choose **Create in a new folder** (建立至新資料夾) and confirm only if you trust the scripts. The destination must be new.
3. To connect an existing compatible project, go straight to **Connect a Blog** (連接 Blog 專案). Browse to the site root containing `package.json`, `astro.config.mjs`, `src/` and `source/`. Choose **Inspect** (檢查). For either workflow, verify the site path before continuing. Leave trust unchecked for read-only access. Grant permission to edit files and run scripts only for trusted projects. Click **Enter Studio** (進入工作室).
4. Switch the interface via **Settings → Interface language** (設定 → 介面語言) if needed. Open another terminal in **`my-site`** and run `npm ci --include=optional` to enable site previews. Try the compass tour on the example site first. It operates on real files. F1 opens the [illustrated handbook](HANDBOOK.md) in Traditional Chinese. Use Ctrl+F to search and Esc to leave.

Prefer the command line? Run either `node scripts/create.mjs ../my-site` for the example site or `node scripts/create.mjs ../my-site --blank` for a blank one in the pinned Theme checkout. Continue at step 3. The generated project builds independently of that checkout.

**Practice on a copy** by running `npm run practice -- --name first "../my-site"` in the Studio source folder after installing your site's dependencies. Reopen with `npm run practice -- --name first`. Copies persist under `Asterquire Practice` in your home folder. Practice skips drafts and protected articles and disables remotes and Cloud. The copy may still contain private media.

### Write, preview and publish your first post

1. Press Ctrl+N for a draft. Give it a title and a short URL slug. Type `/` in the editor to insert blocks such as tables, equations and theorems, or `@` to reference another post. Ctrl+K finds commands and Ctrl+Shift+Enter toggles focus.
2. Drop images into the media strip, then drag a thumbnail to a paragraph. Paste or crop images, import a URL and arrange shared or per-post assets in folders. Ctrl+Z removes the inserted Markdown reference. An imported file stays on disk. Review references before moving or renaming assets, including external and dynamically generated links.
3. Save with Ctrl+S or save all with Ctrl+Shift+S. In the preview pane, include drafts and start live preview. Press Ctrl+Shift+E if the pane is hidden. Use writing preview for fast edits and full preview for a build with Pagefind search. Keep author previews local. Port forwarding could expose unpublished work.
4. When ready, publish the draft (發布草稿) to move it and its media to the local articles folder. Turn off draft previews. Run **Preflight** to review the production pages, URLs, images, feeds, search and reader locks. You can also run these commands in the site folder. Open the URL the terminal prints and press Ctrl+C to stop.

```sh
npm run check
npm run build
npm run preview
```

### Explore the workspace

![網站與編輯器設定 · Site and editor settings](docs/guide/settings.png)

| Task | Where to start |
| --- | --- |
| Capture an idea | Use Ctrl+Shift+L for the writing board, deadlines and goals. Ctrl+Shift+J opens sticky notes that belong to your website. Check visibility before posting |
| Organize long works | Explore linked articles in the map, reserve a place in a series, reuse a work in multiple collections, edit novel chapters and export PDF or EPUB |
| Manage site content | Edit categories, tags, fragments, links, projects, standalone pages and your bio. Review affected files before a batch operation |
| Show your skills | Open **Skills & interests** from the desk. Choose from 58 skill and tool icons and 34 field icons. Change names and colors or use text, emoji or a site image. Drag or press Alt+Left/Right to reorder. Apply and save `source/about/index.md`. Include any new image under `source/img/` in the same commit |
| Customize your site | Open the visual designer in site settings. Compare desktop and phone layouts in light and dark modes. Review, apply and save. Your writing fonts, layout and autosave preferences live separately in Studio settings |

Set the reader language in `src/lib/site.json`. Review branding in `presentation.json` and menus in `navigation.json` in the same folder. Set `siteUrl` and `base` in `services.json` before publishing. Optional external services stay off until configured. Keep custom styles in `assets/custom.css`. See the [configuration guide](https://github.com/r3xdj/astro-theme-asterquire/blob/main/CONFIGURATION.md) for details.

### Git, deployment and switching devices

![逐項檢視變更再提交 · Reviewing individual changes in Git](docs/guide/git.png)

- The starter leaves Git setup to you. **Only in a new site root**, run `git init -b main`. For a remote, create an empty private repository of your own and run `git remote add origin YOUR_PRIVATE_URL` with the actual credential-free URL. Never point the site at the Studio or Theme remote. For existing repositories, check the root, branch and `git remote -v` first.
- Open the Git panel. Review the diff, select the intended files, include media and related deletions, enter a message and confirm the commit. The initial site commit should include the build scripts, package and lock files, site source and `theme.lock.json`. Commits stay local until you push.
- Before pulling, save your work and deal with local changes. With a clean tree, fetch, review incoming changes and use **Pull --rebase**. If there are conflicts, compare both sides, merge, stage the resolved files and continue the rebase, or abort it. Avoid force pushing to retry a failed push.
- Check the account, fetch and push URLs, and outgoing commits. GitHub CLI login, Git's SSH key or HTTPS credentials, read access, write access and branch rules are separate checks. Use a pull request when required. Only a real push accepted by the server confirms a remote branch update.
- Pushing can trigger production deployment. For [Cloudflare Pages](https://github.com/r3xdj/astro-theme-asterquire/blob/main/docs/deploy.md), publish only the site's `dist/` folder. Check the deployment result and the live site separately.

**Asterquire Cloud** can sync selected preferences, pins, approved templates and plans. In Settings pair each workspace on each device with a separate private GitHub repository you administer, using SSH. Start with an empty repository, then reuse it on the other device. Full board sync includes titles and notes. Mark private cards local-only before pairing. Old values can remain in Git history. Work locally offline, then let automatic retries run or sync manually. Check both the last confirmed version and the pending count. Move the actual site and media separately using Git and backups.

### Privacy and recovery

- Fresh sites ignore `source/_drafts/`, `source/_protected/` and the password file. Ignored files stay out of new commits and remote builds. Ignore rules cannot erase tracked history. Keep separate encrypted backups of originals, media and passwords.
- Local protected originals and password files remain readable. Static reader locks expose metadata and ciphertext that permits offline password guessing. Public images, past deployments and source files remain outside that protection. Keep secrets out of the site. Remote image links cause browsers to contact third parties. Check usage rights and privacy.
- When a file changes both on disk and in a tab, review the conflict and merge or keep both versions. In **Settings → History**, preview autosaves, local copies and trash. Load a single earlier document as an unsaved tab to compare it. Restoring a whole operation can affect multiple files.
- Before migration, updates or removal, save and quit. Back up the full site including hidden files and unpushed commits, plus the complete Studio data directory including `recovery.key`, history and unsaved buffers. A settings export omits the full work and history. Protect access to the backups as carefully as the originals.

### Compatibility, updates and removal

| Studio 0.1.0-beta | Project requirement |
| --- | --- |
| Theme version | `asterquire.version` in `package.json` from `0.1.0-beta` up to but excluding `0.2.0-0` |
| Protocol and content | `asterquire.theme` and `asterquire.format` both `1` with matching required files and `src/content.config.ts` |
| Capabilities | `articles`, `library`, `designer`, `site`, `services`, `theme-updates`, `profile-icons` |

**Theme upgrades** are independent of Studio. Make a separate backup. Restart Studio, inspect the existing site and choose **Create a site or update a theme → Update or restore**. Point to a clean checkout pinned to the new revision. Click **Review changes**. Check the commit, settings and file lists. Move custom work into overrides and resolve conflicts before **Back up and apply locally**. Use **Restore last backup** to undo the most recent upgrade, or quit Studio and run `node scripts/theme.mjs rollback` in the site. Restoration stops on conflicting edits. Reinstall site dependencies, check, build and preview before committing.

**Studio updates** appear under the star at the top left. View the installed version and release notes or check for updates now. Studio checks GitHub Releases in the background. Beta builds include newer prereleases. Remind yourself tomorrow or skip a version.

- Windows x64 NSIS and Linux x64 AppImage installations can opt into downloads of matching assets with GitHub SHA-256 digests. Studio verifies and caches the file only. A digest from the same host cannot independently establish publisher identity. Verify the source and publisher, save, quit and install manually. Use the original package manager for pacman, deb or rpm updates and removal.
- To upgrade or roll back a source installation, clone Studio in a fresh folder, run `git checkout --detach COMMIT` with a verified revision and repeat dependency installation. For packages, use a trusted compatible earlier build. If the older app cannot read newer formats, preserve current data and use a separate copy of the pre-upgrade backup.
- Remove NSIS installations via Windows Installed apps. For AppImage or source, quit and remove only the application file or checkout. Manage site folders, Studio data, practice copies and private remotes separately.

### Troubleshooting

| Symptom | What to try |
| --- | --- |
| Setup screen persists | Repeat the version and sign-in checks from the same terminal. Check PATH, profile write access and system Node. Relaunch after installing tools |
| Electron fails to start | Check CPU architecture and download connectivity, then rerun `npm ci --include=optional` and `node node_modules/electron/install.js` in Studio |
| Project rejected | Select the actual site root. Check the compatibility table. Upgrade or migrate on a copy. Changing a version number alone is unsafe |
| Preview stale or search missing | Install site dependencies, check the last successful build time and restart full preview. Run a separate site build before publishing |
| Work missing on another device | Check the original device for unsaved tabs, unpushed commits, ignored files, local history and independent backups |
| Update unavailable | Wait for rate limits, connectivity or the platform asset. Never run a damaged or unverifiable download |

### Development, tests and contributions

Use both checkouts above. Run `npm ci --include=optional` in the pinned Theme checkout as well. From the Studio root set `$env:ASTERQUIRE_THEME = (Resolve-Path ../astro-theme-asterquire).Path` in PowerShell or `export ASTERQUIRE_THEME="$(cd ../astro-theme-asterquire && pwd)"` in Bash.

```sh
git config core.hooksPath .githooks
npm run check
npm test
npm run test:sync
npm run test:preview
npm run test:desktop
node tests/profile-badges.cjs
npm run pack
node scripts/public-check.mjs --history --clean
```

Desktop tests need a graphical session. On headless Linux prefix each of the two desktop commands with `xvfb-run -a`. The unpacked packaging check targets Windows and Linux x64. Run the history check in a full clone with a clean worktree. Generate disposable test inputs in the system temporary directory and clean up afterwards. Commit only the test code and assertions.

Open an [issue](https://github.com/r3xdj/asterquire-studio/issues) with platform, architecture, versions, minimal steps and expected behavior. Focused pull requests with tests and documentation are welcome. Leave out personal work, credentials, raw logs, workspaces and test artifacts.

Product direction and design by [r3xdj](https://github.com/r3xdj) with OpenAI Codex. Codex assisted with implementation, design, tests and documentation. Original code and artwork use the [MIT license](LICENSE). Keep the copyright and license notices when redistributing. Your own writing and images remain yours. See [CREDITS](CREDITS.md) for Electron, CodeMirror, Lucide, Simple Icons, Font Awesome Free and other third-party terms.
