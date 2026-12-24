import { useState } from 'react'
import { mapView, type Match } from './mapData'
import './Board.css'

const labels = { home: 'Ваша база', away: 'База соперника', neutral: 'Нейтральный узел' }
const px = (x: number) => 50 + x * 50
const py = (row: number) => 50 + row * 86

export default function Board({ guest, match }: { guest: boolean, match: Match }) {
  const side = (base: Match['nodes'][number]['base']) => !guest || base === "neutral" ? base : base === "home" ? "away" : "home"
  const [selectedId, select] = useState(() => match.nodes.find(n => side(n.base) === 'home')!.id)
  const { nodes, links, selected, adjacent } = mapView(match, selectedId)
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
          className={'node ' + side(n.base) + (adjacent.includes(n) ? ' nearby' : '')}
          style={{ left: px(n.x) / 7 + '%', top: py(n.row) / 444 * 100 + '%' }}
          aria-label={n.id + ' · ' + labels[side(n.base)]} aria-pressed={selected === n}
          onClick={() => select(n.id)}>{n.id}</button>)}
      </div>
      <div className="legend">
        <span className="home">Ваша база</span><span>Нейтральные</span>
        <span className="away">База соперника</span>
      </div>
    </div>
    <aside>
      <small>ВЫБРАННЫЙ УЗЕЛ</small>
      <h2 className={side(selected.base)}>{selected.id}</h2>
      <div>{labels[side(selected.base)]}</div>
      <h3>Соседние узлы · {adjacent.length}</h3>
      <div className="routes">
        {adjacent.map(n => <button key={n.id} onClick={() => select(n.id)}>{n.id}</button>)}
      </div>
      <p>Выберите узел на карте или в списке, чтобы увидеть его связи.</p>
    </aside>
  </section>
}
