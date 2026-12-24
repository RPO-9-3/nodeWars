import { useEffect, useState } from 'react'
import './Leaderboard.css'

type Leader = {
  place: number
  username: string
  games: number
  wins: number
  draws: number
  losses: number
  points: number
  mine: boolean
}

type Ranking = {
  leaders: Leader[]
  current?: Leader | null
  total: number
}

export default function Leaderboard() {
  const [page, setPage] = useState(1)
  const [revision, refresh] = useState(0)
  const [ranking, setRanking] = useState<Ranking | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/auth/leaderboard?page=' + page, { signal: controller.signal })
        if (!response.ok) throw Error()
        const data: Ranking = await response.json()
        if (!controller.signal.aborted) setRanking(data)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    load()
    return () => controller.abort()
  }, [page, revision])

  function show(next: number) {
    setError(false)
    setRanking(null)
    setPage(next)
    refresh(value => value + 1)
  }

  const pages = Math.ceil((ranking?.total ?? 0) / 10)
  const me = ranking?.current
  return <section className="ranking" aria-labelledby="leaders-title">
    <div className="ranking-title">
      <h2 id="leaders-title">Таблица лидеров</h2>
      <button onClick={() => show(page)} disabled={!ranking && !error}>Обновить</button>
    </div>
    <small>Победа +3 · Ничья +1 · Поражение 0</small>
    {error ? <p role="alert">Не удалось загрузить рейтинг. Попробуйте обновить.</p>
      : !ranking ? <p role="status">Загрузка рейтинга…</p> : <>
        <div className="my-place">
          {me ? <><b>Ваше место · {me.place}</b><span>Очки · {me.points}</span></>
            : <span>Завершите первый матч, чтобы попасть в рейтинг.</span>}
        </div>
        {ranking.total > 0 && <table aria-label="Глобальный рейтинг">
          <thead><tr>
            <th>№</th><th>Игрок</th><th>Игры</th>
            <th className="record">Победы</th><th className="record">Ничьи</th>
            <th className="record">Поражения</th><th>Очки</th>
          </tr></thead>
          <tbody>{ranking.leaders.map(row => <tr key={row.username} className={row.mine ? 'mine' : ''}>
            <td><span data-place={row.place}>{row.place}</span></td>
            <th scope="row">{row.username}
              <small>В {row.wins} · Н {row.draws} · П {row.losses}</small>
            </th>
            <td>{row.games}</td><td className="record">{row.wins}</td>
            <td className="record">{row.draws}</td><td className="record">{row.losses}</td>
            <td>{row.points}</td>
          </tr>)}</tbody>
        </table>}
        {pages > 1 && <nav aria-label="Страницы рейтинга">
          <button disabled={page === 1} onClick={() => show(page - 1)}>Назад</button>
          <span>{page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => show(page + 1)}>Далее</button>
        </nav>}
      </>}
  </section>
}
