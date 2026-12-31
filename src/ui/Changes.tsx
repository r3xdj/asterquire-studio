import { createPatch } from 'diff'
import { ArrowUp, ArrowDown } from 'lucide-react'
import { useMemo, useEffect, useRef, useState } from 'react'

export function Changes({ patch, git = false }: { patch: string; git?: boolean }) {
  const lines = useMemo(() => {
    let a = 0,
      b = 0,
      inside = false
    return patch.split('\n').map((line) => {
      const range = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
      if (range) {
        a = Number(range[1])
        b = Number(range[2])
        inside = true
      }
      if (line.startsWith('diff --git ')) inside = false
      const code = inside && /^[ +-]/.test(line)
      const add = code && line.startsWith('+'),
        del = code && line.startsWith('-')
      return {
        line,
        kind: add ? 'added' : del ? 'removed' : code ? 'same' : 'hunk',
        old: code && !add ? a++ : '',
        next: code && !del ? b++ : '',
      }
    })
  }, [patch])
  const box = useRef<HTMLPreElement>(null)
  const [active, setActive] = useState(0)
  const stops = useMemo(
    () =>
      lines.flatMap((line, i) =>
        line.kind === 'added' || line.kind === 'removed'
          ? ['added', 'removed'].includes(lines[i - 1]?.kind)
            ? []
            : [i]
          : [],
      ),
    [lines],
  )
  useEffect(() => {
    setActive(0)
    if (box.current) box.current.scrollTop = 0
  }, [patch])
  function move(delta: number) {
    const i = (active + delta + stops.length) % stops.length
    const row = box.current?.children[stops[i]]
    if (row && box.current)
      box.current.scrollTop +=
        row.getBoundingClientRect().top - box.current.getBoundingClientRect().top - 38
    setActive(i)
  }
  return (
    <div className="patchBox">
      <div className="patchCount">
        <b>＋ {lines.filter((l) => l.kind === 'added').length}</b>
        <b>− {lines.filter((l) => l.kind === 'removed').length}</b>
        {stops.length > 1 && (
          <div className="diffJump">
            <span aria-live="polite">
              變更 {active + 1} / {stops.length}
            </span>
            <button type="button" title="上一處變更" onClick={() => move(-1)}>
              <ArrowUp size={15} />
            </button>
            <button type="button" title="下一處變更" onClick={() => move(1)}>
              <ArrowDown size={15} />
            </button>
          </div>
        )}
      </div>
      <pre
        ref={box}
        className="diff colorPatch"
        aria-label={git ? 'Git 輸出' : '版本差異'}
        tabIndex={0}
      >
        {lines.map((l, i) => (
          <span
            key={i}
            aria-current={stops.length > 1 && stops[active] === i ? 'true' : undefined}
            className={l.kind}
            data-old={l.old}
            data-new={l.next}
          >
            <span>
              {l.line}
              {'\n'}
            </span>
          </span>
        ))}
      </pre>
    </div>
  )
}
export function Comparison({ before, after }: { before: string; after: string }) {
  const patch = useMemo(
    () =>
      before === after
        ? ''
        : createPatch('稿件', before, after, undefined, undefined, { context: 4 })
            .split('\n')
            .slice(4)
            .join('\n'),
    [before, after],
  )
  return patch ? <Changes patch={patch} /> : <p className="mut">兩個版本內容相同</p>
}
