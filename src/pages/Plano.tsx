import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { signIn, useSession } from '../lib/auth'
import { CURRENT } from '../lib/editions'
import {
  AXIS_BOTTOM, AXIS_TOP, COLS, CORE, LANDING, ROWS, STAIRS, slotIds, slots, slotsOf, tables, type Slot,
} from '../lib/floor'
import { getProjects, setProjectSlot } from '../lib/projects'
import { CAREERS, careerLabel, type Career, type Project } from '../types'
import Layout from '../components/Layout'

const LABEL = 'code text-[13px] md:text-sm text-udem-black/70'
const LINK = 'code text-[13px] underline underline-offset-4 outline-none disabled:opacity-50'

const NAME = Object.fromEntries(CAREERS.map((c) => [c.key, c.name])) as Record<Career, string>
const WITH_SLOTS = CAREERS.filter((c) => slots.some((s) => s.career === c.key))

const CW = 42
const CH = 26
const PAD = 6
const TOP = 60
const W = COLS * CW + PAD * 2
const H = ROWS * CH + TOP * 2
// Solo en desarrollo local: ?como=LDG deja revisar el acomodo sin iniciar
// sesión. No existe en el build publicado y no guarda nada en la base.
const PREVIEW = import.meta.env.DEV
  ? (new URLSearchParams(window.location.search).get('como') as Career | null)
  : null

const px = (x: number) => PAD + x * CW
const py = (y: number) => TOP + y * CH

export default function Plano() {
  const session = useSession()
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [career, setCareer] = useState<Career | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [spot, setSpot] = useState<Career | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (fresh = false) => {
    try {
      setProjects(await getProjects(CURRENT, { fresh }))
      setError('')
    } catch (err) {
      console.error(err)
      setError('No se pudieron cargar los espacios. Recarga la página.')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])
  // Quien acomoda proyectos necesita ver los lugares al momento, no la copia local.
  useEffect(() => { if (session.director) load(true) }, [session.director, load])

  const careers = useMemo(() => (PREVIEW ? [PREVIEW] : session.careers), [session.careers])
  const mine = useMemo(() => WITH_SLOTS.filter((c) => careers.includes(c.key)), [careers])
  const editing = career && mine.some((c) => c.key === career) ? career : (mine[0]?.key ?? null)

  // Un lugar solo cuenta si existe en el plano y es de la carrera del proyecto.
  const bySlot = useMemo(() => {
    const map = new Map<string, Project>()
    for (const p of projects) {
      if (p.slotId && slotIds.has(p.slotId) && p.slotId.startsWith(`${p.career}-`) && !map.has(p.slotId)) map.set(p.slotId, p)
    }
    return map
  }, [projects])
  const placed = useMemo(() => new Set([...bySlot.values()].map((p) => p.id)), [bySlot])
  const unplaced = editing
    ? projects.filter((p) => p.career === editing && !placed.has(p.id)).sort((a, b) => a.projectName.localeCompare(b.projectName, 'es'))
    : []
  // Carrera resaltada: la que se está acomodando o la que se eligió en la lista.
  const lit = editing ?? spot
  const picked = projects.find((p) => p.id === pick && p.career === editing) ?? null

  async function save(changes: [Project, string | null][]) {
    setBusy(true)
    try {
      if (!PREVIEW) for (const [p, slotId] of changes) await setProjectSlot(p.id, slotId)
      const next = new Map(changes.map(([p, slotId]) => [p.id, slotId]))
      setProjects((list) => list.map((p) => (next.has(p.id) ? { ...p, slotId: next.get(p.id) ?? undefined } : p)))
      setError('')
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar el lugar. Comprueba que tu cuenta tenga permiso sobre esa carrera.')
      await load(true)
    } finally {
      setBusy(false)
    }
  }

  async function onSlot(slot: Slot) {
    if (busy) return
    if (picked && slot.career === editing) {
      const occupant = bySlot.get(slot.id)
      if (occupant && !confirm(`El lugar ${slot.n} ya lo tiene «${occupant.projectName}». ¿Cambiarlo por «${picked.projectName}»?`)) return
      const changes: [Project, string | null][] = occupant ? [[occupant, null], [picked, slot.id]] : [[picked, slot.id]]
      setPick(null)
      setFocus(null)
      await save(changes)
      return
    }
    setFocus(focus === slot.id ? null : slot.id)
  }

  const focused = slots.find((s) => s.id === focus) ?? null
  const hovered = hover ? slots.find((s) => s.id === hover.id) ?? null : null
  const focusedProject = focused ? bySlot.get(focused.id) ?? null : null

  return (
    <Layout showBack>
      <div className="px-4 md:px-8 pb-20">
        <div className="pt-8 md:pt-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <h1 className="cond text-[18vw] sm:text-[8.5rem] md:text-[11rem] -ml-[0.015em]">Espacios<br />Piso 6</h1>
          <p className="code text-[13px] md:text-[15px] leading-[1.7] pb-2 md:pb-4">
            Sexto piso<br />{CURRENT.label}
          </p>
        </div>

        <p aria-live="polite" className="text-sm text-red-700 mt-8 min-h-5">{error}</p>

        <ul className="flex flex-wrap gap-1.5 mt-2">
          {WITH_SLOTS.map((c) => {
            const all = slotsOf(c.key)
            const used = all.filter((s) => bySlot.has(s.id)).length
            const on = lit === c.key
            return (
              <li key={c.key}>
                <button
                  type="button" title={c.name} aria-pressed={on}
                  onClick={() => (mine.some((m) => m.key === c.key) ? (setCareer(c.key), setPick(null)) : setSpot(spot === c.key ? null : c.key))}
                  className={`code text-[13px] px-3 py-2 border-2 border-udem-black outline-none hover:bg-udem-yellow hover:text-black focus-visible:bg-udem-yellow focus-visible:text-black ${on ? 'bg-udem-black text-white' : 'bg-white'}`}
                >
                  {c.key} <span className="opacity-60 tabular-nums">{used}/{all.length}</span>
                </button>
              </li>
            )
          })}
        </ul>

        <div className="overflow-x-auto mt-6 -mx-4 md:mx-0 px-4 md:px-0">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[820px] max-w-[1280px] select-none" role="group" aria-label="Espacios del sexto piso">
            {AXIS_TOP.map((n, i) => (
              <text key={n} x={px(i * 6 + 2.5)} y={26} textAnchor="middle" className="cond" fontSize="30">{n}</text>
            ))}
            {AXIS_BOTTOM.map((n, i) => (
              <text key={n} x={px(i * 6 + 2.5)} y={H - 8} textAnchor="middle" className="cond" fontSize="30">{n}</text>
            ))}
            <line x1={0} x2={W} y1={TOP - 24} y2={TOP - 24} stroke="#111" strokeWidth="2" />
            <line x1={0} x2={W} y1={H - TOP + 24} y2={H - TOP + 24} stroke="#111" strokeWidth="2" />

            {/* Centro del piso: volado y escaleras, como referencia. */}
            <rect x={px(CORE.x)} y={py(CORE.y)} width={CORE.w * CW} height={CORE.h * CH} fill="#fff" />
            <rect x={px(LANDING.x)} y={py(LANDING.y)} width={LANDING.w * CW} height={LANDING.h * CH} fill="#b9b7b0" />
            <rect x={px(STAIRS.x)} y={py(STAIRS.y)} width={STAIRS.w * CW} height={STAIRS.h * CH} fill="#8b8a85" />
            {Array.from({ length: STAIRS.w - 1 }, (_, i) => (
              <line key={i} x1={px(STAIRS.x + i + 1)} x2={px(STAIRS.x + i + 1)} y1={py(STAIRS.y)} y2={py(STAIRS.y + STAIRS.h)} stroke="#111" strokeWidth="1" />
            ))}
            <rect x={px(CORE.x)} y={py(CORE.y)} width={CORE.w * CW} height={CORE.h * CH} fill="none" stroke="#111" strokeWidth="3" />
            <text x={px(STAIRS.x + STAIRS.w / 2)} y={py(STAIRS.y + STAIRS.h) + 18} textAnchor="middle" className="code" fontSize="12" fill="#111">Escaleras</text>
            <text x={px(CORE.x + (LANDING.x - CORE.x) / 2)} y={py(CORE.y + CORE.h / 2)} textAnchor="middle" className="code" fontSize="13" fill="#6b6960">Volado</text>

            {tables.map((t) => (
              <g key={`${t.x}-${t.y}`}>
                <rect x={px(t.x)} y={py(t.y)} width={t.w * CW} height={CH * 2} fill="#fff" stroke="#111" strokeWidth="1" />
                {Array.from({ length: t.w - 1 }, (_, i) => (
                  <line key={i} x1={px(t.x + i + 1)} x2={px(t.x + i + 1)} y1={py(t.y)} y2={py(t.y + 2)} stroke="#111" strokeWidth="0.5" />
                ))}
                <line x1={px(t.x)} x2={px(t.x + t.w)} y1={py(t.y + 1)} y2={py(t.y + 1)} stroke="#111" strokeWidth="0.5" />
                {t.career && (
                  <text x={px(t.x)} y={py(t.y) - 7} className="code" fontSize="12" fill="#111" fillOpacity={lit && lit !== t.career ? 0.3 : 0.7}>{t.career}</text>
                )}
              </g>
            ))}

            {slots.map((s) => {
              const project = bySlot.get(s.id)
              const own = s.career === editing
              const target = own && !!picked && !project
              const dim = !!lit && s.career !== lit
              const label = `${NAME[s.career]}, lugar ${s.n}: ${project ? project.projectName : 'libre'}`
              const fill = target ? '#FFF500' : project ? '#111111' : '#DEDBD1'
              const ink = project && !target ? '#FFF500' : '#111111'
              return (
                <g
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={focus === s.id}
                  onClick={() => onSlot(s)}
                  onMouseMove={(e) => setHover({ id: s.id, x: e.clientX, y: e.clientY })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover({ id: s.id, x: r.right, y: r.bottom }) }}
                  onBlur={() => setHover(null)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSlot(s) } }}
                  className="cursor-pointer outline-none group"
                  opacity={dim ? 0.3 : 1}
                >
                  <rect x={px(s.x)} y={py(s.y)} width={CW} height={CH} fill={fill} stroke="#111" strokeWidth="0.5" />
                  <text x={px(s.x) + CW - 5} y={py(s.y) + CH - 7} textAnchor="end" className="code" fontSize="13" fontWeight={project ? 700 : 400} fill={ink}>
                    {s.n}
                  </text>
                  {/* El lugar completo: celda con número + celda blanca de enfrente. */}
                  <rect
                    x={px(s.x) + 1.5} y={py(s.top) + 1.5} width={CW - 3} height={CH * 2 - 3}
                    fill="none" stroke="#FF4F00" strokeWidth="3"
                    className={focus === s.id ? '' : 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-100'}
                  />
                </g>
              )
            })}
          </svg>
        </div>

        <p aria-live="polite" className="code text-[13px] text-udem-black/70 mt-4 min-h-5">
          {loading ? 'Cargando…' : focused && !focusedProject ? `${focused.career} ${focused.n} · libre` : 'Pasa el cursor por un lugar para ver su proyecto.'}
        </p>

        {hovered && !focusedProject && <HoverCard slot={hovered} project={bySlot.get(hovered.id) ?? null} x={hover!.x} y={hover!.y} />}

        {focused && focusedProject && (
          <ProjectSheet
            slot={focused}
            project={focusedProject}
            onClose={() => setFocus(null)}
            onRemove={careers.includes(focused.career) && !busy ? () => { setFocus(null); save([[focusedProject, null]]) } : undefined}
          />
        )}

        {editing ? (
          <section className="grid md:grid-cols-12 gap-x-8 gap-y-4 mt-14 md:mt-20">
            <div className="md:col-span-3">
              <h2 className={LABEL}>Acomodar {editing}</h2>
              <p className="code text-[13px] text-udem-black/50 mt-1 tabular-nums">{unplaced.length} sin lugar</p>
            </div>
            <div className="md:col-span-9">
              <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                {picked
                  ? `Ahora toca un lugar de ${NAME[editing]} para «${picked.projectName}».`
                  : unplaced.length
                    ? 'Elige un proyecto y después toca su lugar.'
                    : `Todos los proyectos de ${NAME[editing]} tienen lugar.`}
              </p>
              <ul className="max-w-4xl space-y-1 mt-5">
                {unplaced.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button" disabled={busy} aria-pressed={p.id === pick}
                      onClick={() => setPick(p.id === pick ? null : p.id)}
                      className={`w-full text-left flex flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-3 outline-none focus-visible:bg-udem-yellow hover:bg-udem-yellow ${p.id === pick ? 'bg-udem-yellow' : 'bg-white'}`}
                    >
                      <span className="font-bold text-base">{p.projectName}</span>
                      <span className="text-sm text-udem-black/70">{p.teamName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : (
          !session.loading && !session.user && (
            <p className="mt-14">
              <button type="button" onClick={() => signIn().catch(() => {})} className={`${LINK} text-udem-black/60 hover:text-black focus-visible:text-black`}>
                Direcciones de programa: entrar
              </button>
            </p>
          )
        )}
      </div>
    </Layout>
  )
}

/** Ficha que sigue al cursor: basta pasar por un lugar para ver qué proyecto va ahí. */
function HoverCard({ slot, project, x, y }: { slot: Slot; project: Project | null; x: number; y: number }) {
  const width = project ? 300 : 150
  const height = project ? 330 : 44
  const left = Math.max(8, Math.min(x + 16, window.innerWidth - width - 8))
  const top = y + 16 + height > window.innerHeight ? Math.max(8, y - height - 12) : y + 16

  return createPortal(
    <div aria-hidden className="fixed z-40 pointer-events-none bg-board text-white shadow-2xl" style={{ left, top, width }}>
      {project?.coverUrl && <img src={project.coverUrl} alt="" className="w-full h-40 object-cover" />}
      <div className="p-3.5">
        <p className="code text-[12px]">
          <span className="text-udem-yellow">{slot.career} {slot.n}</span>
          <span className="text-white/60"> · {project ? (project.withCareer ? careerLabel(project) : NAME[slot.career]) : 'Libre'}</span>
        </p>
        {project && (
          <>
            <p className="font-black text-[17px] leading-[1.1] mt-2.5 line-clamp-3">{project.projectName}</p>
            <p className="text-[13px] text-white/70 mt-1.5 line-clamp-2">{project.teamName}</p>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

function ProjectSheet({ slot, project, onClose, onRemove }: { slot: Slot; project: Project; onClose: () => void; onRemove?: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Va en <body>: la animación de entrada de la página desplaza lo `fixed`.
  return createPortal(
    <div className="fixed inset-0 z-40 bg-board/80 flex items-end sm:items-center justify-center sm:p-6" onClick={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label={project.projectName}
        onClick={(e) => e.stopPropagation()}
        className="bg-paper w-full sm:max-w-3xl max-h-[92dvh] overflow-y-auto grid sm:grid-cols-2"
      >
        {project.coverUrl ? (
          <img src={project.coverUrl} alt="" className="w-full h-56 sm:h-full object-cover bg-udem-black/10" />
        ) : (
          <div className="h-56 sm:h-full bg-udem-black/10" />
        )}
        <div className="p-5 md:p-7 flex flex-col">
          <p className="code text-[13px] flex items-center gap-3">
            <span className="bg-udem-black text-udem-yellow px-2 py-1">{slot.career} {slot.n}</span>
            <span className="text-udem-black/60">{project.withCareer ? careerLabel(project) : NAME[slot.career]}</span>
          </p>
          <h2 className="text-2xl md:text-[28px] font-black leading-[1.05] mt-5">{project.projectName}</h2>
          <p className="text-[15px] text-udem-black/70 mt-3">{project.teamName}</p>
          {project.description && <p className="text-[15px] leading-[1.6] text-udem-black/85 mt-4">{project.description}</p>}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-auto pt-8">
            <button autoFocus type="button" onClick={onClose} className="code text-[13px] bg-udem-black text-white px-5 py-3.5 hover:bg-udem-yellow hover:text-black focus-visible:bg-udem-yellow focus-visible:text-black outline-none">
              Cerrar
            </button>
            {onRemove && (
              <button type="button" onClick={onRemove} className={`${LINK} hover:text-red-700 focus-visible:text-red-700`}>
                Quitar de este lugar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
