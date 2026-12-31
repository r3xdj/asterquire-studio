# macOS 開發模式 / macOS development

Asterquire Studio 0.1.0-beta 可從原始碼進行 macOS 相容性測試。這個版本的 macOS 介面、輸入法與原生模組仍待實機驗證。請使用獨立的本機工作區。沒有提供 .dmg、簽章、公證或自動安裝。

Use the source tree to evaluate macOS compatibility. The desktop interface, input methods and native modules still need on-device verification. Use a separate local workspace. This version has no macOS installer, signing, notarization or automatic installation.

## 準備環境 / Requirements

Apple Silicon 使用 arm64，Intel 使用 x64。請在同一種架構的終端機安裝與啟動。切換架構後重新執行 `npm ci`。Studio 在 macOS 使用系統的 Node.js 24、npm、Git 和 GitHub CLI。先安裝 [Homebrew](https://docs.brew.sh/Installation) 及其要求的開發工具，也可從 [Node.js 發行頁](https://nodejs.org/en/download/archive/v24.24.0) 取得 macOS 安裝檔。

Use an arm64 shell on Apple Silicon or x64 on Intel. Install and start Studio in the same architecture. Run `npm ci` again after changing architectures. Studio uses the system Node.js 24 runtime on macOS. The commands below assume [Homebrew](https://docs.brew.sh/Installation) with its development tools. The [Node.js archive](https://nodejs.org/en/download/archive/v24.24.0) also offers a macOS installer.

```sh
brew install node@24 git gh
export PATH="$(brew --prefix node@24)/bin:$PATH"
node -p "process.platform + ' ' + process.arch + ' ' + process.version"
npm --version
git --version
gh --version
```

[Node.js 24 的 Homebrew 套件](https://formulae.brew.sh/formula/node%4024) 預設不加入 PATH。請使用同一終端機開啟開發模式。Studio 保留原有 PATH，找不到指令時才查找常見的 Homebrew 路徑。不會修改 shell 設定檔。

[Homebrew's Node.js 24 formula](https://formulae.brew.sh/formula/node%4024) is keg-only. Start Studio from the same terminal after exporting PATH. The application preserves your PATH and appends standard Homebrew locations. It does not change shell profiles.

## 首次執行 / First run

檢查現有的 Git 身分和登入狀態。若未設定，請依引導頁填入你希望公開於提交紀錄的名稱與 GitHub 已驗證或 noreply 信箱。首次使用需執行 `gh auth login --hostname github.com` 完成線上驗證。已設定裝置可離線編輯。本機寫作不需要開啟 Cloud。

Check Git identity and sign-in first. For missing values, follow the startup guide to choose a public commit name and a verified or noreply address. If signed out, run `gh auth login --hostname github.com`. Verification requires a connection once per account. Configured devices can write offline. Cloud is optional.

```sh
git config --global --get user.name
git config --global --get user.email
gh auth status --hostname github.com
git clone https://github.com/r3xdj/asterquire-studio.git
cd asterquire-studio
npm ci --include=optional
node node_modules/electron/install.js
node scripts/check-macos.mjs
npm run check
npm test
node tests/startup.cjs
npm start
```

`check-macos.mjs` 在 macOS 核對版本、原生模組與 Electron 可執行檔。其他系統只檢查 lockfile 中的兩種架構。首次安裝可能需連線取得 Electron。啟動測試會自動開關桌面視窗，使用暫存設定與模擬登入。若要測試網站，請建立一份 [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire) 的新示例站，先安裝站點相依，再信任並連接。不要使用正式站點進行操作測試。

On macOS, `check-macos.mjs` checks command versions, native modules and the Electron executable. Other systems check only the lockfile for both architectures. Electron may download on first use. The startup test opens and closes windows using temporary profiles and simulated sign-in. For preview tests use a fresh [Theme](https://github.com/r3xdj/astro-theme-asterquire) example site, install its dependencies, then trust and connect that folder. Keep production sites separate.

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

## 更新及移除 / Update and removal

保留上一個已驗證的提交，更新前備份工作區與本機復原資料。請用另一份乾淨原始碼在目標提交重新執行 `npm ci` 及以上檢查。需要回退時關閉 Studio，再從原版本啟動。移除時只清除確認不再需要的開發副本，保留你的網站與 Studio 設定資料夾。

Retain the previous verified commit and back up projects and local recovery data. Test a new commit in a separate clean checkout with `npm ci` and the checks above. Quit Studio before reopening the previous checkout for rollback. To remove the source installation, delete only the unneeded development copy. Keep site folders and Studio settings.
