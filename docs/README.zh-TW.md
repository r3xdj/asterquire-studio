# Asterquire Studio 星冊 · 操作指南

[工作室首頁](../README.zh-TW.md) · [English](README.md) · [F1 操作手冊](../HANDBOOK.md) · [發行版本](https://github.com/r3xdj/asterquire-studio/releases)

[安裝與首次啟動](#安裝與首次啟動) · [建立或連接網站](#建立或連接網站) · [從第一篇草稿到正式預覽](#從第一篇草稿到正式預覽) · [寫作與素材](#寫作與素材) · [管理作品和網站](#管理作品和網站) · [Git、換機與發布](#git換機與發布) · [Asterquire Cloud 與離線寫作](#asterquire-cloud-與離線寫作) · [隱私與復原](#隱私與復原) · [相容性、更新與移除](#相容性更新與移除) · [疑難排解](#疑難排解) · [開發、測試與貢獻](#開發測試與貢獻)

![寫作台上的作品與工具](guide/desk.png)

Studio 是 [Asterquire Theme](https://github.com/r3xdj/astro-theme-asterquire) 的專屬桌面編輯器，僅支援符合這套主題格式的網站。文章、圖片與設定都是你自己網站裡的檔案。即使移除 Studio，仍能用文字編輯器管理和建置網站。程式沒有串接 AI 服務。初次設定需要網路及 GitHub 帳號，完成驗證後可暫時離線寫作。Asterquire Cloud 可自由選用。

## 安裝與首次啟動

本頁以原始碼啟動為準。安裝包依平台分批提供，請以 [Studio 預發行版](https://github.com/r3xdj/asterquire-studio/releases) 實際列出的檔案為準。兩者都需安裝 Git、GitHub CLI（`gh`）與 npm。從原始碼啟動請使用 **Node.js 24.24.0 或更新的 24.x**。Windows 與 Linux x64 封裝版優先使用內附的 Node 24，另檢查系統版本。在終端機操作網站仍需系統 Node。

| 平台 | 準備方式 |
| --- | --- |
| Windows x64 | 安裝 [Node.js 24 與 npm](https://nodejs.org/en/download/archive/v24.24.0)，依序執行 `winget install --exact --id Git.Git` 與 `winget install --exact --id GitHub.cli`。重開終端機。PowerShell 可把下文的 `npm` 換成 `npm.cmd` |
| CachyOS x86_64 | 在已更新的系統執行 `sudo pacman -S --needed git github-cli nodejs-lts-krypton npm`，再於 Wayland 桌面以一般使用者執行 |
| Apple Silicon（arm64） | [macOS 指南](MACOS.md#繁體中文) 說明本機建置與 SHA-256 校驗。需保留系統 Node.js 24、npm、Git 與 gh。請到發行頁查看是否已提供 arm64 DMG。 |

**Mac 首次開啟**　核對 DMG 後，把 Studio 拖到「應用程式」，退出磁碟映像檔，再從「應用程式」開啟。App 採臨時簽章，未經 Apple 公證。若 macOS 無法驗證開發者，請先確認來源並核對校驗碼，確定信任後才到「系統設定 → 隱私權與安全性」按「強制打開」。若校驗碼不符、系統指出檔案損壞或含惡意軟體，請停止安裝。保持 Gatekeeper 開啟。詳見 [Apple 說明](https://support.apple.com/zh-tw/102445)。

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
git checkout --detach d55eea8641ed0afa6f9b122e641380ac1007674c
cd ../asterquire-studio
git rev-parse HEAD
npm ci --include=optional
node node_modules/electron/install.js
npm start
```

下次在 `asterquire-studio` 執行 `npm start` 即可。啟動時缺少必要條件會停在引導頁。逐項看原因、複製適用的指令，完成後按「重新檢查」。如果剛安裝工具或變更 PATH，請關閉 Studio 並從新終端機啟動。第一次驗證必須連線，出門前可先確認[離線寫作條件](#asterquire-cloud-與離線寫作)。

## 建立或連接網站

將三個目錄並排存放。`asterquire-studio` 是程式，`astro-theme-asterquire` 是主題來源，`my-site` 才是要寫作、備份和部署的專案。

1. 在連接頁選擇繁體中文或 English，展開「建立新站或更新主題」。選「示例站」試讀技術文章、系列與小說，或選「空白站」開始自己的作品。示例都是可編輯、可移除的普通內容。「觀測站」是以虛構場景示範獨立 HTML 頁面的範例。
2. 主題資料夾選含 `theme.files.json`、`scripts/create.mjs` 與 `package-lock.json` 的 `astro-theme-asterquire`，新站存放位置選其上層，新資料夾名稱填 `my-site`。核對完整目的地後按「建立至新資料夾」。只允許可信任的主題執行指令。目的地必須尚不存在。
3. 如需預覽，另開終端機切到 **`my-site`**，執行 `npm ci --include=optional`。在 Studio 建立新站後可按「檢查網站相依套件」核對安裝結果。未安裝前仍可寫作。若進入工作室後才安裝，請到「設定 → 本機環境」按「重新檢查環境」。
4. 在「連接 Blog 專案」確認網站路徑。已有相容站可按「瀏覽」，選取含 `package.json`、`astro.config.mjs`、`src/` 及 `source/` 的網站根目錄。新舊網站都請按「檢查」。確認專案及指令來源後勾選「我信任這份專案，允許編輯檔案與執行專案指令」，按「進入工作室」。不勾選時可按「唯讀開啟」。

介面語言也可從「設定 → 介面語言」調整。首次可從指南針開始引導。引導會操作目前工作區，建議先用示例站。按 F1 開啟[圖文手冊](../HANDBOOK.md)，Ctrl+F 搜尋，Esc 離開。

也能略過前兩步，在主題根目錄用 `node scripts/create.mjs ../my-site` 建立示例站，或用 `node scripts/create.mjs ../my-site --blank` 建立空白站。選其中一個。建立成功後，網站不依賴旁邊的主題目錄。

**練習用副本**　安裝好網站相依後，在 Studio 原始碼目錄執行 `npm run practice -- --name first "../my-site"`。下次用 `npm run practice -- --name first` 接續。副本存於家目錄的 `Asterquire Practice`，略過草稿及上鎖區，停用遠端與 Cloud。副本可能仍有私人素材，請妥善保管。

## 從第一篇草稿到正式預覽

![文章編輯、素材與預覽](guide/write.png)

1. 按 Ctrl+N 開啟「新增文章」，填標題。「網址 Slug」預設採用標題，也可改成不重複的短代號，例如 `night-walk`。「建立類型（僅寫入本機）」保留「草稿」。**「分類路徑」必填**，可以選分類，或直接輸入「筆記」。若想分兩層，可填「筆記 / 旅行」。按「建立草稿」。
2. 正文輸入 `/` 選表格、公式或定理等區塊，`@` 插入文章引用。Ctrl+K 搜尋操作，Ctrl+Shift+Enter 切換專注模式。
3. 將圖片拖進素材列，再從縮圖拖到段落。可裁切、分資料夾、貼圖或匯入網址。全站共用圖和單篇素材分開管理。Ctrl+Z 能撤銷文中引用，已匯入的檔案仍在。移動或改名時先核對引用清單，外站及動態路徑要自行檢查。
4. Ctrl+S 存本篇，Ctrl+Shift+S 儲存全部。在右欄勾「含草稿」，按「啟動即時預覽」。若看不到右欄，按 Ctrl+Shift+E。寫作預覽適合反覆改字，完整預覽會先建置，可驗證 Pagefind 全站搜尋。作者預覽可能顯示未公開內容，請勿轉發連接埠。
5. 要發表公開文章時，按編輯器底部的「發布草稿」。確認「目標狀態」是「已發布」，核對網址、台北時間與目的地。按「確認移動」，再次檢查路徑後按「確認發布」。原稿和單篇素材會移至 `source/_posts/YYYY-MM/`。這一步只變更本機檔案。
6. 取消勾選「含草稿」，用「發布前檢查」核對網址、圖片、搜尋、訂閱與上鎖頁。也能在網站目錄依序執行以下指令，開啟終端機列出的網址。按 Ctrl+C 停止。

```sh
npm run check
npm run build
npm run preview
```

## 寫作與素材

### 從靈感卡開始

1. 按 Ctrl+Shift+L，填入題目、備忘和預定日期。把卡片拖到草稿、校稿或待發布。可以連到已有文章，也可以選範本建立草稿。移到「待發布」之後，文章仍需手動發布。
2. 想沿用同一篇的結構，開啟一般文章或草稿，在工具列按「另存文章範本」。可直接擷取尚未儲存的標題，檢查章節順序後再命名。上鎖內容沒有這個入口。
3. 「設定 → 編輯器偏好 → 定時自動儲存」預設關閉。建議先試每 30 秒、只存文章。各裝置和工作區分開設定。輸入法組字時先完成選字再按快捷鍵，自動儲存會等下一輪。

### 引用另一篇的某一節

先儲存要被引用的文章。假設網址代稱是 `first-note`，在第二篇輸入 `@first-note#`，再從清單挑章節。想自己決定顯示文字，可先選字再開「引用文章」。選「引用」插入連結，選「嵌入」則直接顯示段落。存檔後到星圖檢查反向連結。改網址時先看跟著更新的檔案，站外引用要另外確認。

### 準備封面圖

拖入本機圖片，在作品配圖選取該圖，按「調整焦點與裁切」。先選比例，再用方向鍵或縮放滑桿微調焦點。比較首頁卡片與全文預覽。從外站加入配圖時可選下載本機副本或直接引用。外站撤圖後，直接引用的圖片也會消失。

搬移素材前先儲存已開啟的文件。在素材庫選圖，按 F2，選目的地，核對引用清單後再套用。有不確定的引用時先保留原圖。如果想撤回整批匯入，先檢查後來有沒有其他文章引用，再到版本紀錄核對該筆操作。

### 用讀者身分試讀

建立草稿時勾「設定閱讀密碼」，原稿會放在 `source/_protected/_drafts/`。勾「含草稿」切換作者模式與讀者測試。發布前核對標題與提示，再關閉「含草稿」查看正式建置結果。密碼檔請勿放進公開庫。

需要紙本校對時，在 Markdown 文件標題下按「PDF」。匯出以打開面板當下的編輯內容為準，包含未儲存的修改。選 A4、A5 或 Letter，檢查公式與分頁。匯出不會改動原稿。

## 管理作品和網站

![網站與編輯器設定](guide/settings.png)

| 想做的事 | 入口與做法 |
| --- | --- |
| 留下靈感 | Ctrl+Shift+L 加入私人寫作計畫，可設定期限和字數目標。Ctrl+Shift+J 的便利貼屬於網站內容，請注意公開範圍 |
| 組織長篇作品 | 用星圖找關聯文章、預訂系列篇序，在文庫把同一篇收進多本文集，管理小說章節，匯出 PDF 或 EPUB |
| 整理站內資料 | 編輯分類、標籤、友站、專案、碎片、獨立頁和自介。批次處理前先預覽受影響檔案 |
| 製作個人徽章 | 寫作台選「技能與領域」。可用 58 款技能與工具、34 款領域圖示，改名、調色、用文字或 emoji，也可選站內圖片。拖曳或 Alt+左右鍵排序，套用後儲存 `source/about/index.md`。圖片位於 `source/img/`，記得一併提交 |
| 調整外觀 | 「網站設定 → 視覺化網站設計器」檢視手機、桌面與日夜配色。先比較變更，套用後再存檔。個人的寫作字體、版面與自動儲存另在工作室設定調整 |

「設定 → 介面語言」只改 Studio。網站語言在 `src/lib/site.json`，品牌和導覽在 `presentation.json` 與 `navigation.json`，正式網址、子路徑與選用服務請依[主題設定指南](https://github.com/r3xdj/astro-theme-asterquire/blob/main/CONFIGURATION.md) 核對 `services.json` 等檔案。預設未設定的外部服務維持停用。使用 `assets/custom.css` 保存個人樣式，避免直接改主題核心。

### 自訂個人經歷

打開「網站資料」，在「About 編輯室」選「個人經歷」。示例站可以直接改現有群組，空白站先按「新增群組」。

1. 群組名稱填「生活」，按「新增經歷」。輸入標題，日期或期間用 `YYYY/MM` 或 `YYYY-MM` 開頭。跨月的經歷會算在第一個月。
2. 「類別」可以填「夜間散步」，也可以留空。在「新增全站標籤」輸入「觀測」，按 Enter 或「加入」。同一筆經歷能加多個標籤，拖曳調整順序，點一下移除。建議選項來自現有內容。群組名稱、類別與每個標籤各可填 40 字元。
3. 點月份、選類別或搜尋標題、日期和標籤。群組和經歷都能拖曳排序，或聚焦後按 Alt+上下鍵。篩選範圍外的經歷會留在原位。點開經歷後用「移至群組」搬到另一組。清空群組後才可移除。
4. 按「套用至編輯器」，核對 YAML 後儲存，預覽 About 頁。提交時一併核對 `source/about/timeline.yml` 和 `source/about/index.md` 的更新日期。

新版使用 `groups` 清單，每組以 `title` 命名，經歷放在 `items`。每一筆填 `date`、`title`，可另加 `category` 和 `tags` 清單。原有的 `certificate`、`competition`、`activity` 清單會保留。舊主題沿用原本的群組與類別選項，仍能自訂標籤。要自訂群組，請先[升級主題](#相容性更新與移除)並重新連接，需要重整時再逐筆搬移。回退到不支援自訂群組的舊主題前，請先備份經歷清單。

#### 選擇讀者看得到的篩選按鈕

在「網站經歷篩選 → 預設顯示」分別勾選「分類篩選」和「標籤篩選」。兩者預設都開啟。想讓讀者只用標籤找經歷，就取消「分類篩選」。如果某個群組沒有使用標籤，選取該組，在「目前群組」把「標籤篩選」設為「隱藏」。改回「繼承」就會跟隨全站設定，兩項可各自調整。

這些選項只改變 About 頁的篩選按鈕。每筆經歷的分類和標籤仍會顯示，工作室內也能繼續篩選。套用、儲存後，記得預覽網頁。如果看不到這組選項，請先升級主題再重新連接。

手動編輯 `source/about/timeline.yml` 時，`filters.category` 和 `filters.tag` 分別填 `true` 或 `false`。頂層省略時預設顯示。群組內的 `filters` 可只寫要覆寫的項目，另一項沿用頂層設定。舊版三份清單都沿用頂層設定。未使用篩選設定時，Studio 不會主動補寫這些欄位。

### 編排一本書

1. 開啟「文庫編輯室」，新增或選取書本，從作品庫加入篇目並編排順序。同一篇可以收進多本文集。「隱藏」保留篇目的位置，移出本書也會保留原稿。
2. 儲存書目與原稿。提交時一起選入 `source/_collections/library.json` 和新增配圖。連載小說可在「文章設定 → 小說 → 後續章節靈感」預訂下一章，私人靈感只留在本機。正式動筆時，在原稿加上二級標題作為章名。
3. 匯出前先隱藏或移除不宜公開的篇目。選 EPUB 3 或 A5 PDF。匯出會讀取已儲存的書目和原稿，請另行校對外部媒體、公式及自訂區塊。PDF 分頁會受本機字型影響。

### 試排一個頁面

開啟「網站設定 → 視覺化網站設計器」，挑一個頁面。試著放一張文字卡，依對齊線調整位置，再單獨查看手機版。切換日夜配色，核對差異再儲存。如果只想調整自己的寫作版面，在正文按 Ctrl+, 即可。

獨立頁面可匯入含 `index.html` 的靜態資料夾或 ZIP，路徑可填 `projects/gallery`。先核對相依、外部來源、覆蓋與保留清單。確認後會寫入 `source/public/`。動態載入的資源請實際操作驗證，勿將原始專案或私人資料一起打包。

### 編輯網站原始碼

在「設定 → 進階工具」或 Ctrl+K 開啟「原始碼工作區」。按 Ctrl+P 選檔，Ctrl+Alt+G 跳至指定行。跨檔搜尋會納入未存的程式碼，文章內容另用全站搜尋。信任專案後可在暫存副本跑 Astro 和 TypeScript 語意檢查。相依套件、生成型別可能與實際站點不同，發布前仍要完整建置。

## Git、換機與發布

![逐項檢視變更再提交](guide/git.png)

1. **先建立本機版本庫。** 新站預設沒有 Git 版本庫。從左側打開「Git 同步中心」核對網站路徑。只在全新網站根目錄開啟終端機，執行 `git init -b main`。回到 Git 面板按「重新檢查環境」，確認分支顯示 `main`。已有版本庫則略過初始化，改用 `git rev-parse --show-toplevel`、`git branch --show-current` 和 `git remote -v` 核對。網站目錄本身須是工作樹根目錄。
2. **提交至本機。** 先儲存全部分頁。檢視「內容與素材」和「原始碼與設定」，逐項勾選相關檔案、圖片與舊檔刪除。第一次提交需含完整網站原始碼、建置程式、套件設定、鎖檔、`theme.lock.json` 與 `.gitignore`。確認沒有選到私人資料。填「提交訊息」，按顯示檔案數量的提交按鈕，再按「執行操作」。提交會留在本機。
3. **需要遠端時再連接。** 建立自己的空白私人儲存庫。在網站目錄執行 `git remote add origin YOUR_PRIVATE_URL`，把最後一項換成不含密碼或權杖的 SSH 或 HTTPS 網址。勿使用 Studio 或 Theme 的遠端。回到 Git 面板按「重新整理」，展開「權限檢查」，核對帳號、遠端位置與分支規則。GitHub CLI 登入、Git 傳輸身分、讀取和寫入權限會分開檢查。
4. **先核對再同步。** 若遠端已有分支，先存稿，提交或暫存本機變動。選「其他 Git 操作 → Fetch」，再按「查看遠端差異」。遠端領先時使用「Pull --rebase」。遇到衝突先比較並合併，暫存已解決的檔案後繼續，或取消 Rebase。全新空白遠端尚無分支，不必先拉取。
5. **推送提交。** 核對 `main` 上所有待送提交，按「推送 main」，再次檢查目的地後才確認。若分支要求 PR，請在外部 Git 工具建立分支並送出 PR。只有伺服器接受實際推送，才能確認遠端已更新。推送可能觸發正式部署。若採 [Cloudflare Pages](https://github.com/r3xdj/astro-theme-asterquire/blob/main/docs/deploy.md)，只部署網站的 `dist/`。

推送後，在 Git 同步中心按「查詢 Actions 與 Pages」。先核對遠端 main 是否為剛才推送的提交。GitHub 工作流程與 Cloudflare Pages 會分開顯示，若沒有部署回報，請向服務商查詢並開啟正式網址核對。

## Asterquire Cloud 與離線寫作

**離線寫作**　斷線前先在同一個 Studio 使用者設定檔完成連線驗證。需要預覽時，請預先裝好網站相依套件。保持 `gh` 原帳號登入，保留本機工具與 Git 全域姓名、信箱設定。GitHub 暫時連不上時，Studio 可沿用該帳號上次的驗證紀錄。登出、換帳號或換新的 Studio 設定檔後，須重新連網驗證。離線期間先儲存本機變更，恢復連線後核對遠端再推送。

**Asterquire Cloud**　可在「設定」用另一個由你管理的私人 GitHub 儲存庫，透過 SSH 配對各裝置的工作區。首次使用空庫，之後連到同一設定庫。逐項選擇偏好、釘選、已核准範本與計畫。完整看板會傳送標題與備忘，私人卡片先勾「只留本機」。曾送出的內容可能留在 Git 歷史。離線時先存本機，重連後可自動補送或按「立即同步」，檢查最後成功版本和待送數。網站原稿與照片另用 Git 和備份轉移。

### 配對第二台電腦

1. 在第一台電腦的正式工作區按左下角雲朵。輸入擁有者與庫名，或貼上該庫的 GitHub 網址。核對解析出的遠端位置。演練模式不會連接遠端。
2. 逐項選擇要同步的資料。例如兩台螢幕大小不同，可以共用「我的版面」，保留各自的字級。核對私人庫並確認配對，等候首次同步成功。
3. 另一台電腦連接同一網站的本機副本，再配對同一設定庫。兩台都要勾選要共享的項目。若要共用所有計畫，兩台都選「完整看板」。出現差異先核對兩邊的版本。
4. 換機前記得儲存並另行推送網站，在接收端先檢查本機變更再拉取。未存分頁、本機歷程、定時儲存間隔及裝置路徑仍留在原電腦。

## 隱私與復原

- 新站預設忽略 `source/_drafts/`、`source/_protected/` 與密碼表。被忽略的檔案不會隨新提交、換機或遠端建置傳送。既有 Git 歷史不受忽略規則保護。將原稿、素材和密碼表另作加密備份。
- 本機上鎖原稿和密碼表仍可讀取。靜態閱讀鎖會留下可見的中繼資料與可離線猜密碼的密文，無法保護公開圖片、過去部署或原始碼。請勿放置機密。直接引用外圖時讀者會連向外站，請確認權利和隱私。
- 磁碟和分頁都改過時，點「檔案已變動」進行合併，或保留兩份。需找回刪除或覆寫的內容，到「設定 → 版本紀錄」預覽自動版本、本機副本與回收桶。可只載入一篇為未存稿。整筆還原可能影響多個檔案。
- 換機、更新或移除前先完成儲存並退出。分別備份整份站點（含隱藏檔和未推送提交）與 Studio 本機資料目錄，保留 `recovery.key`、歷程和未存稿。設定匯出不含完整原稿或版本。能讀取整份資料目錄的人也可能讀取復原內容。

### 還原本機設定

開啟「設定 → 本機設定備份與還原」，選擇外觀、釘選或範本等群組。每個工作區有一份手動備份，若需保留多個版本，請分別匯出並使用不同檔名。還原前先儲存所有分頁，預覽備份並逐項勾選。選中的群組會整組取代目前清單。需要復原時可按「預覽還原前設定」，再還原所需的群組。

### 儲存中斷後

保留網站和完整的 Studio 資料目錄。以原本的設定重新開啟同一份可信任的工作區，核對路徑與未完成的操作。檢查復原的分頁和配圖後再提交。如果檔案遭外部改動或復原資料疑似損壞，先分別複製兩份目錄。確認有可用備份前，請勿重設 Git 或清理歷程。

## 相容性、更新與移除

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

## 疑難排解

**工作區已被使用**　請先關閉另一個開啟相同網站的 Studio 視窗，再重試。異常退出後等約 15 秒，讓舊鎖過期。若寫作中失去鎖，先複製未儲存的文字到站外安全位置，再關閉並重新開啟，逐份比對磁碟上的內容。不要手動刪鎖。工作區鎖只協調共用同一系統暫存目錄的本機 Studio，無法阻止其他編輯器、命令列工具或另一台電腦改檔。

| 情況 | 先檢查 |
| --- | --- |
| 啟動檢查未過 | 在同一終端機重跑版本和登入檢查，檢查 PATH、使用者資料目錄權限與系統 Node 版本。安裝工具後重啟 Studio |
| Electron 無法啟動 | 核對架構與下載連線，在 Studio 重跑 `npm ci --include=optional` 與 `node node_modules/electron/install.js` |
| 無法連接專案 | 選到站點根目錄，對照上方相容表。在副本套用正確主題或遷移內容，切勿只改版本號 |
| 無法使用 Git | 在信任的網站打開「Git 同步中心」按「重新檢查環境」。確認 `git rev-parse --show-toplevel` 指向網站目錄本身。唯讀模式需重新連接，核對專案後再授權編輯 |
| 預覽過舊或搜尋空白 | 確認網站相依已安裝，檢查最近一次成功時間，停止並重開完整預覽。發布前從站點目錄單獨建置 |
| 換機後找不到原稿 | 先在原裝置確認是否已存、已提交與已推送，再查忽略規則、版本紀錄及獨立備份 |
| 更新失敗 | 限流、斷線或尚無平台檔案時稍後重試。損毀或無法確認來源的檔案請勿執行 |

## 開發、測試與貢獻

使用上方兩份原始碼。另在固定提交的 Theme 目錄執行 `npm ci --include=optional`。回到 Studio 根目錄，在 PowerShell 設 `$env:ASTERQUIRE_THEME = (Resolve-Path ../astro-theme-asterquire).Path`，或在 Bash 設 `export ASTERQUIRE_THEME="$(cd ../astro-theme-asterquire && pwd)"`。

```sh
git config core.hooksPath .githooks
npm run check
npm test
npm run test:sync
npm run test:preview
npm run test:desktop
node tests/profile-badges.cjs
node tests/timeline.cjs
npm run pack
node scripts/public-check.mjs --history --clean
```

桌面測試需圖形環境。無螢幕的 Linux 可在三條桌面指令前分別加 `xvfb-run -a`。`npm run pack` 可檢查 Windows、Linux x64 及 Apple Silicon 本機封裝。在 arm64 Mac 上可用 `npm run mac:dmg` 製作並驗證磁碟映像檔。歷史檢查需完整 clone 和乾淨工作樹。測試資料請在系統暫存目錄即時產生並清理，僅提交測試程式及斷言。

歡迎到 [Issues](https://github.com/r3xdj/asterquire-studio/issues) 提供系統架構、版本、最小重現步驟與預期行為，或送出範圍明確、附測試與文件的 PR。請勿附上私人原稿、完整記錄、憑證、工作區或測試產物。

由 [r3xdj](https://github.com/r3xdj) 與 OpenAI Codex 協作企劃、設計、實作、測試及撰寫文件。原創程式與原創圖文採 [MIT](../LICENSE)，重散布請保留版權與授權聲明。你的文章和圖片由各自權利人決定授權。Electron、CodeMirror、Lucide、Simple Icons、Font Awesome Free 等依各自條款使用，詳見 [CREDITS](../CREDITS.md)。

## Linux x64

請先查看發行頁實際提供的檔案，在下載目錄核對來源和 SHA-256。一次選一種格式，更新前先存檔並退出。套件管理器會檢查相依，缺少 GitHub CLI 時請先從可信任的來源安裝。移除後保留家目錄內的工作室資料及網站。

| 格式 | 安裝或更新 | 移除 |
| --- | --- | --- |
| Arch / CachyOS | `sudo pacman -U ./檔名.pkg.tar.zst` | `sudo pacman -R asterquire-studio` |
| Debian / Ubuntu | `sudo apt install ./檔名.deb` | `sudo apt remove asterquire-studio` |
| Fedora | `sudo dnf install ./檔名.rpm` | `sudo dnf remove asterquire-studio` |

把「檔名」換成實際檔名。從應用程式選單開啟 Asterquire Studio。三種套件各自以 `/opt/asterquire-studio/resources/install-source` 記錄 `pacman`、`deb` 或 `rpm`，更新和移除交由原套件管理器處理。獨立 AppImage 可使用 `chmod +x ./檔名.AppImage` 後直接啟動，通常需要 FUSE。若自行建立桌面捷徑，請指向固定的絕對路徑，更新時替換該檔案。

### 本機封裝與核對

使用乾淨的 x86_64 Linux clone、Node 24.24.0、npm、Git、Bash、GNU coreutils / tar、diffutils、gzip、bsdtar、zstd、desktop-file-utils、dpkg-deb、rpm、rpmbuild、rpm2cpio。執行 `npm ci --include=optional` 後執行 `npm run release`，只在本機建立檔案。以 `node scripts/verify-release.mjs out linux` 核對四包與更新資料，再於 out 執行 `sha256sum -c SHA256SUMS-linux-x64.txt`。在備有 vercmp、dpkg、rpm 的環境執行 `bash tests/linux-versions.sh`。

三個原生包使用同一份已驗證的 linux-unpacked。固定工具版本、輸入內容和 SOURCE_DATE_EPOCH（預設為提交時間），重建後比對雜湊。發行前仍須在各發行版驗證相依、安裝、啟動、更新、移除和資料保留。
