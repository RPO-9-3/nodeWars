// Half-step horizontal coordinates keep the staggered rows on an integer grid.
export const nodes = [5, 6, 7, 6, 5].flatMap((width, row) =>
  Array.from({ length: width }, (_, col) => {
    const x = 7 - width + 2 * col
    const base = row === 2 && x === 0 ? 'home' : row === 2 && x === 12 ? 'away' : 'neutral'
    return { id: 'ABCDE'[row] + (col + 1), x, row, base } as const
  }),
)

export const links = nodes.flatMap((a, i) =>
  nodes.slice(i + 1).filter(b => {
    const dx = Math.abs(a.x - b.x)
    return a.row === b.row ? dx === 2 : b.row === a.row + 1 && dx === 1
  }).map(b => ({ a, b })),
)

export function neighbors(id: string) {
  return links.flatMap(({ a, b }) => a.id === id ? [b] : b.id === id ? [a] : [])
}
