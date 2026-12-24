import { useEffect, useState } from 'react'

const outcomes = { win: 'Победа', loss: 'Поражение', draw: 'Ничья' }
const reasons = { majority: 'Большинство узлов', limit: 'Лимит ходов', surrender: 'Сдача' }

type Entry = {
  id: string
  finishedAt: string
  opponent: string
  outcome: keyof typeof outcomes
  myNodes: number
  opponentNodes: number
  turns: number
  reason: keyof typeof reasons
}

const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

export default function History() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [before, setBefore] = useState('')
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function read() {
      try {
        const res = await fetch('/api/auth/history?before=' + encodeURIComponent(before), {
          signal: controller.signal,
        })
        if (!res.ok) throw Error()
        const page: { matches: Entry[], hasMore: boolean } = await res.json()
        if (controller.signal.aborted) return
        setEntries(previous => [...previous, ...page.matches])
        setMore(page.hasMore)
      } catch {
        if (!controller.signal.aborted) setError('Не удалось загрузить матчи')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    read()
    return () => controller.abort()
  }, [before, retry])

  return <section className="history">
    {!loading && !error && !entries.length && <p>Пока нет завершённых матчей.</p>}
    {!!entries.length && <small>Сначала указан ваш счёт. Время местное.</small>}
    {entries.map(game => <article key={game.id} className={game.outcome}>
      <div><b>{outcomes[game.outcome]}</b>
        <time dateTime={game.finishedAt}>{date.format(new Date(game.finishedAt))}</time>
      </div>
      <div><strong>{game.opponent}</strong><span>{game.myNodes} : {game.opponentNodes}</span></div>
      <small>Ходов · {game.turns} · {game.reason === 'surrender'
        ? game.outcome === 'win' ? 'Соперник сдался' : 'Вы сдались'
        : reasons[game.reason]}</small>
    </article>)}
    {loading && <p role="status">Загрузка матчей…</p>}
    {error && <><p role="alert">{error}</p><button onClick={() => {
      setLoading(true)
      setError('')
      setRetry(retry + 1)
    }}>Повторить</button></>}
    {more && !loading && !error && <button onClick={() => {
      setLoading(true)
      setBefore(entries[entries.length - 1].id)
    }}>Показать ещё</button>}
  </section>
}
