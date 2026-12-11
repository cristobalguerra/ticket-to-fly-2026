import { useState, useEffect, useCallback, useRef } from 'react'
import { CAREERS, inCareer, type Career, type Project } from '../types'
import { getProjects } from '../lib/projects'
import { CURRENT } from '../lib/editions'
import { countedVotes, getVotes, tallyVotes } from '../lib/votes'
import { getFaculty } from '../lib/faculty'
import AuthGate from '../components/AuthGate'
import FlyingPlane from '../components/FlyingPlane'
import PrizeWheel, { LANDING_MS } from '../components/PrizeWheel'
import { musicBed, musicBuild, musicOutro, musicReveal, musicStop, setMuted, unlockSound } from '../lib/sound'

// Modo ceremonia: una pantalla por premio, pensada para proyectarse.
// Cada premio empieza con el tambor de proyectos girando; el siguiente clic
// (o espacio, Enter, →) lo frena en el ganador y lo revela. Retrocede con ←.
// M apaga o enciende el sonido.

interface WinnerInfo {
  project: Project
  votes: number
  /** Clave de carrera, o «EAD» para el premio general */
  label: string
  sublabel: string
  general: boolean
  /** Proyectos que comparten el premio por empate; se muestran en la misma pantalla. */
  also?: Project[]
}

// La cortina amarilla tapa la pantalla a los 430 ms: ahí cae el golpe de sonido.
// La edición que sigue, para la despedida: tras Otoño viene Primavera del año siguiente.
const NEXT_EDITION = CURRENT.season === 'Otoño' ? `Primavera ${CURRENT.year + 1}` : `Otoño ${CURRENT.year}`

const WIPE_COVER_MS = 250

export default function Ceremony() {
  return (
    <AuthGate label="Ceremonia" admin>
      <Stage />
    </AuthGate>
  )
}

// Título para la pantalla: sin el subtítulo tras «:» ni tras un guion cuando
// lo que sigue es una descripción larga («Cata - Ayuda técnica para…» → «Cata»).
function shortTitle(name: string): string {
  const head = name.split(':')[0].split(' / ')[0].trim()
  const [first, ...rest] = head.split(' - ')
  return rest.join(' - ').length > 20 ? first.trim() : head
}

function pickWinners(projects: Project[], tally: Record<string, number> | undefined): { project: Project; votes: number } | null {
  const sorted = Object.entries(tally ?? {}).sort((a, b) => b[1] - a[1])
  if (sorted.length === 0) return null
  const project = projects.find((p) => p.id === sorted[0][0])
  return project ? { project, votes: sorted[0][1] } : null
}

function Stage() {
  const [winners, setWinners] = useState<WinnerInfo[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  // Ensayo: sin votos todavía, recorre un proyecto por carrera para probar la proyección.
  const [rehearsal, setRehearsal] = useState(false)
  const [failed, setFailed] = useState(false)
  // -1 = portada
  const [idx, setIdx] = useState(-1)
  // spin = tambor girando · landing = frenando en el ganador · reveal = ganador en pantalla
  const [phase, setPhase] = useState<'spin' | 'landing' | 'reveal'>('spin')

  useEffect(() => {
    let alive = true
    Promise.allSettled([getProjects(CURRENT, { fresh: true }), getVotes(), getFaculty()]).then(([p, v, f]) => {
      if (!alive) return
      const projects = p.status === 'fulfilled' ? p.value : []
      setProjects(projects)
      // Sin la lista de docentes confirmados no se sabe qué votos cuentan.
      if (v.status === 'rejected' || f.status === 'rejected') {
        console.error(v.status === 'rejected' ? v.reason : (f as PromiseRejectedResult).reason)
        setFailed(true)
        return
      }
      const map = new Map(projects.map((x) => [x.id, { projectName: x.projectName, career: x.career }]))
      const { careerTallies, generalTally } = tallyVotes(countedVotes(v.value, f.value), map)
      const result: WinnerInfo[] = []
      for (const c of CAREERS) {
        const w = pickWinners(projects, careerTallies[c.key])
        if (w) result.push({ ...w, label: c.key, sublabel: c.name, general: false })
      }
      // Si el primer lugar de la Escuela queda empatado, se premia a todos los
      // empatados, uno tras otro, al final.
      const top = Math.max(0, ...Object.values(generalTally))
      const tied = Object.entries(generalTally)
        .filter(([, n]) => n === top && top > 0)
        .map(([id]) => projects.find((x) => x.id === id))
        .filter((x): x is Project => !!x)
        .sort((x, y) => y.projectName.localeCompare(x.projectName, 'es'))
      if (tied.length > 0) {
        result.push({ project: tied[0], also: tied.slice(1), votes: top, label: 'EAD', sublabel: 'Mejor proyecto de la Escuela', general: true })
      }
      setWinners(result)
    })
    return () => { alive = false }
  }, [])

  // Sin botones en pantalla: la tecla M apaga o enciende la música.
  const muted = useRef(false)

  const toggleSound = useCallback(() => {
    muted.current = !muted.current
    setMuted(muted.current)
  }, [])

  const total = winners?.length ?? 0
  // Tras el último premio, un clic más vuelve al logo para despedir a la sala.
  const [ended, setEnded] = useState(false)

  function startRehearsal() {
    const sample: WinnerInfo[] = []
    for (const c of CAREERS) {
      const project = projects.find((p) => inCareer(p, c.key))
      if (project) sample.push({ project, votes: 0, label: c.key, sublabel: c.name, general: false })
    }
    if (sample.length > 0) {
      sample.push({ ...sample[0], also: sample[1] ? [sample[1].project] : undefined, label: 'EAD', sublabel: 'Mejor proyecto de la Escuela', general: true })
    }
    setRehearsal(true)
    setFailed(false)
    setWinners(sample)
    setIdx(-1)
  }

  const reveal = useCallback(() => {
    if (!winners || idx < 0) return
    setPhase('reveal')
    const grand = winners[idx].general
    window.setTimeout(() => musicReveal(grand), WIPE_COVER_MS)
  }, [winners, idx])

  const advance = useCallback(() => {
    if (!winners) return
    unlockSound()
    // Sin animaciones (preferencia del sistema) se pasa directo al ganador.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (idx >= 0 && phase === 'spin') {
      if (still) { reveal(); return }
      musicBuild(LANDING_MS / 1000)
      setPhase('landing')
      return
    }
    if (idx >= 0 && phase === 'landing') { reveal(); return }
    if (idx + 1 >= winners.length) {
      if (phase === 'reveal' && !ended) { musicOutro(); setEnded(true) }
      return
    }
    musicBed(idx + 1)
    setIdx(idx + 1)
    setPhase('spin')
  }, [winners, idx, phase, reveal, ended])

  const back = useCallback(() => {
    if (idx < 0) return
    if (ended) { setEnded(false); return }
    if (phase !== 'spin') { musicBed(idx); setPhase('spin'); return }
    setIdx(idx - 1)
    setPhase(idx - 1 >= 0 ? 'reveal' : 'spin')
  }, [idx, phase, ended])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); advance() }
      if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
      if (e.key === 'm' || e.key === 'M') toggleSound()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advance, back, toggleSound])

  useEffect(() => () => musicStop(), [])

  const current = !ended && idx >= 0 && winners ? winners[idx] : null
  // Compiten los proyectos de la carrera; por el premio general, todos.
  const contenders = current ? (current.general ? projects : projects.filter((p) => inCareer(p, current.label as Career))) : []
  // El premio de la Escuela se revela con la pantalla entera en amarillo.
  const gold = phase === 'reveal' && !!current?.general
  const soft = gold ? 'text-black/70' : 'text-white/70'

  return (
    <div
      className="board min-h-dvh flex flex-col px-5 md:px-10 pt-5 md:pt-8 pb-6 md:pb-8 cursor-pointer select-none"
      onClick={advance}
    >
      {phase === 'reveal' && current && (
        <div key={`wipe-${idx}`} className={gold ? 'ceremony-flood' : 'ceremony-wipe'} aria-hidden />
      )}
      <img
        src={import.meta.env.BASE_URL + 'udem-logo.svg'}
        alt="UDEM"
        width={526}
        height={264}
        className="absolute top-0 right-0 z-10 h-12 md:h-16 w-auto"
      />
      <header
        className={`relative z-10 flex items-start justify-between gap-6 pr-24 md:pr-36 code text-[13px] md:text-[15px] ${soft}`}
        style={{ transition: 'color 150ms linear 250ms' }}
      >
        <p>
          Ticket to Fly <span className={gold ? 'text-black' : 'text-udem-yellow'}>{CURRENT.label}</span>
          <br />
          {rehearsal ? <span className="bg-udem-yellow text-black px-1.5">Ensayo · no son resultados</span> : 'Premiación'}
        </p>
        <p className="tabular-nums text-right">
          {!ended && idx >= 0 && total > 0 && <>{String(idx + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</>}
        </p>
      </header>

      {failed ? (
        <Message title="Sin datos" text="No se pudieron cargar los votos. Comprueba que tu cuenta sea administradora y recarga.">
          {projects.length > 0 && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); startRehearsal() }}
              className="code text-[13px] md:text-sm bg-udem-yellow text-black px-5 py-3.5 mt-8 self-start hover:bg-white focus-visible:bg-white outline-none"
            >
              → Ensayar con proyectos de ejemplo
            </button>
          )}
        </Message>
      ) : !winners ? (
        <Message title="Cargando" text="" />
      ) : total === 0 ? (
        <Message title="Sin votos" text={`Todavía no hay votos registrados en ${CURRENT.label}.`}>
          {projects.length > 0 && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); startRehearsal() }}
              className="code text-[13px] md:text-sm bg-udem-yellow text-black px-5 py-3.5 mt-8 self-start hover:bg-white focus-visible:bg-white outline-none"
            >
              → Ensayar con proyectos de ejemplo
            </button>
          )}
        </Message>
      ) : !current ? (
        <div key={ended ? 'cierre' : 'bienvenida'} className="ceremony-reveal flex-1 flex flex-col justify-end">
          <h1 className="cond board-title -ml-[0.015em] whitespace-nowrap">
            Ticket <br className="md:hidden" />
            <span className="flight-anchor">
              to
              <FlyingPlane className="ceremony-plane-hero" />
            </span>{' '}
            Fly
          </h1>
          <p className="cond mt-6 -ml-[0.015em]" style={{ fontSize: 'clamp(2.5rem, 7vw, 7rem)' }}>
            {ended ? `Nos vemos en ${NEXT_EDITION}` : 'Bienvenidos'}
          </p>
          <p className="code text-[15px] md:text-xl mt-4">
            <span className="text-udem-yellow">Premiación</span>
            <span className="text-white/70 ml-4">Proyectos de Evaluación Final · {CURRENT.label}</span>
          </p>
        </div>
      ) : phase !== 'reveal' ? (
        <div key={`wheel-${idx}`} className="ceremony-reveal flex-1 flex flex-col justify-end">
          <PrizeWheel items={contenders} winnerId={current.project.id} landing={phase === 'landing'} onLanded={reveal} />
          <p className="code text-[15px] md:text-xl mt-8">
            <span className={current.general ? 'bg-udem-yellow text-black px-2 py-1' : 'text-udem-yellow'}>
              {current.label}
            </span>
            <span className="text-white/70 ml-4">{current.sublabel}</span>
          </p>
          {/* La lista y el «Y el ganador es…» ocupan la misma celda: al frenar la rueda no brinca nada. */}
          <div className="grid mt-5">
            <Contenders projects={contenders} hidden={phase === 'landing'} />
            {phase === 'landing' && (
              <p className="ceremony-fade cond -ml-[0.015em] col-start-1 row-start-1 self-end" style={{ fontSize: 'clamp(2.5rem, 7vw, 7rem)', '--d': '0ms' } as React.CSSProperties}>
                Y el ganador es…
              </p>
            )}
          </div>
        </div>
      ) : current.also?.length ? (
        <div key={idx} className={`relative z-10 flex-1 min-h-0 flex flex-col justify-end mt-6 ${gold ? 'text-black ceremony-gold' : ''}`}>
          <p className="ceremony-fade code text-[15px] md:text-xl" style={{ '--d': '260ms' } as React.CSSProperties}>
            <span className={gold ? 'bg-black text-udem-yellow px-2 py-1' : 'text-udem-yellow'}>{current.label}</span>
            <span className={`${soft} ml-4`}>{current.sublabel}</span>
          </p>
          <div className="grid grid-cols-2 gap-x-10 mt-5">
            {[current.project, ...current.also].slice(0, 2).map((p) => (
              <div key={p.id} className="min-w-0">
                {p.coverUrl && (
                  <div className="ceremony-image h-[30vh] overflow-hidden">
                    <img src={p.coverUrl} alt="" className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="ceremony-mask mt-4">
                  <h2 className="cond -ml-[0.015em] break-words" style={{ fontSize: 'clamp(2.25rem, 6vw, 6.5rem)' }}>
                    {shortTitle(p.projectName)}
                  </h2>
                </div>
                <div className="ceremony-mask mt-2" style={{ '--d': '330ms' } as React.CSSProperties}>
                  <p className="text-base md:text-2xl font-bold leading-snug">{p.teamName}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div key={idx} className={`relative z-10 flex-1 grid md:grid-cols-12 gap-x-10 gap-y-8 items-end mt-8 ${gold ? 'text-black ceremony-gold' : ''}`}>
          <div className={`md:order-1 order-2 ${current.project.coverUrl ? 'md:col-span-7' : 'md:col-span-12'}`}>
            <p className="ceremony-fade code text-[15px] md:text-xl" style={{ '--d': '260ms' } as React.CSSProperties}>
              <span className={gold ? 'bg-black text-udem-yellow px-2 py-1' : 'text-udem-yellow'}>
                {current.label}
              </span>
              <span className={`${soft} ml-4`}>{current.sublabel}</span>
            </p>
            <div className="relative mt-4" style={{ fontSize: 'clamp(3.5rem, 11vw, 12rem)' }}>
              <div className="ceremony-mask">
                <h2 className="cond -ml-[0.015em] break-words" style={{ fontSize: '1em' }}>
                  {shortTitle(current.project.projectName)}
                </h2>
              </div>
              <FlyingPlane className="ceremony-plane" tone={gold ? 'yellow' : 'white'} />
            </div>
            <div className="ceremony-mask mt-4" style={{ '--d': '330ms' } as React.CSSProperties}>
              <p className="text-xl md:text-3xl font-bold leading-snug max-w-[34ch]">{current.project.teamName}</p>
            </div>
          </div>
          {/* Sin imagen no se repite el nombre en una carátula: el texto ocupa todo el ancho. */}
          {current.project.coverUrl && (
            <div className="ceremony-image md:col-span-5 md:order-2 order-1 aspect-[4/3] overflow-hidden">
              <img src={current.project.coverUrl} alt="" className="w-full h-full object-cover" />
            </div>
          )}
        </div>
      )}
      {/* Firma institucional: EAD · CRGS · UDEM. El archivo es blanco; sobre amarillo pasa a negro. */}
      <img
        src={import.meta.env.BASE_URL + 'logos-ead.svg'}
        alt="Escuela de Arte y Diseño · Centro Roberto Garza Sada · UDEM"
        className="relative z-10 h-28 md:h-[min(10rem,18vh)] w-auto max-w-full self-end mt-6"
        style={{ filter: gold ? 'brightness(0)' : undefined, transition: 'filter 150ms linear 250ms' }}
      />
    </div>
  )
}

// Todos los proyectos que compiten por el premio, en columnas. Entre más
// son, más columnas y letra más chica, para que siempre quepan en pantalla.
function Contenders({ projects, hidden }: { projects: Project[]; hidden: boolean }) {
  const names = projects.map((p) => p.projectName.split(':')[0].trim()).sort((a, b) => a.localeCompare(b, 'es'))
  const n = names.length
  const cols = n <= 4 ? 1 : n <= 10 ? 2 : n <= 28 ? 4 : 7
  const size = n <= 10 ? 'text-xl md:text-3xl' : n <= 28 ? 'text-sm md:text-lg' : 'text-[11px] md:text-[13px]'
  return (
    <ol
      className={`col-start-1 row-start-1 grid gap-x-8 font-bold ${n <= 28 ? 'leading-snug' : 'leading-tight'} ${size} ${hidden ? 'invisible' : ''}`}
      style={{ gridAutoFlow: 'column', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(n / cols)}, auto)` }}
    >
      {names.map((name, i) => (
        <li key={i} className="truncate">{name}</li>
      ))}
    </ol>
  )
}

function Message({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-col justify-end">
      <p className="cond text-[18vw] md:text-[12rem] -ml-[0.015em]">{title}</p>
      {text && <p className="text-lg md:text-xl text-white/80 mt-6 max-w-[40ch]">{text}</p>}
      {children}
    </div>
  )
}
