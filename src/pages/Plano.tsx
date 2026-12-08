import { useCallback, useEffect, useMemo, useState } from 'react'
import { signIn, useSession } from '../lib/auth'
import { CURRENT } from '../lib/editions'
import {
  AXIS_BOTTOM, AXIS_TOP, COLS, CORE, LANDING, ROWS, STAIRS, slotIds, slots, slotsOf, tables, type Slot,
} from '../lib/floor'
import { getProjects, setProjectSlot } from '../lib/projects'
import { CAREERS, type Career, type Project } from '../types'
import Layout from '../components/Layout'

const LABEL = 'code text-[13px] md:text-sm text-udem-black/70'
const LINK = 'code text-[13px] underline underline-offset-4 outline-none disabled:opacity-50'

// Los mismos colores de la hoja de asignación, para que cada dirección
// reconozca su zona de un vistazo.
const COLOR: Record<Career, string> = {
  LDG: '#F7B3CF', LINT: '#E58E8E', LDI: '#A6EE5C', LA: '#BDE2F6', LAED: '#FAD27C', POSG: '#CB9BF4', LDM: '#F1A65C',
}
const NAME = Object.fromEntries(CAREERS.map((c) => [c.key, c.name])) as Record<Career, string>
const WITH_SLOTS = CAREERS.filter((c) => slots.some((s) => s.career === c.key))

const CW = 42
const CH = 26
const PAD = 6
const TOP = 44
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
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setProjects(await getProjects())
      setError('')
    } catch (err) {
      console.error(err)
      setError('No se pudo cargar el plano. Recarga la página.')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])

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
      await load()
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
      setFocus(slot.id)
      await save(changes)
      return
    }
    setFocus(focus === slot.id ? null : slot.id)
  }

  const focused = slots.find((s) => s.id === focus) ?? null
  const focusedProject = focused ? bySlot.get(focused.id) ?? null : null

  return (
    <Layout showBack>
      <div className="px-4 md:px-8 pb-20">
        <div className="pt-8 md:pt-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <h1 className="cond text-[18vw] sm:text-[8.5rem] md:text-[11rem] -ml-[0.015em]">Plano</h1>
          <p className="code text-[13px] md:text-[15px] leading-[1.7] pb-2 md:pb-4">
            Sexto piso<br />{CURRENT.label}
          </p>
        </div>

        <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch] mt-8">
          Cada lugar es la celda de color con su número y la celda blanca de enfrente, que es para extender el proyecto.
          Un punto negro marca los lugares que ya tienen proyecto.
        </p>

        <p aria-live="polite" className="text-sm text-red-700 mt-4 min-h-5">{error}</p>

        <ul className="flex flex-wrap gap-x-5 gap-y-2 mt-2">
          {WITH_SLOTS.map((c) => {
            const all = slotsOf(c.key)
            const used = all.filter((s) => bySlot.has(s.id)).length
            return (
              <li key={c.key} className="code text-[13px] flex items-center gap-2" title={c.name}>
                <span aria-hidden className="inline-block w-3.5 h-3.5 border border-udem-black" style={{ background: COLOR[c.key] }} />
                {c.key} <span className="text-udem-black/55 tabular-nums">{used}/{all.length}</span>
              </li>
            )
          })}
        </ul>

        <div className="overflow-x-auto mt-6 -mx-4 md:mx-0 px-4 md:px-0">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[820px] max-w-[1280px] select-none" role="group" aria-label="Plano del sexto piso">
            {AXIS_TOP.map((n, i) => (
              <text key={n} x={px(i * 6 + 2.5)} y={26} textAnchor="middle" className="cond" fontSize="30">{n}</text>
            ))}
            {AXIS_BOTTOM.map((n, i) => (
              <text key={n} x={px(i * 6 + 2.5)} y={H - 8} textAnchor="middle" className="cond" fontSize="30">{n}</text>
            ))}
            <line x1={0} x2={W} y1={TOP - 10} y2={TOP - 10} stroke="#111" strokeWidth="2" />
            <line x1={0} x2={W} y1={H - TOP + 10} y2={H - TOP + 10} stroke="#111" strokeWidth="2" />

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
              </g>
            ))}

            {slots.map((s) => {
              const project = bySlot.get(s.id)
              const own = s.career === editing
              const target = own && !!picked
              const dim = !!editing && !own
              const label = `${NAME[s.career]}, lugar ${s.n}: ${project ? project.projectName : 'libre'}`
              return (
                <g
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={focus === s.id}
                  onClick={() => onSlot(s)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSlot(s) } }}
                  className="cursor-pointer outline-none group"
                  opacity={dim ? 0.35 : 1}
                >
                  <title>{label}</title>
                  <rect
                    x={px(s.x)} y={py(s.y)} width={CW} height={CH}
                    fill={target && !project ? '#FFF500' : COLOR[s.career]}
                    stroke="#111" strokeWidth={project ? 2.5 : 0.5}
                  />
                  {project && <circle cx={px(s.x) + 8} cy={py(s.y) + 8} r="3.5" fill="#111" />}
                  <text
                    x={px(s.x) + CW - 5} y={py(s.y) + CH - 7} textAnchor="end" className="code" fontSize="13"
                    fontWeight={project ? 700 : 400} fill="#111"
                  >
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

        <div aria-live="polite" className="bg-white px-4 py-3 mt-4 max-w-4xl min-h-[52px] flex flex-wrap items-center gap-x-6 gap-y-1">
          {focused ? (
            <>
              <span className="code text-[13px]">{focused.career} {focused.n}</span>
              {focusedProject ? (
                <>
                  <span className="font-bold text-base">{focusedProject.projectName}</span>
                  <span className="text-sm text-udem-black/70">{focusedProject.teamName}</span>
                  {careers.includes(focused.career) && (
                    <button type="button" disabled={busy} onClick={() => save([[focusedProject, null]])} className={`${LINK} ml-auto hover:text-red-700 focus-visible:text-red-700`}>
                      Quitar de este lugar
                    </button>
                  )}
                </>
              ) : (
                <span className="text-base text-udem-black/65">Libre</span>
              )}
            </>
          ) : (
            <span className="text-base text-udem-black/65">{loading ? 'Cargando…' : 'Toca un lugar para ver qué proyecto va ahí.'}</span>
          )}
        </div>

        <section className="grid md:grid-cols-12 gap-x-8 gap-y-4 mt-14 md:mt-20">
          <div className="md:col-span-3">
            <h2 className={LABEL}>Acomodar proyectos</h2>
            {editing && (
              <p className="code text-[13px] text-udem-black/50 mt-1 tabular-nums">
                {unplaced.length} sin lugar
              </p>
            )}
          </div>
          <div className="md:col-span-9">
            {session.loading && !PREVIEW ? null : !session.user && !PREVIEW ? (
              <>
                <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                  Cada dirección de programa acomoda sus proyectos en los lugares de su carrera.
                </p>
                <button type="button" onClick={() => signIn().catch(() => {})} className={`${LINK} mt-3 font-bold hover:bg-udem-yellow focus-visible:bg-udem-yellow`}>
                  → Entrar como dirección de programa
                </button>
              </>
            ) : !editing ? (
              <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                La cuenta {session.user?.email} no tiene una carrera asignada. Pídela a administración.
              </p>
            ) : (
              <>
                {mine.length > 1 && (
                  <div className="flex flex-wrap gap-2 mb-5" role="tablist" aria-label="Carrera">
                    {mine.map((c) => (
                      <button
                        key={c.key} type="button" role="tab" aria-selected={c.key === editing}
                        onClick={() => { setCareer(c.key); setPick(null) }}
                        className={`code text-[13px] px-3 py-2 border-2 border-udem-black outline-none focus-visible:bg-udem-yellow ${c.key === editing ? 'bg-udem-black text-white' : 'bg-white'}`}
                      >
                        {c.key}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                  {picked
                    ? `Ahora toca en el plano un lugar de ${NAME[editing]} para «${picked.projectName}».`
                    : unplaced.length
                      ? 'Elige un proyecto y después toca su lugar en el plano.'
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
              </>
            )}
          </div>
        </section>
      </div>
    </Layout>
  )
}
