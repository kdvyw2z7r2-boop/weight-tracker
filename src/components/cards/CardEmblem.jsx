/**
 * Emblèmes des deux lignes, dessinés pour l'app (formes simples, aucun logo officiel) :
 * une silhouette de chauve-souris géométrique et une toile d'araignée.
 */
const BAT_PATH =
  'M1.5 9.2C4.6 8.3 7.4 8.8 9 10.4L10.1 7.9 11.1 9.6H12.9L13.9 7.9 15 10.4C16.6 8.8 19.4 8.3 22.5 9.2 20.6 10.2 20 11.8 20.2 13.6 18.7 12.6 16.8 12.8 15.7 13.9 14.6 15 13.4 15.9 12 17.6 10.6 15.9 9.4 15 8.3 13.9 7.2 12.8 5.3 12.6 3.8 13.6 4 11.8 3.4 10.2 1.5 9.2Z'

const WEB_SPOKES = Array.from({ length: 8 }, (_, index) => {
  const angle = (index * Math.PI) / 4
  return [12 + Math.cos(angle) * 10, 12 + Math.sin(angle) * 10]
})
const ring = (radius) =>
  WEB_SPOKES.map(([x, y], index) => {
    const px = 12 + ((x - 12) * radius) / 10
    const py = 12 + ((y - 12) * radius) / 10
    return `${index ? 'L' : 'M'}${px.toFixed(2)} ${py.toFixed(2)}`
  }).join(' ') + 'Z'

function CardEmblem({ line, className = '', title }) {
  const aria = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true }
  if (line === 'spider') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" {...aria}>
        {WEB_SPOKES.map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M12 12L${x.toFixed(2)} ${y.toFixed(2)}`} />
        ))}
        <path d={ring(3.4)} />
        <path d={ring(6.6)} />
        <path d={ring(9.6)} opacity="0.6" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...aria}>
      <path d={BAT_PATH} />
    </svg>
  )
}

export default CardEmblem
