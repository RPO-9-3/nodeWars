import { useLayoutEffect, useState } from 'react'
import { mapView, type Match, type MapNode } from './mapData'
import './Board.css'

const bases = { home: 'Ваша база', away: 'База соперника', neutral: 'Нейтральный узел' }
const px = (x: number) => 50 + x * 50
const py = (row: number) => 50 + row * 86

type Props = {
  names: [string | undefined, string | undefined]
  remaining: number
  connection: string
  message: string
  busy: boolean
  myTurn: boolean
  pass: () => void
  surrender: () => void
  guest: boolean
  match: Match
  canMove: boolean
  act: (action: 'capture' | 'fortify', id: string) => void
}

export default function Board(props: Props) {
  const { guest, match, canMove, act, names, remaining, myTurn } = props
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [])
  function side(node: MapNode) {
    const control = node.control ?? node.base
    if (!guest || control === 'neutral') return control
    return control === 'home' ? 'away' : 'home'
  }
  function label(node: MapNode) {
    if (!node.control) return bases[side(node)]
    return (side(node) === 'home' ? 'Ваш узел' : 'Узел соперника') + (node.shield ? ' · Щит активен' : '')
  }
  const [selectedId, select] = useState(() => match.nodes.find(n => n.base === (guest ? 'away' : 'home'))!.id)
  const { nodes, links, selected, adjacent } = mapView(match, selectedId)
  const targets = new Set<MapNode>()
  for (const { a, b } of links) {
    if (side(a) === 'home' && b.base === 'neutral' && side(b) !== 'home') targets.add(b)
    if (side(b) === 'home' && a.base === 'neutral' && side(a) !== 'home') targets.add(a)
  }
  const own = selected.base === 'neutral' && side(selected) === 'home'
  const allowed = own ? !selected.shield : targets.has(selected)
  function score(team: 'home' | 'away', name: string | undefined) {
    const count = nodes.filter(n => side(n) === team).length
    return <div className={'score ' + team}>
      <div className="score-name"><small>{team === 'home' ? 'Вы' : 'Соперник'}</small>
        <b title={name}>{name || 'Игрок'}</b>
      </div>
      <div className="points">{count}<small> / 15</small></div>
      <div className="segments" aria-hidden="true">
        {Array.from({ length: 15 }, (_, i) => <i key={i} className={i < count ? 'filled' : ''} />)}
      </div>
    </div>
  }
  return <section className="board">
    <div className="duel">
      {score('home', names[0])}
      <div className="turn" data-mine={myTurn}>
        {match.deadline && <div className="turn-clock" data-urgent={remaining <= 2000} role="timer">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="21" />
            <circle cx="24" cy="24" r="21" pathLength="5000" strokeDasharray={remaining + ' 5000'} />
          </svg>
          <b>{Math.ceil(remaining / 1000)} с</b>
        </div>}
        <span aria-live="polite">Ход {match.turn} · {myTurn ? 'Ваш ход' : 'Ход соперника'}</span>
      </div>
      {score('away', names[1])}
    </div>
    {props.message && <p className="notice" role="status">{props.message}</p>}
    <div className="arena">
      <div className="map-title">
        <h1>Карта сети</h1>
        <small>{match.timedOut ? 'Время хода истекло' : 'Свободно · ' + nodes.filter(n => side(n) === 'neutral').length}</small>
        <small className={props.connection === 'На связи' ? 'online' : ''}>● {props.connection}</small>
      </div>
      <div className="network">
        <svg viewBox="0 0 700 444" aria-hidden="true">
          {links.map(({ a, b }) => <line key={a.id + b.id}
            x1={px(a.x)} y1={py(a.row)} x2={px(b.x)} y2={py(b.row)}
            className={a === selected || b === selected ? 'active' : side(a) === side(b) ? side(a) : ''} />)}
        </svg>
        {nodes.map(n => <button key={n.id}
          className={'node ' + side(n) + (n.control ? ' claimed' : '') + (n.shield ? ' shielded' : '') + (canMove && targets.has(n) ? ' target' : '')}
          style={{ left: px(n.x) / 7 + '%', top: py(n.row) / 444 * 100 + '%' }}
          aria-label={n.id + ' · ' + label(n)} aria-pressed={selected === n}
          onClick={() => select(n.id)}>{n.id}</button>)}
      </div>
      <div className="legend">
        <span className="base-key">База</span>
        <span className="target-key">Цель</span>
        <span className="shield-key">Щит</span>
        <span className="path-key">Связь</span>
      </div>
    </div>
    <aside>
      <div className="selection">
        <h2 className={side(selected)}>{selected.id}</h2>
        <div><small>ВЫБРАННЫЙ УЗЕЛ</small><b>{label(selected)}</b></div>
      </div>
      <div className="commands">
      <button className="capture" disabled={!canMove || !allowed}
        onClick={() => act(own ? 'fortify' : 'capture', selected.id)}>
        {own ? selected.shield ? 'Узел укреплён' : 'Укрепить узел' : selected.shield ? 'Снять щит' : 'Захватить узел'}
      </button>
      <button className="pass" disabled={!canMove} onClick={props.pass}>Передать ход</button>
      </div>
      <p>{!canMove ? 'Ожидайте своего хода.' : selected.base !== 'neutral' ? 'Базы защищены. Выберите узел с пунктирным кольцом.' :
        own ? selected.shield ? 'Щит выдержит одну атаку. Второй щит поставить нельзя.' : 'Потратьте ход, чтобы защитить узел от одной атаки.' :
        targets.has(selected) ? selected.shield ? 'Атака снимет щит и завершит ход. Узел останется у соперника.' : 'После захвата ход перейдёт сопернику.' :
        'Нужна прямая связь с вашим узлом или базой.'}</p>

      <h3>Соседние узлы · {adjacent.length}</h3>
      <div className="routes">
        {adjacent.map(n => <button key={n.id} className={side(n)} onClick={() => select(n.id)}>{n.id}</button>)}
      </div>

      <div className="goal"><b>До 15 узлов</b>
        <small>База входит в счёт. После 60 ходов побеждает игрок с большим числом узлов.</small>
      </div>
      <button className="leave" disabled={props.busy} onClick={props.surrender}>Сдаться</button>
    </aside>
  </section>
}
