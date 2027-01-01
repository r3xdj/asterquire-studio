# Asterquire Studio · 星冊

[English](README.md) · **繁體中文** · [下載與安裝](#下載與安裝) · [操作指南](docs/README.zh-TW.md) · [發行版本](https://github.com/r3xdj/asterquire-studio/releases) · [線上示範](https://asterquire.pages.dev/)

Asterquire Studio 是 [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire) 的專屬桌面編輯器，只能連接使用這套主題的網站。寫到一半，可以把照片拖進段落，在右邊試讀 Astro 頁面。幾篇散文寫完，還能挑出來編成一本書。網站文章和圖片都留在自己的網站目錄。

![寫作台](docs/guide/desk.png)

## 下載與安裝

**[v0.3.2-beta](https://github.com/r3xdj/asterquire-studio/releases/tag/v0.3.2-beta)** · 選一個安裝檔，在下載目錄先[核對檔案](#核對檔案)，再依下表安裝。已安裝 Studio 的使用者可直接前往[首次設定](#首次設定)或[建立或連接網站](#建立或連接網站)。

| 系統 | 下載 | 安裝與啟動 |
| --- | --- | --- |
| Windows x64 | [Setup.exe](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-windows-x64-setup.exe) | 雙擊安裝檔，依指示完成安裝，再從開始功能表開啟 Studio。 |
| macOS · Apple 晶片 | [DMG](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-macos-arm64.dmg) | 打開 DMG，將 Studio 拖入「應用程式」，退出映像檔後從「應用程式」啟動。 |
| Arch / CachyOS | [pkg.tar.zst](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.pkg.tar.zst) | `sudo pacman -U ./Asterquire-Studio-0.3.2-beta-linux-x64.pkg.tar.zst` |
| Debian / Ubuntu | [DEB](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.deb) | `sudo apt install ./Asterquire-Studio-0.3.2-beta-linux-x64.deb` |
| Fedora | [RPM](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.rpm) | `sudo dnf install ./Asterquire-Studio-0.3.2-beta-linux-x64.rpm` |
| 其他 Linux x64 | [AppImage](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/Asterquire-Studio-0.3.2-beta-linux-x64.AppImage) | `chmod +x ./Asterquire-Studio-0.3.2-beta-linux-x64.AppImage`，再執行 `./Asterquire-Studio-0.3.2-beta-linux-x64.AppImage` |

### 核對檔案

下載同平台的校驗清單（[Windows](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/SHA256SUMS-windows-x64.txt) · [macOS](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/SHA256SUMS-macos-arm64.txt) · [Linux](https://github.com/r3xdj/asterquire-studio/releases/download/v0.3.2-beta/SHA256SUMS-linux-x64.txt)）。在下載目錄執行下表指令，與清單中**同檔名**的完整雜湊比對。Linux 只需選一個安裝檔，不必下載所有格式或更新用的 JSON。

| 系統 | 檢查指令 |
| --- | --- |
| Windows PowerShell | `(Get-FileHash .\Asterquire-Studio-0.3.2-beta-windows-x64-setup.exe -Algorithm SHA256).Hash` |
| macOS | `shasum -a 256 Asterquire-Studio-0.3.2-beta-macos-arm64.dmg` |
| Linux x64 | `sha256sum Asterquire-Studio-0.3.2-beta-linux-x64.*` |

Windows 安裝程式未簽章，Mac 版採臨時簽章且未經 Apple 公證。若 Mac 無法驗證開發者，請先核對來源和檔案，再依[首次開啟指南](docs/MACOS.md#安裝與首次開啟)操作。校驗不符、來源不明，或系統警告檔案損壞或含惡意軟體時，請停止安裝。

## 首次設定

首次啟動需要連網驗證 GitHub 帳號，即使只在本機寫作也需要。驗證後保持同一帳號登入，暫時離線仍可寫作。Asterquire Cloud 同步可自行選用。

**準備工具**　確認 `node -v` 為 24.24.0 或更新的 24.x，且 `npm -v`、`git --version` 都能執行。只需補裝缺少的工具，完成後重新開啟終端機與 Studio。

- **Windows**　安裝 [Node.js 24 和 npm](https://nodejs.org/en/download/archive/v24.24.0)。在 PowerShell 分別執行 `winget install --exact --id Git.Git`。若 PowerShell 阻擋 `npm`，請改用 `npm.cmd`。
- **Mac**　使用 Homebrew 執行 `brew install node@24 git`，再執行 `export PATH="$(brew --prefix node@24)/bin:$PATH"`。[Mac 工具設定](docs/MACOS.md#tools)
- **Linux**　安裝指令請在下載目錄執行。原生套件會要求 Git 和 npm。Arch／CachyOS 可用 `sudo pacman -S --needed git nodejs-lts-krypton npm`。其他發行版請確認 [Node.js 24](https://nodejs.org/en/download/archive/v24.24.0) 可用。原生套件從應用程式選單開啟，AppImage 直接掛載需要 FUSE。

**使用 GitHub App 登入**　先為私人網站庫[安裝 Asterquire Studio](https://github.com/apps/asterquire-studio/installations/new)。在 Studio 選「GitHub App」，將畫面上的代碼輸入 GitHub。此模式仍需 Git，但可略過下方的終端機設定。[連接私人網站與 Cloud](docs/README.zh-TW.md#github-app)

**沿用 Git + gh**　請安裝 [GitHub CLI](https://cli.github.com/)，再檢查 Git 身分與登入狀態。

```sh
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
```

已有設定可跳過。只執行缺少的項目，將姓名與信箱換成自己的提交資料。全域設定會影響同一帳號下的其他 Git 專案。依提示登入後，回到 Studio 按「重新檢查」。

```sh
git config --global user.name "你的提交姓名"
git config --global user.email "你的提交信箱"
gh auth login --hostname github.com
```

## 建立或連接網站

**已有 Asterquire 網站**　選取網站資料夾或從 GitHub 下載私人網站，按「檢查」後選「安裝預覽套件」。確認網站可信任後，Studio 會執行 `npm ci --include=optional` 並自動複查。支援自 0.1.0-beta 起的 Theme 0.1.x 至 0.2.x。[相容性表](docs/README.zh-TW.md#相容性更新與移除)

**第一次建站**　在可寫入的工作目錄中執行下列指令。預設建立繁中示例站。想從空白站開始，請在 `create.mjs` 那一行末尾加上 `--blank`。兩種方式都需要尚未存在的 `my-site` 目錄。

```sh
git clone --depth 1 --branch v0.2.1-beta https://github.com/r3xdj/astro-theme-asterquire.git
cd astro-theme-asterquire
node scripts/create.mjs ../my-site --lang zh-TW
cd ../my-site
npm ci --include=optional
```

在 Studio「連接 Blog 專案」選取 **`my-site`**，按「檢查」。核對路徑和指令，確認專案可信任後勾選編輯及執行權限，再按「進入工作室」。不勾選可「唯讀開啟」。往後請備份 `my-site`，它存放你的文章和圖片。

<details>
<summary>開發者選用 · 從原始碼啟動 Studio</summary>

已安裝桌面版可跳過。在網站目錄外執行以下指令。下次只需在 `asterquire-studio` 執行 `npm start`。

```sh
git clone --branch v0.3.2-beta https://github.com/r3xdj/asterquire-studio.git
cd asterquire-studio
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

</details>

## 寫第一篇文章

按 Ctrl+N，輸入標題，核對網址代稱，例如 `night-walk`。建立類型保留「草稿」。**「分類路徑」必填**，選一個分類，或在空白站直接輸入「筆記」，再按「建立草稿」。

拖進一張照片，輸入 `/` 插入區塊，用 `@` 引用另一篇文章。按 Ctrl+S 儲存，在右欄勾「含草稿」，按「啟動即時預覽」。想找其他操作可按 Ctrl+K。

![一邊寫草稿，一邊試讀](docs/guide/write.png)

到「文庫編輯室」挑幾篇文章編成文集，試著匯出 EPUB 或 PDF。示例站的「觀測站」則用虛構場景示範如何加入獨立 HTML 頁面。

**不想讓草稿進入 Git？** 可在[「Git 同步中心 → 本機草稿」](docs/README.zh-TW.md#本機草稿)寫下標題和 Markdown 正文，以明文存入網站目錄外的 Studio 本機資料夾。請另外備份。

按住 Ctrl（macOS 用 ⌘）點連結，可以跳到文章或章節、預覽圖片，或用預設瀏覽器開啟外部網站。視窗底部會顯示這份文件是否還要儲存、提交或推送。下次用這台電腦開啟時，可以從離開的位置繼續寫。

## 調整網站

在「技能與領域」編輯自介，可選 58 款技能與工具圖示、31 款領域圖示，或換上自己的圖片。用視覺化網站設計器比較手機和桌面版。發布前記得在 `src/lib/services.json` 設定正式網址和子路徑。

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

推送前，Studio 會檢查已提交的引用。點選結果可跳到出錯的那一行。有修正建議時，先比對差異，再套用到編輯器，儲存並提交修正。[引用檢查與 Linux 金鑰庫設定](docs/README.zh-TW.md#推送前的引用檢查)

## 參與開發

送出 PR 前請跑 `npm run check` 和 `npm test`，詳見[測試指南](docs/README.zh-TW.md#開發測試與貢獻)。到 [Issues](https://github.com/r3xdj/asterquire-studio/issues) 回報問題時，請附上系統、版本與重現步驟，略去私人檔案及憑證。

由 [r3xdj](https://github.com/r3xdj) 與 OpenAI Codex 協作設計開發。[MIT 授權](LICENSE) · [製作與第三方授權](CREDITS.md)
