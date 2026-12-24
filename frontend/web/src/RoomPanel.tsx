import { useEffect, useState } from 'react'

type Room = { status: 'waiting' | 'ready', code: string, expiresAt: string }

export default function RoomPanel() {
  const [room, setRoom] = useState<Room | null>(null)
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!room) return
    const timer = window.setTimeout(() => {
      setRoom(null)
      setMessage('Срок действия кода истёк')
    }, Date.parse(room.expiresAt) - Date.now())
    return () => clearTimeout(timer)
  }, [room])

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
        setRoom(JSON.parse(event.data))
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

  return <section className="room-panel" aria-live="polite">
    {room ? <>
      <div>Код комнаты <strong>{room.code}</strong></div>
      <span>{room.status === 'ready' ? 'Оба игрока в комнате · 2/2' : 'Ждём соперника · 1/2'}</span>
      <small>{connection}</small>
      <small>Действует до {new Date(room.expiresAt).toLocaleTimeString('ru-RU')}</small>
      <button onClick={() => copy(room.code)}>Скопировать код</button>
    </> : <>
      <button disabled={pending} onClick={() => enter(false)}>
        Создать комнату
      </button>
      <form className="join-room" onSubmit={e => { e.preventDefault(); enter(true) }}>
        <input aria-label="Код комнаты" placeholder="Код комнаты" autoComplete="off"
          value={code} required minLength={6} maxLength={6} disabled={pending}
          onChange={e => setCode(e.target.value.toUpperCase())} />
        <button disabled={pending}>Войти по коду</button>
      </form>
    </>}
    {message && <small>{message}</small>}
  </section>
}
