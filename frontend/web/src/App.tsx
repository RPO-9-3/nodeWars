import Profile from './Profile'
import RoomPanel from './RoomPanel'
import { useEffect, useState, type FormEvent } from 'react'
import './App.css'

type Player = { id: number, username: string }

export default function App() {
  const [player, setPlayer] = useState<Player | null>(null)
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/auth/me', { signal: controller.signal })
      .then(async res => {
        if (res.ok) setPlayer(await res.json())
        else if (res.status !== 401) throw Error()
      })
      .catch(() => { if (!controller.signal.aborted) setError('Сервер недоступен') })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const action = player ? 'logout' : register ? 'register' : 'login'
      const res = await fetch('/api/auth/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (res.ok) setPlayer(player ? null : await res.json())
      else if (res.status === 409) setError('Имя уже занято')
      else if (res.status === 401) setError('Неверное имя или пароль')
      else if (res.status === 400) setError('Проверьте имя и пароль. Максимум для пароля — 72 байта.')
      else setError('Не удалось выполнить запрос')
    } catch {
      setError('Нет связи с сервером')
    } finally { setBusy(false) }
  }

  if (player) return <main className="game">
    <header>
      <div className="brand"><span>⬡</span> NodeWars</div>
      <Profile username={player.username} />
      <form onSubmit={submit}><button disabled={busy}>Выйти</button></form>
    </header>
    {error && <p role="alert">{error}</p>}
    <RoomPanel playerId={player.id} />
  </main>

  return <main>
    <div className="brand"><span>⬡</span> NodeWars</div>
    <form onSubmit={submit}>
      <h1>{register ? 'Создать аккаунт' : 'Вход в игру'}</h1>
        <label>Имя игрока
          <input required name="username" autoComplete="username" pattern="[a-zA-Z0-9_]{3,24}" />
          <small>3–24 символа · латиница, цифры и _</small>
        </label>
        <label>Пароль
          <input key={String(register)} required name="password" type="password" minLength={8}
            autoComplete={register ? 'new-password' : 'current-password'} />
          <small>От 8 символов</small>
        </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Подождите…' : register ? 'Зарегистрироваться' : 'Войти'}</button>
      <button className="switch" type="button" disabled={busy}
        onClick={() => { setRegister(!register); setError('') }}>
        {register ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}
      </button>
    </form>
  </main>
}
