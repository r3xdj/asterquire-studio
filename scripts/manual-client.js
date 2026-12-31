const $ = (s) => document.querySelector(s)
const topics = [...document.querySelectorAll('details')]
const groups = [...document.querySelectorAll('section')]
const pics = [...document.querySelectorAll('.pic')]
const q = $('input'),
  d = $('dialog')
const norm = (s) => s.toLowerCase().replace(/[\s+]/g, '')
const index = topics.map((e) =>
  norm(e.textContent + ' ' + Array.from(e.querySelectorAll('img'), (i) => i.alt).join(' ')),
)
let current = 0
const titles = topics.map((e) => norm(e.querySelector('summary').firstChild.textContent))
const results = () => {
  const key = norm(q.value)
  if (!key) return topics
  const exact = [],
    headings = [],
    body = []
  topics.forEach((topic, i) => {
    if (titles[i] === key) exact.push(topic)
    else if (titles[i].includes(key)) headings.push(topic)
    else if (index[i].includes(key)) body.push(topic)
  })
  return [...exact, ...headings, ...body]
}
function show(target, scroll = true) {
  const matches = results()
  const searching = !!norm(q.value)
  const topic = topics.includes(target) && matches.includes(target) ? target : null
  const group = groups.includes(target) ? target : null
  current = topic ? matches.indexOf(topic) : -1
  for (const t of topics) {
    t.hidden = topic ? t !== topic : !matches.includes(t) || (group && !group.contains(t))
    t.open = t === topic
  }
  for (const g of groups) g.hidden = !g.querySelector('details:not([hidden])')
  $('main').classList.toggle('reading', !!topic)
  $('.start').hidden = searching || !!topic || !!group
  $('#count').textContent = searching
    ? matches.length
      ? '找到 ' + matches.length + ' 個主題'
      : '沒有相符內容，試試「圖片」「預覽」或「Git」。'
    : ''
  $('#pager').hidden = !topic
  $('#where').textContent = topic ? current + 1 + ' / ' + matches.length : ''
  $('#before').disabled = current <= 0
  $('#after').disabled = current < 0 || current === matches.length - 1
  for (const a of document.querySelectorAll('nav a')) {
    const on = topic?.closest('section').id === a.hash.slice(1) || group?.id === a.hash.slice(1)
    if (on) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  if (scroll) window.scrollTo(0, 0)
}
function go(target) {
  const id = target?.id || 'top'
  const url = '#' + encodeURIComponent(id)
  if (location.hash !== url) history.pushState(null, '', url)
  show(target)
}
function readAddress() {
  let id = ''
  try {
    id = decodeURIComponent(location.hash.slice(1))
  } catch {}
  const target = document.getElementById(id)
  if (target && !results().includes(target)) q.value = ''
  show(target)
}
window.onhashchange = readAddress
for (const t of topics)
  t.querySelector('summary').onclick = (e) => {
    e.preventDefault()
    go(t.open ? null : t)
  }
document.querySelectorAll('a[href^="#"]').forEach(
  (a) =>
    (a.onclick = (e) => {
      e.preventDefault()
      if (a.classList.contains('up')) {
        scrollTo(0, 0)
        return
      }
      q.value = ''
      go(document.getElementById(decodeURIComponent(a.hash.slice(1))))
    }),
)
function filter() {
  if (location.hash !== '#top') history.replaceState(null, '', '#top')
  show(null)
}
q.oninput = filter
$('#clear').onclick = () => {
  q.value = ''
  filter()
  q.focus()
}
$('#contents').onclick = () => go(null)
function turn(step) {
  const target = results()[current + step]
  if (target) go(target)
}
$('#before').onclick = () => turn(-1)
$('#after').onclick = () => turn(1)
readAddress()
let idx = 0
function photo(i) {
  idx = (i + pics.length) % pics.length
  d.classList.remove('zoom')
  const im = pics[idx].querySelector('img')
  $('dialog img').src = im.src
  $('dialog img').alt = im.alt
  $('.tools span').textContent = idx + 1 + ' / ' + pics.length
  if (!d.open) d.showModal()
}
pics.forEach((b, i) => (b.onclick = () => photo(i)))
$('#next').onclick = () => photo(idx + 1)
$('#prev').onclick = () => photo(idx - 1)
$('#close').onclick = () => d.close()
d.onkeydown = (e) => {
  if (e.key === 'ArrowRight') photo(idx + 1)
  if (e.key === 'ArrowLeft') photo(idx - 1)
}
d.onclick = (e) => {
  if (e.target === d) d.close()
}
document.addEventListener('keydown', (e) => {
  if (d.open || e.isComposing) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    q.focus()
    q.select()
  }
  if (e.key === 'Escape' && q.value) {
    e.preventDefault()
    q.value = ''
    filter()
    q.focus()
  }
  if (e.key === 'Enter' && e.target === q) {
    e.preventDefault()
    const first = results()[0]
    if (first) {
      go(first)
      first.querySelector('summary').focus({ preventScroll: true })
    }
  }
  if (
    current >= 0 &&
    e.target !== q &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    ['ArrowRight', 'ArrowLeft'].includes(e.key)
  ) {
    e.preventDefault()
    turn(e.key === 'ArrowRight' ? 1 : -1)
  }
})
d.querySelector('img').onclick = () => d.classList.toggle('zoom')
