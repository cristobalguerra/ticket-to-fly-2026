import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { CAREERS, inCareer, type Career, type Project, type Vote } from '../types'
import { getProjects } from '../lib/projects'
import { CURRENT } from '../lib/editions'
import { countedVotes, getVotes, onVotesChange, resetAllVotes, deleteVotes, tallyVotes } from '../lib/votes'
import {
  addAdmin, addDirector, approveFaculty, getAdmins, getDirectors, getFaculty, normalizeEmail, parseEmails, removeAdmin, removeDirector, revokeFaculty, setDirectorCareers,
  type Director, type Faculty,
} from '../lib/faculty'
import { useSession } from '../lib/auth'
import { onVotingStatusChange, setVotingOpen } from '../lib/settings'
import Layout from '../components/Layout'
import AuthGate from '../components/AuthGate'

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'
const LABEL = 'code text-[13px] md:text-sm text-udem-black/70'
const ACTION =
  'code text-[13px] md:text-sm bg-udem-black text-white px-5 py-3.5 hover:bg-udem-yellow hover:text-black focus-visible:bg-udem-yellow focus-visible:text-black outline-none disabled:opacity-50'
const ACTION_STYLE = { transition: `background-color 160ms ${EASE}, color 160ms ${EASE}` }

export default function Admin() {
  return (
    <AuthGate label="Admin" admin>
      <Dashboard />
    </AuthGate>
  )
}

const LOAD_ERROR = 'No se pudieron cargar los votos. Comprueba que tu cuenta sea administradora y recarga.'

// Proyectos y votos se piden por separado: si los votos fallan, los
// proyectos se muestran igual.
async function fetchAll() {
  const [p, v, f, d] = await Promise.allSettled([getProjects(CURRENT, { fresh: true }), getVotes(), getFaculty(), getDirectors()])
  for (const r of [p, v, f, d]) if (r.status === 'rejected') console.error(r.reason)
  return {
    projects: p.status === 'fulfilled' ? p.value : [],
    votes: v.status === 'fulfilled' ? v.value : [],
    faculty: f.status === 'fulfilled' ? f.value : new Map<string, Faculty>(),
    directors: d.status === 'fulfilled' ? d.value : [],
    failed: p.status === 'rejected' || v.status === 'rejected',
    facultyFailed: f.status === 'rejected' || d.status === 'rejected',
  }
}

const FACULTY_ERROR =
  'No se pudo leer la lista de docentes confirmados, así que ningún voto aparece como contado. Publica las reglas nuevas de Firestore y recarga.'


interface Voter {
  key: string
  name: string
  email: string
  voteIds: string[]
}

// Se monta solo cuando la cuenta ya pasó como administradora: antes de eso
// las reglas no dejan leer los votos.
function Dashboard() {
  const [projects, setProjects] = useState<Project[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  const [faculty, setFaculty] = useState<Map<string, Faculty>>(new Map())
  const [directors, setDirectors] = useState<Director[]>([])
  const [newDirector, setNewDirector] = useState('')
  const me = useSession().user?.email ?? ''
  const [votingOpen, setVotingOpenState] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [stamp, setStamp] = useState<Date | null>(null)
  const [live, setLive] = useState(false)

  const loadData = useCallback(async () => {
    setRefreshing(true)
    const data = await fetchAll()
    setProjects(data.projects)
    setVotes(data.votes)
    setFaculty(data.faculty)
    setDirectors(data.directors)
    setError(data.failed ? LOAD_ERROR : data.facultyFailed ? FACULTY_ERROR : '')
    setLoading(false)
    setRefreshing(false)
  }, [])

  useEffect(() => {
    let alive = true
    fetchAll().then((data) => {
      if (!alive) return
      setProjects(data.projects)
      setVotes(data.votes)
      setFaculty(data.faculty)
      setDirectors(data.directors)
      setError(data.failed ? LOAD_ERROR : data.facultyFailed ? FACULTY_ERROR : '')
      setLoading(false)
    })
    const unsub = onVotingStatusChange(setVotingOpenState)
    // Los votos llegan solos: no hace falta recargar para ver cómo va.
    const unsubVotes = onVotesChange(
      (next) => { if (alive) { setVotes(next); setStamp(new Date()); setLive(true) } },
      (e) => { console.error(e); if (alive) setLive(false) },
    )
    return () => { alive = false; unsub(); unsubVotes() }
  }, [])

  async function toggleVoting() {
    if (votingOpen === null) return
    const next = !votingOpen
    if (!confirm(next ? '¿Abrir la votación ahora?' : '¿Cerrar la votación ahora?')) return
    await setVotingOpen(next)
  }

  async function handleReset() {
    if (!confirm(`¿Borrar todos los votos de ${CURRENT.label}? Esta acción no se puede deshacer.`)) return
    if (!confirm(`¿Estás seguro? Se eliminarán los votos de ${CURRENT.label}. Los de ediciones anteriores no se tocan.`)) return
    await resetAllVotes()
    await loadData()
  }

  async function handleAnnul(voter: Voter) {
    if (!confirm(`¿Anular los ${voter.voteIds.length} votos de ${voter.name}${voter.email ? ` (${voter.email})` : ''}? No se puede deshacer.`)) return
    await deleteVotes(voter.voteIds)
    await loadData()
  }

  async function handleApprove(voter: Voter) {
    await approveFaculty([{ email: voter.email, name: voter.name }], me)
    await loadData()
  }

  async function handleRevoke(voter: Voter) {
    if (!confirm(`¿Quitar la confirmación de ${voter.name}? Sus votos dejarán de contar.`)) return
    await revokeFaculty(voter.email)
    await loadData()
  }

  async function handleAddDirector(e: React.FormEvent) {
    e.preventDefault()
    const { valid } = parseEmails(newDirector)
    if (valid.length === 0) { setError('Escribe un correo @udem.edu válido.'); return }
    for (const email of valid) await addDirector(email, me)
    setNewDirector('')
    await loadData()
  }

  async function toggleDirectorCareer(d: Director, career: Career) {
    const careers = d.careers.includes(career) ? d.careers.filter((c) => c !== career) : [...d.careers, career]
    await setDirectorCareers(d.email, careers)
    await loadData()
  }

  async function handleRemoveDirector(email: string) {
    if (!confirm(`¿Quitar a ${email} de las direcciones de programa?`)) return
    await removeDirector(email)
    await loadData()
  }

  // Los resultados solo cuentan votos de cuentas confirmadas como docentes.
  const isApproved = (email: string) => faculty.has(normalizeEmail(email))
  const counted = countedVotes(votes, faculty)
  const projectsMap = new Map(projects.map((p) => [p.id, { projectName: p.projectName, career: p.career }]))
  const { careerTallies, generalTally, totalVoters } = tallyVotes(counted, projectsMap)

  const votersMap = new Map<string, Voter>()
  for (const v of votes) {
    const key = v.voterUid ?? v.voterName
    const entry = votersMap.get(key) ?? { key, name: v.voterName, email: v.voterEmail ?? '', voteIds: [] }
    entry.voteIds.push(v.id)
    votersMap.set(key, entry)
  }
  // Primero quienes esperan confirmación.
  const voters = [...votersMap.values()].sort(
    (a, b) => Number(isApproved(a.email)) - Number(isApproved(b.email)) || a.name.localeCompare(b.name, 'es'),
  )
  const pendingVoters = voters.filter((v) => !isApproved(v.email)).length

  // Votos de cuentas aún sin confirmar: no cuentan, pero se muestran aparte
  // para saber si pueden cambiar el resultado.
  const waiting = tallyVotes(votes.filter((v) => !isApproved(v.voterEmail ?? '')), projectsMap)
  const byCount = (a: ResultRow, b: ResultRow) => b.count - a.count || b.pending - a.pending || a.name.localeCompare(b.name, 'es')
  const generalIds = new Set([...Object.keys(generalTally), ...Object.keys(waiting.generalTally)])
  const sections: Section[] = [
    {
      key: 'general',
      label: 'EAD',
      name: 'Mejor proyecto de la Escuela',
      rows: [...generalIds]
        .map((id) => ({
          id,
          count: generalTally[id] ?? 0,
          pending: waiting.generalTally[id] ?? 0,
          name: projectsMap.get(id)?.projectName ?? id,
          detail: projectsMap.get(id)?.career ?? '',
        }))
        .sort(byCount),
    },
    ...CAREERS.map((c) => ({
      key: c.key as string,
      label: c.key as string,
      name: c.name,
      rows: projects
        .filter((p) => inCareer(p, c.key))
        .map((p) => ({
          id: p.id,
          count: careerTallies[c.key]?.[p.id] ?? 0,
          pending: waiting.careerTallies[c.key]?.[p.id] ?? 0,
          name: p.projectName,
          detail: p.teamName,
        }))
        .sort(byCount),
    })).filter((s) => s.rows.length > 0),
  ]

  const lastVote = votes.reduce<Date | null>((max, v) => (!max || v.createdAt > max ? v.createdAt : max), null)
  const clock = (d: Date, seconds = false) =>
    d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })

  return (
    <Layout showBack>
      <div className="px-4 md:px-8 pb-20">
        <div className="pt-8 md:pt-10 stagger-in flex flex-wrap items-end justify-between gap-x-8 gap-y-3" data-i="0">
          <h1 className="cond text-[22vw] sm:text-[8.5rem] md:text-[11rem] -ml-[0.015em]">Admin</h1>
          <p className="code text-[13px] md:text-[15px] leading-[1.7] pb-2 md:pb-4">{CURRENT.label}</p>
        </div>

        <dl className="stagger-in grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10 mt-10 md:mt-14" data-i="1">
          <Fact value={votingOpen === null ? '—' : votingOpen ? 'Abierta' : 'Cerrada'} label="Votación" accent={votingOpen === true} />
          <Fact value={String(totalVoters)} label="Docentes que votaron" />
          <Fact value={String(pendingVoters)} label="Por confirmar" accent={pendingVoters > 0} />
          <Fact value={lastVote ? clock(lastVote) : '—'} label="Último voto" />
        </dl>

        <div className="stagger-in flex flex-wrap gap-2 mt-10" data-i="2">
          <button type="button" onClick={toggleVoting} disabled={votingOpen === null} className={ACTION} style={ACTION_STYLE}>
            → {votingOpen ? 'Cerrar votación' : 'Abrir votación'}
          </button>
          <Link to="/en-vivo" className={ACTION} style={ACTION_STYLE}>→ En vivo</Link>
          <Link to="/docentes" className={ACTION} style={ACTION_STYLE}>→ Docentes</Link>
          <Link to="/ceremony" className={ACTION} style={ACTION_STYLE}>→ Ceremonia</Link>
          <Link to="/upload" className={ACTION} style={ACTION_STYLE}>→ Editar proyectos</Link>
          <button type="button" onClick={loadData} disabled={refreshing} className={ACTION} style={ACTION_STYLE}>
            {refreshing ? 'Actualizando…' : '→ Actualizar'}
          </button>
        </div>

        <p className={`${LABEL} mt-4 tabular-nums`}>
          {live ? (
            <><span className="inline-block size-2 rounded-full bg-green-600 mr-2 align-middle" aria-hidden />En vivo{stamp ? ` · actualizado ${clock(stamp, true)}` : ''}</>
          ) : (
            'Sin conexión en vivo · usa Actualizar'
          )}
        </p>

        <p aria-live="polite" className="text-sm text-red-700 mt-2 min-h-5">{error}</p>

        {loading ? (
          <p className={`${LABEL} mt-16`}>Cargando…</p>
        ) : (
          <>
            <Row label="Quién va ganando" note="Solo votos confirmados">
              <Overview sections={sections} />
            </Row>

            {sections.map((s) => (
              <Row
                key={s.key}
                id={`resultado-${s.key}`}
                label={s.key === 'general' ? 'Mejor proyecto EAD' : `${s.label} · ${s.name}`}
                note={sectionNote(s)}
              >
                <Results rows={s.rows} empty="Sin votos aún" />
              </Row>
            ))}

            <Row label="Quién votó" note={`${voters.length} cuentas`}>
              {voters.length === 0 ? (
                <p className="text-base text-udem-black/65">Nadie ha votado todavía.</p>
              ) : (
                <ul className="max-w-4xl space-y-1">
                  {voters.map((v) => (
                    <li key={v.key} className="bg-white flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                      <span className="font-bold text-base">{v.name}</span>
                      <span className="code text-[13px] text-udem-black/70 normal-case">{v.email}</span>
                      <span className="code text-[13px] ml-auto">
                        {isApproved(v.email) ? 'Cuenta' : <span className="bg-udem-yellow px-1.5 py-0.5">Por confirmar</span>}
                      </span>
                      {isApproved(v.email) ? (
                        <button
                          type="button"
                          onClick={() => handleRevoke(v)}
                          className="code text-[13px] underline underline-offset-4 hover:text-red-700 focus-visible:text-red-700 outline-none"
                        >
                          Quitar confirmación
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApprove(v)}
                          className="code text-[13px] font-bold underline underline-offset-4 hover:bg-udem-yellow focus-visible:bg-udem-yellow outline-none"
                        >
                          Es docente
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAnnul(v)}
                        className="code text-[13px] underline underline-offset-4 hover:text-red-700 focus-visible:text-red-700 outline-none"
                      >
                        Anular sus votos
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Row>

            <Row label="Direcciones de programa" note={`${directors.length} ${directors.length === 1 ? 'cuenta' : 'cuentas'}`}>
              <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                Estas cuentas pueden entrar a <Link to="/docentes" className="underline underline-offset-4">Docentes</Link> y
                confirmar quién es docente, y ven el tablero <Link to="/en-vivo" className="underline underline-offset-4">En vivo</Link>. No
                abren ni cierran la votación ni borran votos. Marca su carrera para que
                acomoden sus proyectos en el <Link to="/espacios" className="underline underline-offset-4">Espacios Piso 6</Link>.
              </p>
              {directors.length > 0 && (
                <ul className="max-w-4xl space-y-1 mt-5">
                  {directors.map((d) => (
                    <li key={d.email} className="bg-white flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
                      <span className="code text-[13px] text-udem-black/70 normal-case">{d.email}</span>
                      <span className="flex flex-wrap gap-1" role="group" aria-label={`Carreras de ${d.email}`}>
                        {CAREERS.map((c) => (
                          <button
                            key={c.key}
                            type="button"
                            title={c.name}
                            aria-pressed={d.careers.includes(c.key)}
                            onClick={() => toggleDirectorCareer(d, c.key)}
                            className={`code text-[12px] px-2 py-1 border border-udem-black outline-none focus-visible:bg-udem-yellow ${d.careers.includes(c.key) ? 'bg-udem-black text-white' : 'bg-white text-udem-black/70'}`}
                          >
                            {c.key}
                          </button>
                        ))}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDirector(d.email)}
                        className="code text-[13px] ml-auto underline underline-offset-4 hover:text-red-700 focus-visible:text-red-700 outline-none"
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={handleAddDirector} className="flex flex-wrap gap-2 mt-5">
                <input
                  type="email"
                  value={newDirector}
                  onChange={(e) => setNewDirector(e.target.value)}
                  placeholder="direccion.programa@udem.edu"
                  aria-label="Correo de la dirección de programa"
                  className="code normal-case text-[13px] w-full max-w-sm p-3 bg-white border-2 border-udem-black/20 focus:border-udem-black outline-none"
                />
                <button type="submit" disabled={!newDirector.trim()} className={ACTION} style={ACTION_STYLE}>→ Agregar</button>
              </form>
            </Row>

            <Admins me={normalizeEmail(me)} />

            <Row label="Borrar votos">
              <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                Elimina todos los votos de {CURRENT.label}. Los de ediciones anteriores no se tocan. No se puede deshacer.
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="code text-[13px] md:text-sm mt-5 border-2 border-red-700 text-red-700 px-5 py-3 hover:bg-red-700 hover:text-white focus-visible:bg-red-700 focus-visible:text-white outline-none"
                style={ACTION_STYLE}
              >
                Borrar votos de {CURRENT.label}
              </button>
            </Row>
          </>
        )}
      </div>
    </Layout>
  )
}

// Quién entra a Admin y a En vivo. Va aparte del resto del tablero: si las
// reglas de la base todavía no dejan leer la lista, lo demás sigue funcionando.
function Admins({ me }: { me: string }) {
  const [admins, setAdmins] = useState<string[] | null>(null)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setAdmins(await getAdmins())
      setError('')
    } catch (err) {
      console.error(err)
      setError('No se pudo leer la lista. Falta publicar la regla nueva de «admins» en Firestore.')
    }
  }, [])
  useEffect(() => { load() }, [load])

  async function change(work: () => Promise<unknown>) {
    setBusy(true)
    try {
      await work()
      await load()
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar el cambio. Comprueba que la regla nueva de «admins» esté publicada.')
    } finally {
      setBusy(false)
    }
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    const { valid } = parseEmails(email)
    if (valid.length === 0) { setError('Escribe un correo @udem.edu válido.'); return }
    if (!confirm(`¿Dar acceso completo de administración a ${valid.join(', ')}?`)) return
    change(async () => {
      for (const a of valid) await addAdmin(a, me)
      setEmail('')
    })
  }

  function handleRemove(target: string) {
    if (!confirm(`¿Quitar a ${target} de administración?`)) return
    change(() => removeAdmin(target))
  }

  return (
    <Row label="Administración" note={admins ? `${admins.length} ${admins.length === 1 ? 'cuenta' : 'cuentas'}` : undefined}>
      <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
        Estas cuentas entran a Admin y a <Link to="/en-vivo" className="underline underline-offset-4">En vivo</Link>: ven
        los resultados, abren y cierran la votación, anulan y borran votos.
      </p>
      {admins && admins.length > 0 && (
        <ul className="max-w-4xl space-y-1 mt-5">
          {admins.map((a) => (
            <li key={a} className="bg-white flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
              <span className="code text-[13px] text-udem-black/70 normal-case">{a}</span>
              {a === me ? (
                <span className="code text-[13px] ml-auto text-udem-black/50">Tu cuenta</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemove(a)}
                  className="code text-[13px] ml-auto underline underline-offset-4 hover:text-red-700 focus-visible:text-red-700 outline-none disabled:opacity-50"
                >
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleAdd} className="flex flex-wrap gap-2 mt-5">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nombre.apellido@udem.edu"
          aria-label="Correo de la cuenta administradora"
          className="code normal-case text-[13px] w-full max-w-sm p-3 bg-white border-2 border-udem-black/20 focus:border-udem-black outline-none"
        />
        <button type="submit" disabled={busy || !email.trim()} className={ACTION} style={ACTION_STYLE}>→ Agregar</button>
      </form>
      <p aria-live="polite" className="text-sm text-red-700 mt-3 min-h-5">{error}</p>
    </Row>
  )
}

function Fact({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className={`${LABEL} mt-3`}>{label}</dt>
      <dd className="cond text-[13vw] sm:text-6xl lg:text-7xl tabular-nums whitespace-nowrap">
        <span className={accent ? 'bg-udem-yellow px-[0.08em] -ml-[0.08em]' : undefined}>{value}</span>
      </dd>
    </div>
  )
}

function Row({ id, label, note, children }: { id?: string; label: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="grid md:grid-cols-12 gap-x-8 gap-y-4 mt-14 md:mt-20 scroll-mt-6">
      <div className="md:col-span-3">
        <h2 className={LABEL}>{label}</h2>
        {note && <p className="code text-[13px] text-udem-black/50 mt-1 tabular-nums">{note}</p>}
      </div>
      <div className="md:col-span-9">{children}</div>
    </section>
  )
}

interface ResultRow {
  id: string
  count: number
  /** Votos de cuentas sin confirmar: todavía no cuentan. */
  pending: number
  name: string
  detail: string
}

interface Section {
  key: string
  label: string
  name: string
  rows: ResultRow[]
}

const sum = (rows: ResultRow[], field: 'count' | 'pending') => rows.reduce((a, r) => a + r[field], 0)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function sectionNote(s: Section) {
  const waiting = sum(s.rows, 'pending')
  return `${plural(sum(s.rows, 'count'), 'voto', 'votos')}${waiting > 0 ? ` · ${waiting} por confirmar` : ''}`
}

// Una tarjeta por premio: quién va arriba, con cuánta ventaja y si los votos
// que faltan por confirmar alcanzan para cambiarlo.
function Overview({ sections }: { sections: Section[] }) {
  return (
    <ul className="grid sm:grid-cols-2 xl:grid-cols-4 gap-1">
      {sections.map((s) => {
        const top = s.rows[0]?.count ?? 0
        const leaders = top > 0 ? s.rows.filter((r) => r.count === top) : []
        const second = s.rows.find((r) => r.count < top)?.count ?? 0
        const margin = top - second
        const waiting = sum(s.rows, 'pending')
        const tie = leaders.length > 1
        const open = leaders.length === 1 && waiting >= margin
        return (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => document.getElementById(`resultado-${s.key}`)?.scrollIntoView({ behavior: 'smooth' })}
              className="w-full h-full text-left bg-white p-4 flex flex-col gap-3 outline-none hover:bg-udem-yellow/40 focus-visible:bg-udem-yellow/40"
              style={ACTION_STYLE}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="code text-[13px] font-bold">{s.label}</span>
                <span className="code text-[13px] text-udem-black/60 tabular-nums">{plural(sum(s.rows, 'count'), 'voto', 'votos')}</span>
              </span>
              {leaders.length === 0 ? (
                <span className="text-base text-udem-black/55">Sin votos aún</span>
              ) : (
                <>
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-lg leading-tight font-bold">
                      {tie && <span className="code text-[13px] bg-udem-yellow px-1.5 py-0.5 mr-2 align-middle">Empate</span>}
                      {leaders.map((l) => l.name).join(' · ')}
                    </span>
                    <span className="cond text-5xl tabular-nums leading-[0.8] shrink-0">{top}</span>
                  </span>
                  <span className="code text-[13px] text-udem-black/70 mt-auto">
                    {tie ? `${leaders.length} proyectos con ${plural(top, 'voto', 'votos')}` : `+${margin} sobre el segundo`}
                  </span>
                </>
              )}
              {waiting > 0 && (
                <span className="code text-[13px] text-udem-black/70">
                  {open || tie || leaders.length === 0 ? (
                    <span className="bg-udem-yellow px-1.5 py-0.5">{waiting} por confirmar pueden cambiarlo</span>
                  ) : (
                    `${waiting} por confirmar no lo cambian`
                  )}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Results({ rows, empty }: { rows: ResultRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-base text-udem-black/65">{empty}</p>
  const total = rows.reduce((a, r) => a + r.count, 0)
  const top = rows[0].count
  return (
    <ol className="max-w-4xl space-y-1">
      {rows.map((r) => {
        const pct = total > 0 ? Math.round((r.count / total) * 100) : 0
        // Puede haber empate: todos los que igualan el máximo van marcados.
        const leading = r.count > 0 && r.count === top
        return (
          <li key={r.id} className="relative bg-white flex items-center gap-4 px-4 py-3 overflow-hidden">
            <span
              className={`absolute inset-y-0 left-0 ${leading ? 'bg-udem-yellow' : 'bg-udem-black/[0.07]'}`}
              style={{ width: `${pct}%`, transition: `width 600ms ${EASE}` }}
              aria-hidden
            />
            <div className="relative flex-1 min-w-0">
              <p className={`text-base leading-snug truncate ${leading ? 'font-bold' : ''}`}>{r.name}</p>
              <p className="text-sm text-udem-black/65 truncate">{r.detail}</p>
            </div>
            {r.pending > 0 && (
              <p className="relative code text-[13px] text-udem-black/70 tabular-nums shrink-0" title="Votos de cuentas aún sin confirmar; no cuentan todavía">
                +{r.pending} por confirmar
              </p>
            )}
            <p className="relative cond text-4xl tabular-nums shrink-0">{r.count}</p>
            <p className="relative code text-[13px] text-udem-black/70 tabular-nums w-10 text-right shrink-0">{pct}%</p>
          </li>
        )
      })}
    </ol>
  )
}
