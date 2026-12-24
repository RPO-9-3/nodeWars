import { useRef, useState } from 'react'
import './Profile.css'
import History from './History'

type Stats = {
  id: number
  username: string
  registeredAt: string
  games: number
  wins: number
  losses: number
  draws: number
}

export default function Profile({ username }: { username: string }) {
  const panel = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController | null>(null)
  const [history, setHistory] = useState(false)
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState('')

  async function open() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setHistory(false)
    setStats(null)
    setError('')
    if (!panel.current?.open) panel.current?.showModal()
    try {
      const res = await fetch('/api/auth/profile', { signal: controller.signal })
      if (res.status === 401) return setError('Сессия истекла. Войдите заново.')
      if (!res.ok) throw Error()
      const data: Stats = await res.json()
      if (!controller.signal.aborted) setStats(data)
    } catch {
      if (!controller.signal.aborted) setError('Не удалось загрузить статистику')
    }
  }

  const rate = stats?.games ? Math.round(stats.wins / stats.games * 100) : 0
  return <>
    <button className="profile-link" onClick={open} aria-haspopup="dialog" aria-label={'Профиль игрока ' + username}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/>
      </svg>
      <span>{username}</span>
    </button>
    <dialog className="profile" ref={panel} aria-labelledby="profile-title" onClose={() => { request.current?.abort(); setHistory(false) }}>
      <div className="profile-title">
        <h2 id="profile-title">{history ? 'История матчей' : 'Профиль игрока'}</h2>
        <button aria-label="Закрыть профиль" onClick={() => panel.current?.close()}>×</button>
      </div>
      {history ? <>
        <button className="back" onClick={open}>← К профилю</button>
        <History />
      </> : <>
      {stats ? <>
        <div className="identity">
          <div className="avatar">{stats.username[0].toUpperCase()}</div>
          <div><h3>{stats.username}</h3>
            <small>ID {stats.id} · В игре с {new Date(stats.registeredAt).toLocaleDateString('ru-RU')}</small>
          </div>
        </div>
        <div className="summary"><span>Матчей · {stats.games}</span><b>Победы · {rate}%</b></div>
        <div className="distribution" aria-hidden="true">
          <i style={{ flexGrow: stats.wins }}/><i style={{ flexGrow: stats.draws }}/><i style={{ flexGrow: stats.losses }}/>
        </div>
        <dl>
          <div><dt>Победы</dt><dd>{stats.wins}</dd></div>
          <div><dt>Ничьи</dt><dd>{stats.draws}</dd></div>
          <div><dt>Поражения</dt><dd>{stats.losses}</dd></div>
        </dl>
        {!stats.games && <p>Здесь появятся итоги первой дуэли.</p>}
      </> : <p role="status">{error || 'Загрузка профиля…'}</p>}
      {stats && <button className="history-link" onClick={() => setHistory(true)}>История матчей</button>}
      {(stats || error) && <button className="refresh" onClick={open}>Обновить статистику</button>}
      </>}
    </dialog>
  </>
}
