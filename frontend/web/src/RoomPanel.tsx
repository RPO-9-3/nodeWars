import type { Match } from './mapData'
import Board from './Board'
import { useEffect, useState } from 'react'

type Room = { serverNow?: number, match?: Match, ownerId: number, ownerName: string, guestId?: number, guestName?: string, ownerReady?: boolean, guestReady?: boolean, status: 'waiting' | 'ready' | 'playing' | 'finished', code: string, expiresAt: string }

export default function RoomPanel({ playerId }: { playerId: number }) {
  const [clockOffset, setClockOffset] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [moving, setMoving] = useState(false)
  const [room, setRoom] = useState<Room | null>(null)
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')

  const deadline = room?.match?.deadline
  useEffect(() => {
    if (!deadline) return
    const tick = window.setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(tick)
  }, [deadline])

  useEffect(() => {
    if (!room) return
    const timer = window.setTimeout(() => {
      setRoom(null)
      setMessage('Срок действия кода истёк')
    }, Date.parse(room.expiresAt) - Date.now() - clockOffset)
    return () => clearTimeout(timer)
  }, [room, clockOffset])

  const [connection, setConnection] = useState('Подключение…')
  const roomCode = room?.code
  useEffect(() => {
    if (pending) return
    const controller = new AbortController()
    const { signal } = controller
    let socket: WebSocket | undefined
    let timer: number
    let retries = 0

    function retry() {
      if (signal.aborted) return
      setConnection('Восстанавливаем связь…')
      timer = window.setTimeout(restore, Math.min(1000 * 2 ** retries++, 15000))
    }

    async function restore() {
      try {
        const res = await fetch('/api/rooms/current', { signal })
        if (signal.aborted) return
        if (res.status === 401) {
          setRoom(null)
          setMessage('Сессия истекла. Войдите заново.')
          return
        }
        if (!res.ok) throw Error()
        const current: Room | null = res.status === 204 ? null : await res.json()
        if (signal.aborted) return
        setRoom(current)
        if (current && current.code === roomCode) connect()
      } catch { retry() }
    }

    function connect() {
      const url = new URL('/api/rooms/ws', window.location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      socket = new WebSocket(url)
      socket.onmessage = event => {
        if (signal.aborted) return
        retries = 0
        setConnection('На связи')
        const next: Room | null = JSON.parse(event.data)
        if (next?.serverNow) {
          const local = Date.now()
          setClockOffset(next.serverNow - local)
          setNow(local)
        }
        setRoom(current => current?.match && next?.match && current.match.id === next.match.id &&
          current.match.turn > next.match.turn ? current : next)
      }
      socket.onclose = retry
    }

    if (roomCode) connect()
    else restore()
    return () => {
      controller.abort()
      clearTimeout(timer)
      socket?.close()
    }
  }, [pending, roomCode])

  async function enter(join: boolean) {
    setPending(true)
    setMessage('')
    try {
      const res = await fetch(join ? '/api/rooms/join' : '/api/rooms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(join ? { code: code.trim() } : {}),
      })
      if (res.ok) setRoom(await res.json())
      else if (res.status === 401) setMessage('Сессия истекла. Войдите заново.')
      else if (res.status === 400) setMessage('Проверьте код комнаты')
      else if (res.status === 404) setMessage('Комната не найдена или код истёк')
      else if (res.status === 409) {
        const { error } = await res.json()
        setMessage(error === 'busy' ? 'Вы уже в другой комнате' : 'Комната заполнена')
      } else setMessage('Сервер недоступен. Попробуйте ещё раз.')
    } catch {
      setMessage('Нет связи с игровым сервером')
    } finally { setPending(false) }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setMessage('Код скопирован')
    } catch { setMessage('Выделите и скопируйте код вручную') }
  }

  async function change(action: 'ready' | 'cancel' | 'leave' | 'surrender') {
    if (!room) return
    if (action === 'surrender' && !window.confirm('Сдаться? Сопернику будет засчитана победа.')) return
    setPending(true)
    setMessage('')
    try {
      const res = await fetch('/api/rooms/lobby', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: room.code, action, matchId: room.match?.id }),
      })
      if (res.ok) setRoom(await res.json())
      else setMessage('Состояние комнаты изменилось. Обновите страницу.')
    } catch { setMessage('Нет связи с игровым сервером') }
    finally { setPending(false) }
  }

  async function move(match: Match, action: 'capture' | 'fortify' | 'pass', target?: string) {
    setMoving(true)
    setMessage('')
    try {
      const res = await fetch('/api/rooms/lobby', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: room?.code, action, target, matchId: match.id, turn: match.turn }),
      })
      if (res.status === 422) {
        setMessage(action === 'fortify' ? 'Этот узел нельзя укрепить' : 'Этот узел нельзя атаковать')
        return
      }
      if (!res.ok && res.status !== 409) throw Error()
      const latest: Room | null = await res.json()
      setRoom(current => current?.match?.id === match.id && latest?.match?.id === match.id &&
        (latest.match.turn > current.match.turn || latest.match.result) ? latest : current)
      if (!res.ok) setMessage('Ход уже изменился')
    } catch { setMessage('Не удалось подтвердить ход') }
    finally { setMoving(false) }
  }

  const owner = room?.ownerId === playerId
  const ready = owner ? room?.ownerReady : room?.guestReady
  const playing = room?.status === 'playing'
  const leave = <button className="leave" disabled={pending} onClick={() => change('leave')}>
    {owner ? 'Закрыть комнату' : 'Покинуть комнату'}
  </button>

  const match = room?.match
  if (room && playing && !match) return <div className="matchbar">Комната создана до обновления игры. Создайте новую комнату. {leave}</div>
  if (room && match?.result) {
    const { winnerId, reason, home, away } = match.result
    const draw = winnerId === undefined
    const won = winnerId === playerId
    const explanation = reason === 'surrender' ? (won ? 'Соперник сдался' : 'Вы сдались') :
      reason === 'majority' ? 'Большинство узлов под контролем одного игрока' :
      draw ? 'После 60 ходов счёт равный' : 'Победа по числу узлов после 60 ходов'
    return <section className="room-panel result" aria-live="polite">
      <div className="kicker">МАТЧ ЗАВЕРШЁН · ХОД {match.turn}</div>
      <h1 className={draw ? '' : won ? 'won' : 'lost'}>{draw ? 'Ничья' : won ? 'Победа' : 'Поражение'}</h1>
      <p>{explanation}</p>
      <div className="seats">
        <article><small>Вы · {owner ? room.ownerName : room.guestName}</small><h2>{owner ? home : away}</h2></article>
        <article><small>Соперник · {owner ? room.guestName : room.ownerName}</small><h2>{owner ? away : home}</h2></article>
      </div>
      <p>Подконтрольные узлы с учётом баз</p>
      {message && <p role="status">{message}</p>}
      <button disabled={pending} onClick={() => change('leave')}>Вернуться в лобби</button>
    </section>
  }
  const remaining = deadline ? Math.min(5000, Math.max(0, deadline - now - clockOffset)) : 0
  const canMove = (!deadline || remaining > 0) && !moving && !pending && connection === 'На связи' && match?.activeId === playerId
  if (room && playing && match) return <>
    <div className="matchbar">
      <b>{room.ownerName} · {room.guestName}</b>
      <span aria-live="polite">Ход {match.turn} · {match.activeId === playerId ? 'Ваш ход' : 'Ход соперника'}</span>
      {deadline ? <div className="turn-clock" data-urgent={remaining <= 2000} role="timer">
        <b>{Math.ceil(remaining / 1000)} с</b>
        <progress max={5000} value={remaining} aria-label="Осталось времени на ход" />
      </div> : <small>Таймер включится после хода</small>}
      <button disabled={!canMove}
        onClick={() => move(match, 'pass')}>Передать ход</button>
      <small>{connection}</small>
      <button className="leave" disabled={pending || moving} onClick={() => change('surrender')}>Сдаться</button>
    </div>
    {message && <p role="status">{message}</p>}
    <small className="objective">Цель — 15 узлов с базой. После 60 ходов побеждает игрок с большим числом узлов.</small>
    {match.timedOut && <small className="timeout-note">Время предыдущего хода истекло</small>}
    <Board key={match.id} guest={!owner} match={match} canMove={canMove} act={(action, id) => move(match, action, id)} />
  </>

  return <section className="room-panel">
    <div className="kicker">ДУЭЛЬ · 1 НА 1</div>
    <h1>Игровое лобби</h1>
    {room ? <>
      <div className="invite">
        <div><small>Код комнаты</small><strong>{room.code}</strong></div>
        <button className="secondary" onClick={() => copy(room.code)}>Скопировать код</button>
        <div><small>{connection}</small><small>До {new Date(room.expiresAt).toLocaleTimeString('ru-RU')}</small></div>
      </div>
      <div className="seats" aria-live="polite">
        {[{ id: room.ownerId, name: room.ownerName, ready: room.ownerReady },
          { id: room.guestId, name: room.guestName, ready: room.guestReady }].map((seat, i) =>
          <article key={i} className={seat.id ? '' : 'vacant'}>
            <small>{i ? 'Гость' : 'Создатель'}{seat.id === playerId && ' · Вы'}</small>
            <div className="avatar">{seat.id ? seat.name?.[0]?.toUpperCase() || 'N' : '?'}</div>
            <h2>{seat.id ? seat.name || 'Игрок ' + seat.id : 'Свободное место'}</h2>
            <span className={seat.ready ? 'confirmed' : ''}>
              {!seat.id ? 'Ждём подключения' : seat.ready ? '✓ Готов' : 'Не готов'}
            </span>
          </article>)}
      </div>
      <p>{room.guestId ? 'Оба игрока в комнате · 2/2' : 'Ждём соперника · 1/2'}</p>
      <small>{room.guestId ? 'Поле откроется, когда оба игрока подтвердят готовность.' : 'Отправьте код комнаты сопернику.'}</small>
      <div className="actions">
        <button disabled={pending || !room.guestId || connection !== 'На связи'}
          onClick={() => change(ready ? 'cancel' : 'ready')}>
          {ready ? 'Отменить готовность' : 'Я готов'}
        </button>
        {leave}
      </div>
    </> : <div className="seats">
      <article>
        <svg viewBox="0 0 240 96" aria-hidden="true">
          <path d="M20 48 70 14 120 48 170 14 220 48 170 82 120 48 70 82 20 48H220M70 14V82M170 14V82" />
          {[[20,48],[70,14],[70,82],[120,48],[170,14],[170,82],[220,48]].map(([x,y]) =>
            <circle key={x+'-'+y} cx={x} cy={y} r={x === 120 ? 12 : 7} />)}
        </svg>
        <h2>Своя комната</h2>
        <p>Получите код и пригласите друга на дуэль.</p>
        <button disabled={pending} onClick={() => enter(false)}>Создать комнату</button>
      </article>
      <form className="join-room" onSubmit={e => { e.preventDefault(); enter(true) }}>
        <h2>Есть приглашение?</h2>
        <p>Введите шесть символов из приглашения.</p>
        <label>Код комнаты
          <input placeholder="ABCDEF" autoComplete="off" value={code} required minLength={6} maxLength={6}
            disabled={pending} onChange={e => setCode(e.target.value.toUpperCase())} />
        </label>
        <button disabled={pending} className="secondary">Войти по коду</button>
      </form>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>
}
