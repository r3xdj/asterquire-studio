import fs from 'node:fs'
import path from 'node:path'
import { manual } from './handbook.mjs'

const out = 'out/Asterquire-Guide'
fs.mkdirSync(out, { recursive: true })
const read = (file) => fs.readFileSync(file, 'utf8')
const version = JSON.parse(read('package.json')).version
const sections = manual()
const number = (n) => String(n).padStart(2, '0')
const labels = new Map([
  [sections[0].title, '開始使用'],
  ['配對 Asterquire Cloud', '同步與離線'],
  ['便利貼與隨手記', '日常寫作'],
  ['文庫編輯室', '文庫與小說'],
  ['關於 Asterquire Studio', '工作空間'],
  ['撰寫與修改', '編輯與圖片'],
  ['預覽網站與讀者測試', '預覽與儲存'],
  ['編排系列', '整理與校對'],
  ['維護 About、個人經歷和網站資料', '網站與發布'],
  ['本機設定備份與還原', '設定與快捷鍵'],
])
const groups = []
let images = 0
for (const s of sections) {
  if (labels.has(s.title)) groups.push({ label: labels.get(s.title), items: [] })
  const body = s.html.replace(
    /<img [^>]+>/g,
    (img) => `<button class="pic wide">${img}<span>點圖放大　⤢</span></button>`,
  )
  const count = body.match(/<img /g)?.length || 0
  images += count
  groups
    .at(-1)
    .items.push(
      `<details id="${s.id}"><summary>${s.title}${count ? '<small>圖 × ' + count + '</small>' : ''}</summary><div class="text">${body}</div></details>`,
    )
}
const link = (title, text) => `<a href="#${sections.find((s) => s.title === title).id}">${text}</a>`
const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>寫作手冊 · Asterquire Studio</title>
<style>${read('scripts/manual.css')}</style></head><body>
<main id="top"><header><div class="brand">✦　ASTERQUIRE STUDIO <small>${version}</small></div>
<h1>工作室寫作手冊</h1><p>${sections.length} 個主題　·　${images} 張圖　·　離線互動版</p></header>
<div class="sticky"><input type="search" aria-label="搜尋操作手冊" placeholder="搜尋功能、快捷鍵或操作步驟"><button id="clear">重設</button></div>
<nav>${groups.map((g, i) => `<a href="#g${i}">${g.label}</a>`).join('')}</nav>
<div id="count" role="status"></div>
<div id="pager" hidden><button id="contents">← 目錄</button><button id="before">上一頁</button><span role="status" id="where"></span><button id="after">下一頁</button></div>
<div class="start"><h3>先試寫，還是開始發表？</h3>
<div>${link('引導模式', '跟著操作')} → ${link('用全新副本練習', '另開演練')} → ${link('視覺化網站設計器', '設計首頁')} → ${link('分類與單篇版型', '設定文章版型')}</div>
<div>${link('先用獨立副本試寫', '開啟試用副本')} → ${link('第一篇草稿', '寫草稿')} → ${link('像剪輯一樣挑圖', '插入圖片')} → ${link('預覽網站與讀者測試', '本機預覽')}</div>
<div>${link('新增與複製區塊模組', '自訂區塊')} → ${link('共用編號與標題樣板', '調整編號')} → ${link('安全更名與移除模組', '更換指令')} → ${link('跨專案沿用外觀套組', '沿用套組')}</div>
<div>${link('發布前檢查', '檢查原稿')} → ${link('發布、改名和退回草稿', '發布草稿')} → ${link('提交前核對檔案', '提交與推送')} → ${link('查詢建置與部署', '確認部署')}</div>
<p>演練副本只能在本機提交。要更新正式網站，請回到正式工作區核對變更後再推送。</p></div>
${groups.map((g, i) => `<section id="g${i}"><h2><b>${number(i + 1)}</b>${g.label}</h2>${g.items.join('')}</section>`).join('')}
<footer>企劃與產品設計　r3xdj、OpenAI Codex</footer><a class="up" href="#top" aria-label="回到頂端">↑</a></main>
<dialog aria-label="操作圖解"><div class="tools"><button id="prev">← 上張</button><span></span><button id="next">下張 →</button><button id="close">關閉</button></div><img alt=""></dialog>
<script>${read('scripts/manual-client.js')}</script></body></html>`
fs.writeFileSync(path.join(out, 'manual.html'), html)
const download = '<a class="btn" href="manual.html" download>儲存完整離線版</a>'
const pdf = fs.existsSync(path.join(out, 'Asterquire.pdf'))
  ? ' <a class="btn" href="Asterquire.pdf" download>下載圖解 PDF</a>'
  : ''
fs.writeFileSync(path.join(out, 'mobile.html'), html.replace('</header>', download + pdf + '</header>'))
console.log(out + '/manual.html', sections.length, 'topics', images, 'images')
