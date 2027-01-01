# Asterquire Studio on Apple Silicon

[繁體中文](#繁體中文) · [User guide](README.md) · [操作指南](README.zh-TW.md)

## Install and open a DMG

Check [Releases](https://github.com/r3xdj/asterquire-studio/releases) for the arm64 DMG or build one locally using the steps below. This guide covers Apple Silicon Macs only. In **Apple menu → About This Mac**, look for an Apple M-series chip.

The app has an ad hoc signature. Apple has not notarized it or verified the developer’s identity. You don’t need an Apple Developer membership. Studio still needs **Node.js 24, npm and Git** for working with your site. Install those tools using [the commands below](#tools).

1. Use your own build or a matching `Asterquire-Studio-<version>-macos-arm64.dmg` from [Studio Releases](https://github.com/r3xdj/asterquire-studio/releases) when available. For a download, check the repository, version and [SHA-256](#sha-256) before opening it. A checksum alone cannot identify the publisher.
2. Open the DMG in Finder. Drag **Asterquire Studio** to **Applications**. Eject the disk image, then open **Asterquire Studio** from Applications.
3. If macOS says it cannot verify the developer or check the app for malicious software, close the alert. Only if you trust this copy and verified its source, go to **System Settings → Privacy & Security → Security**. Find the message for **Asterquire Studio**, click **Open Anyway**, authenticate if prompted and confirm **Open**. If the entry is missing, try opening the installed app once more. A managed Mac may require administrator approval.
4. If the checksum differs, macOS reports damage or malware, or you cannot verify the source, **stop**. Discard the copy. Leave Gatekeeper enabled. See [Apple’s guide to opening Mac apps](https://support.apple.com/en-us/102445).
5. Choose [GitHub App](README.md#github-app) for automatic commit identity and HTTPS access. For Git + gh only, install GitHub CLI and choose a public Git name and a verified or noreply email. If signed out, run `gh auth login --hostname github.com` in Terminal, then click **Check again**. The first account check needs internet access. A verified account can write offline. Asterquire Cloud is optional. For a first site, see [Create or connect a site](README.md#create-or-connect-a-site).

For updates, save your drafts, back up your site and recovery data, quit Studio and keep the previous verified copy. Verify the new DMG before replacing the app. Studio opens the release page for manual updates. To roll back, quit and restore the previous app. To uninstall, move only **Asterquire Studio.app** to the Trash. Keep your site and Studio settings.

## 繁體中文

請到[發行頁](https://github.com/r3xdj/asterquire-studio/releases)查看 arm64 DMG，或依下方步驟自行建置。此版只支援 Apple Silicon，請在「蘋果選單 → 關於這台 Mac」確認晶片為 Apple M 系列。

App 採臨時簽章，未經 Apple 公證，也沒有 Apple 驗證的開發者身分。使用者無須加入付費開發者計畫。Studio 管理網站仍需系統的 **Node.js 24、npm 和 Git**，可參考[工具安裝指令](#tools)。

### 安裝與首次開啟

1. 使用自己建置的 DMG，或等 [Studio 發行頁](https://github.com/r3xdj/asterquire-studio/releases) 提供對應版本的 `Asterquire-Studio-<版本>-macos-arm64.dmg`。下載後先核對倉庫、版本和 [SHA-256](#sha-256)。校驗碼本身無法證明發行者身分。
2. 在 Finder 打開 DMG，把 **Asterquire Studio** 拖到「應用程式」。退出磁碟映像檔，再從「應用程式」開啟 Studio。
3. 若 macOS 顯示無法驗證開發者或無法檢查 App 是否含有惡意軟體，先關閉提示。只有在已核對來源並信任這份檔案時，才到「系統設定 → 隱私權與安全性」，向下捲至「安全性」。確認訊息寫的是 **Asterquire Studio**，按「**強制打開**」，依提示驗證身分，再按「打開」。若沒看到按鈕，請先從「應用程式」再開一次。受管理的 Mac 可能需要管理員核准。
4. 若校驗碼不符、系統明確指出檔案已損壞或含有惡意軟體，或來源無法確認，**請停止安裝並捨棄該檔案**。請保持 Gatekeeper 開啟。參考 [Apple 官方說明](https://support.apple.com/zh-tw/102445)。
5. 選 [GitHub App](README.zh-TW.md#github-app) 即可自動設定提交身分並使用 HTTPS。只有 Git + gh 模式需安裝 GitHub CLI，並依 Studio 引導設定公開提交姓名及 GitHub 已驗證或 noreply 信箱。若尚未登入，請在「終端機」執行 `gh auth login --hostname github.com`，再回 Studio 重新檢查。首次驗證需要網路，已驗證的帳號可暫時離線寫作。Asterquire Cloud 可自行選用。接著可[建立或連接網站](README.zh-TW.md#建立或連接網站)。

更新時先儲存草稿、備份網站與復原資料、退出 Studio 並保留已驗證的舊版。Studio 會引導你到發行頁手動下載，確認新版 DMG 後再替換 App。若需回退，退出後還原舊版。移除時只將「Asterquire Studio.app」移到垃圾桶，保留網站及 Studio 設定。

## SHA-256

In Terminal, run this in the folder containing the DMG. Replace the example version as needed. Compare the full result with the DMG line in `SHA256SUMS-macos-arm64.txt` for the same version.

在「終端機」切換至 DMG 所在資料夾，將範例版本換成實際版本。把完整結果與同版 `SHA256SUMS-macos-arm64.txt` 中 DMG 那一行逐字核對。

```sh
shasum -a 256 Asterquire-Studio-0.3.1-beta-macos-arm64.dmg
```

## Tools

These commands assume [Homebrew](https://docs.brew.sh/Installation). For a DMG installation, stop after checking your tools. Finder launches use the existing PATH plus standard Homebrew paths. If an older Node takes precedence, check the installed versions and restart Studio after correcting your setup.

以下指令使用 [Homebrew](https://docs.brew.sh/Installation)。若已安裝 DMG，只需完成工具檢查。從 Finder 開啟時，Studio 會沿用 PATH 並補上常用 Homebrew 路徑。若找到的是舊版 Node，請先檢查安裝版本，調整後再重開 Studio。

```sh
brew install node@24 git
export PATH="$(brew --prefix node@24)/bin:$PATH"
node -p "process.platform + ' ' + process.arch + ' ' + process.version"
npm --version
git --version
# Git + gh only / 僅 Git + gh 模式
brew install gh
gh --version
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
```

## Build from source / 從原始碼建置

Use native arm64 Node.js 24.24.0 or newer 24.x and Xcode Command Line Tools. Check that the command above prints `darwin arm64`. Reinstall dependencies after switching from Rosetta. To run from source, use `npm start` after the checks. To build the disk image, continue through `npm run mac:dmg`.

請用原生 arm64 的 Node.js 24.24.0 或更新的 24.x，並安裝 Xcode 命令列工具。確認上方指令顯示 `darwin arm64`。從 Rosetta 切換後請重新安裝相依套件。若只想從原始碼執行，檢查通過後用 `npm start` 即可。要製作磁碟映像檔，請繼續執行至 `npm run mac:dmg`。

```sh
git clone https://github.com/r3xdj/asterquire-studio.git
cd asterquire-studio
npm ci --include=optional
node node_modules/electron/install.js
node scripts/check-macos.mjs
npm run check
npm test
npm run mac:dmg
node tests/startup.cjs --packaged
```

`npm run pack` builds only `out/mac-arm64/Asterquire Studio.app`. The DMG command additionally verifies the read-only mounted image, the Applications link, the app signature and the packaged files. It writes the DMG, `update-macos-arm64.json` and `SHA256SUMS-macos-arm64.txt` under `out/`. Neither command uploads files or contacts Apple for notarization. No signing credentials are needed.

`npm run pack` 只建立並檢查 `out/mac-arm64/Asterquire Studio.app`。DMG 指令另驗證唯讀掛載的映像檔、「應用程式」連結、App 簽章與封裝內容，在 `out/` 產生 DMG、`update-macos-arm64.json` 和 `SHA256SUMS-macos-arm64.txt`。兩個指令都無須簽章憑證，不會上傳檔案或送交 Apple 公證。

PR checks use the unpacked app. The main branch and manual Studio workflow also check the DMG. To repeat the packaged workspace lock test, set `ASTERQUIRE_THEME` to a clean [Theme](https://github.com/r3xdj/astro-theme-asterquire) checkout with dependencies installed and run `node tests/workspace-lock.cjs --packaged`. Tests use temporary sites and simulated GitHub CLI sign-in. Keep production projects separate.

PR 驗證未裝入映像檔的 App。主分支及手動執行的 Studio 工作流程會加驗 DMG。要重跑封裝版工作區鎖測試，將 `ASTERQUIRE_THEME` 設為已安裝相依的乾淨 [Theme](https://github.com/r3xdj/astro-theme-asterquire) 副本絕對路徑，再執行 `node tests/workspace-lock.cjs --packaged`。測試使用暫存網站並模擬 GitHub CLI 登入，請勿使用正式網站。

## 操作與驗證 / Usage and verification

| 操作 / Task | 快捷鍵或檢查 / Shortcut or check |
| --- | --- |
| 新文章、搜尋指令 / New article, command palette | ⌘N, ⌘K |
| 儲存、全部儲存 / Save, save all | ⌘S, ⇧⌘S |
| 還原、重做 / Undo, redo | ⌘Z, ⇧⌘Z |
| 編輯器搜尋、取代 / Editor find, replace | ⌘F, Control+H |
| 預覽、專注寫作 / Preview, focus mode | ⇧⌘E, ⇧⌘Return |
| 放大、縮小、重設 / Zoom in, out, reset | ⌘+, ⌘−, ⌘0 |
| 切換文件 / Switch documents | Control+Tab |
| 說明 / Help | F1 或 / or fn+F1 |

實機驗證應包含注音與拼音組字、剪貼簿圖片、Finder 拖放、Retina 縮放、暗色切換、預覽子視窗、離線啟動、未存稿關閉與復原。若資料夾權限受限，請先選擇使用者目錄下可讀寫的專案，無須授權完整磁碟存取。GitHub CLI 的登入與 Git 使用的 SSH 或 HTTPS 身分可能不同，推送前請檢查 Git 權限面板。

On a physical Mac check Chinese composition, clipboard images, Finder drops, Retina scaling, dark mode, detached preview, offline launch, closing unsaved drafts and recovery. For permission problems choose a writable project in your home folder. Full Disk Access is unnecessary. Review the Git access panel before pushing because SSH or HTTPS may use a different identity from GitHub CLI.
