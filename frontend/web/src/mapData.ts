export type MapNode = { shield?: boolean, control?: 'home' | 'away', id: string, x: number, row: number, base: 'home' | 'away' | 'neutral' }

export type Match = {
  id: string
  turn: number
  deadline?: number
  timedOut?: boolean
  activeId?: number
  result?: { winnerId?: number, reason: 'surrender' | 'limit' | 'majority', home: number, away: number }
  nodes: MapNode[]
  links: [number, number][]
}

export function mapView(match: Match, selectedId: string) {
  const nodes = match.nodes
  const links = match.links.map(([a, b]) => ({ a: nodes[a], b: nodes[b] }))
  const selected = nodes.find(n => n.id === selectedId) ?? nodes[0]
  const adjacent = links.flatMap(({ a, b }) => a === selected ? [b] : b === selected ? [a] : [])
  return { nodes, links, selected, adjacent }
}
