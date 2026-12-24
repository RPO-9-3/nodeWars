import { useEffect, useState } from 'react'

type Room = { code: string, expiresAt: string }

export default function RoomPanel() {
  const [room, setRoom] = useState<Room | null>(null)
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

  async function create() {
    setPending(true)
    setMessage('')
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      })
      if (res.ok) setRoom(await res.json())
      else if (res.status === 401) setMessage('Сессия истекла. Войдите заново.')
      else setMessage('Не удалось создать комнату. Попробуйте ещё раз.')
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
      <small>Действует до {new Date(room.expiresAt).toLocaleTimeString('ru-RU')}</small>
      <button onClick={() => copy(room.code)}>Скопировать код</button>
    </> : <button disabled={pending} onClick={create}>
      {pending ? 'Создаём…' : 'Создать комнату'}
    </button>}
    {message && <small>{message}</small>}
  </section>
}
