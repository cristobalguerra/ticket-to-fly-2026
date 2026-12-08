import { useEffect, useMemo, useRef, useState } from 'react'
import type { Project } from '../types'

// Tambor de proyectos para la ceremonia: gira despacio mientras se anuncia el
// premio y, al revelar, acelera y frena hasta dejar al ganador al frente.

interface Props {
  /** Proyectos que compiten por el premio. */
  items: Project[]
  winnerId: string
  /** true = ya se pidió revelar: frena en el ganador. */
  landing: boolean
  /** Se llama cuando el ganador quedó al frente. */
  onLanded: () => void
  /** Se llama cada vez que un proyecto cruza el frente mientras frena. */
  onTick?: () => void
}

const MAX_CARDS = 16
const MIN_CARDS = 8
const IDLE_SPEED = 14 // grados por segundo
export const LANDING_MS = 4600
// Apenas un respiro sobre el ganador: ya se sabe quién es, alargarlo enfría.
const HOLD_MS = 150

function buildCards(items: Project[], winnerId: string): Project[] {
  const winner = items.find((p) => p.id === winnerId)
  let list = items
  // Con muchos proyectos el tambor se vuelve ilegible: se muestra una parte,
  // siempre con el ganador dentro.
  if (list.length > MAX_CARDS) {
    list = list.filter((p) => p.id !== winnerId).slice(0, MAX_CARDS - 1)
    if (winner) list.splice(Math.floor(list.length / 2), 0, winner)
  }
  if (list.length === 0) return []
  // Con pocos se repiten para que el tambor se vea completo.
  const base = list
  while (list.length < MIN_CARDS) list = [...list, ...base]
  return list
}

// El alto de la pantalla también limita: debajo van el texto y los logotipos.
const cardWidth = () => Math.min(window.innerWidth * 0.3, window.innerHeight * 0.3, 440)

export default function PrizeWheel({ items, winnerId, landing, onLanded, onTick }: Props) {
  const cards = useMemo(() => buildCards(items, winnerId), [items, winnerId])
  const n = cards.length
  const step = n > 0 ? 360 / n : 0
  const drum = useRef<HTMLDivElement>(null)
  const angle = useRef(0)
  const landed = useRef(onLanded)
  const tick = useRef(onTick)
  const [width, setWidth] = useState(cardWidth)
  const [front, setFront] = useState(false)

  useEffect(() => { landed.current = onLanded; tick.current = onTick }, [onLanded, onTick])

  useEffect(() => {
    const onResize = () => setWidth(cardWidth())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const radius = n > 0 ? Math.max(width / 2 / Math.tan(Math.PI / n) + 28, width * 1.05) : 0

  useEffect(() => {
    if (n === 0) return
    const apply = () => {
      if (drum.current) drum.current.style.transform = `translateZ(${-radius}px) rotateY(${angle.current}deg)`
    }
    let raf = 0
    let hold = 0
    let last = performance.now()

    if (!landing) {
      const tick = (now: number) => {
        angle.current -= ((now - last) / 1000) * IDLE_SPEED
        last = now
        apply()
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      return () => cancelAnimationFrame(raf)
    }

    // La tarjeta i queda al frente cuando el tambor está en -i * step.
    const from = angle.current
    const winnerIdx = Math.max(0, cards.findIndex((p) => p.id === winnerId))
    let target = -winnerIdx * step
    while (target > from - 720) target -= 360
    const start = last
    // Un clic por cada tarjeta que cruza el frente (a medio camino entre dos).
    const slot = (deg: number) => Math.floor(-deg / step + 0.5)
    let passed = slot(from)
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / LANDING_MS)
      const eased = 1 - Math.pow(1 - t, 4)
      angle.current = from + (target - from) * eased
      apply()
      const at = slot(angle.current)
      if (at !== passed) { passed = at; tick.current?.() }
      if (t < 1) {
        raf = requestAnimationFrame(frame)
      } else {
        setFront(true)
        hold = window.setTimeout(() => landed.current(), HOLD_MS)
      }
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); window.clearTimeout(hold) }
  }, [landing, cards, winnerId, n, step, radius])

  if (n === 0) return null
  const winnerIdx = cards.findIndex((p) => p.id === winnerId)

  return (
    <div className="relative w-full overflow-hidden" style={{ perspective: '1800px', height: width * 0.75 + 120 }} aria-hidden>
      <div
        ref={drum}
        className="absolute left-1/2 top-1/2"
        style={{ transformStyle: 'preserve-3d', transform: `translateZ(${-radius}px)`, willChange: 'transform' }}
      >
        {cards.map((p, i) => {
          const isWinner = front && i === winnerIdx
          return (
            <div
              key={`${p.id}-${i}`}
              className={`absolute overflow-hidden bg-neutral-900 ${isWinner ? 'outline outline-[6px] outline-udem-yellow' : ''}`}
              style={{
                width,
                height: width * 0.75,
                left: -width / 2,
                top: (-width * 0.75) / 2,
                transform: `rotateY(${i * step}deg) translateZ(${radius}px)`,
                backfaceVisibility: 'hidden',
                opacity: front && !isWinner ? 0.25 : 1,
                transition: 'opacity 500ms cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            >
              {p.coverUrl ? (
                <img src={p.coverUrl} alt="" className="w-full h-full object-cover" draggable={false} />
              ) : (
                <div className="w-full h-full flex items-end p-4">
                  <p className="cond text-white leading-[0.9]" style={{ fontSize: width * 0.13 }}>
                    {p.projectName.split(':')[0].trim()}
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
