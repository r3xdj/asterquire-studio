import { continueCards } from '../shared/continue-writing'
import { useStudio } from './studio'
import { isEnglish } from './i18n'
import { Smartphone } from 'lucide-react'

export function ContinueWriting() {
  const s = useStudio()
  const seen = s.prefs.handledRequests ?? []
  const requests = continueCards(s.stateLink, s.prefs.cards, seen)
  if (!s.editable || !requests.length) return null
  const { card, key } = requests[0]
  function handle(open: boolean) {
    s.prefs.handledRequests = [...seen.slice(-1999), key]
    s.persist()
    if (open) {
      s.boardFocus = card.id
      s.openRequestedCard = card.id
      s.go('board')
    }
    s.update()
  }
  const en = isEnglish()
  return (
    <section className="box" aria-live="polite">
      <div className="row wrap">
        <Smartphone aria-hidden="true" />
        <strong>
          {en ? 'Continue from your phone' : '接續手機上的靈感'} · {requests.length}
        </strong>
        <span className="grow" style={{ overflowWrap: 'anywhere' }}>
          {card.title}
        </span>
        <button type="button" className="primary" onClick={() => handle(true)}>
          {en ? 'Open card' : '開啟卡片'}
        </button>
        <button type="button" onClick={() => handle(false)}>
          {en ? 'Dismiss on this device' : '在這台裝置略過'}
        </button>
      </div>
      <small>
        {en
          ? 'Opens the planning card. Nothing will be published.'
          : '只會開啟計畫卡，不會建立或發布文章。'}
      </small>
    </section>
  )
}
