import { useState } from 'react'
import { mapView, type Match, type MapNode } from './mapData'
import './Board.css'

const bases = { home: 'Ваша база', away: 'База соперника', neutral: 'Нейтральный узел' }
const px = (x: number) => 50 + x * 50
const py = (row: number) => 50 + row * 86

type Props = {
  guest: boolean
  match: Match
  canMove: boolean
  act: (action: 'capture' | 'fortify', id: string) => void
}

export default function Board({ guest, match, canMove, act }: Props) {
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
  return <section className="board">
    <div className="heading">
      <h1>Карта сети</h1>
      <small>{nodes.length} узлов · {links.length} связей</small>
    </div>
    <div className="arena">
      <div className="network">
        <svg viewBox="0 0 700 444" aria-hidden="true">
          {links.map(({ a, b }) => <line key={a.id + b.id}
            x1={px(a.x)} y1={py(a.row)} x2={px(b.x)} y2={py(b.row)}
            className={a === selected || b === selected ? 'active' : ''} />)}
        </svg>
        {nodes.map(n => <button key={n.id}
          className={'node ' + side(n) + (n.control ? ' claimed' : '') + (n.shield ? ' shielded' : '') + (canMove && targets.has(n) ? ' target' : '')}
          style={{ left: px(n.x) / 7 + '%', top: py(n.row) / 444 * 100 + '%' }}
          aria-label={n.id + ' · ' + label(n)} aria-pressed={selected === n}
          onClick={() => select(n.id)}>{n.id}</button>)}
      </div>
      <div className="legend">
        <span className="home">Ваши · {nodes.filter(n => side(n) === 'home').length}</span><span>Свободные · {nodes.filter(n => side(n) === 'neutral').length}</span>
        <span className="away">Соперник · {nodes.filter(n => side(n) === 'away').length}</span>
      </div>
    </div>
    <aside>
      <small>ВЫБРАННЫЙ УЗЕЛ</small>
      <h2 className={side(selected)}>{selected.id}</h2>
      <div>{label(selected)}</div>
      <button className="capture" disabled={!canMove || !allowed}
        onClick={() => act(own ? 'fortify' : 'capture', selected.id)}>
        {own ? selected.shield ? 'Узел укреплён' : 'Укрепить узел' : selected.shield ? 'Снять щит' : 'Захватить узел'}
      </button>
      <p>{!canMove ? 'Ожидайте своего хода.' : selected.base !== 'neutral' ? 'Базы защищены. Выберите узел с пунктирным кольцом.' :
        own ? selected.shield ? 'Щит выдержит одну атаку. Второй щит поставить нельзя.' : 'Потратьте ход, чтобы защитить узел от одной атаки.' :
        targets.has(selected) ? selected.shield ? 'Атака снимет щит и завершит ход. Узел останется у соперника.' : 'После захвата ход перейдёт сопернику.' :
        'Нужна прямая связь с вашим узлом или базой.'}</p>
      <small>Чтобы поставить щит, выберите свой захваченный узел.</small>
      <h3>Соседние узлы · {adjacent.length}</h3>
      <div className="routes">
        {adjacent.map(n => <button key={n.id} onClick={() => select(n.id)}>{n.id}</button>)}
      </div>

    </aside>
  </section>
}
