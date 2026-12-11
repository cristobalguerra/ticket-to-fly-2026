import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CAREERS, inCareer, type Project, type Vote } from '../types'
import { getProjects } from '../lib/projects'
import { CURRENT } from '../lib/editions'
import { onVotesChange } from '../lib/votes'
import { normalizeEmail, onFacultyChange } from '../lib/faculty'
import { onVotingStatusChange } from '../lib/settings'
import AuthGate from '../components/AuthGate'
import { useSession } from '../lib/auth'

// Tablero para seguir la votación mientras ocurre. Lo ven administración y
// direcciones de programa: las reglas de la base no dejan leer los votos a
// nadie más.

export default function Live() {
  return (
    <AuthGate label="En vivo" director deniedRole="para ver el tablero">
      <Board />
    </AuthGate>
  )
}

interface Row {
  id: string
  name: string
  /** Votos de docentes confirmados: los que cuentan. */
  count: number
  /** Votos de cuentas aún sin confirmar. */
  pending: number
}

interface Section {
  key: string
  label: string
  name: string
  rows: Row[]
}

// Solo en desarrollo local: ?demo llena el tablero con votos inventados para
// revisar el diseño sin cuenta de administración. No existe en el build publicado.
const DEMO = import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')

function demoVotes(projects: Project[]): { votes: Vote[]; faculty: Set<string> } {
  const votes: Vote[] = []
  const faculty = new Set<string>()
  for (let i = 0; i < 64; i++) {
    const email = `docente${i}@udem.edu`
    if (i % 4 !== 0) faculty.add(email)
    const base = { voterName: `Docente ${i}`, voterUid: `u${i}`, voterEmail: email, createdAt: new Date(Date.now() - i * 40_000) }
    const pick = (list: Project[]) => list[Math.floor(((i * 7919) % 97) / 97 * Math.min(list.length, 4))]
    for (const c of CAREERS) {
      const list = projects.filter((p) => inCareer(p, c.key))
      if (list.length) votes.push({ ...base, id: `${i}-${c.key}`, career: c.key, projectId: pick(list).id, voteType: 'career' })
    }
    if (projects.length) votes.push({ ...base, id: `${i}-g`, career: 'general', projectId: pick(projects).id, voteType: 'general' })
  }
  return { votes, faculty }
}

/** «Título: subtítulo largo» se lee mejor de lejos como «Título». */
const shortName = (name: string) => name.split(':')[0].trim() || name

function Board() {
  const { admin } = useSession()
  const [projects, setProjects] = useState<Project[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  const [faculty, setFaculty] = useState<Set<string>>(new Set())
  const [votingOpen, setVotingOpen] = useState<boolean | null>(null)
  const [live, setLive] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const fail = (e: Error) => { console.error(e); if (alive) { setLive(false); setError('Se perdió la conexión en vivo. Recarga la página.') } }
    getProjects(CURRENT, { fresh: true })
      .then((p) => {
        if (!alive) return
        setProjects(p)
        if (DEMO) { const d = demoVotes(p); setVotes(d.votes); setFaculty(d.faculty); setLive(true) }
      })
      .catch(fail)
    const unsubs = [onVotingStatusChange((open) => { if (alive) setVotingOpen(open) })]
    if (!DEMO) {
      unsubs.push(
        onVotesChange((next) => { if (alive) { setVotes(next); setLive(true); setError('') } }, fail),
        onFacultyChange((next) => { if (alive) setFaculty(next) }, fail),
      )
    }
    return () => { alive = false; unsubs.forEach((u) => u()) }
  }, [])

  const { sections, confirmed, pendingVoters, lastVote } = useMemo(() => {
    const ok = (v: Vote) => faculty.has(normalizeEmail(v.voterEmail ?? ''))
    const tally = new Map<string, { count: number; pending: number }>()
    const voters = new Map<string, boolean>()
    let last: Date | null = null
    for (const v of votes) {
      const key = `${v.voteType === 'general' ? 'general' : v.career}|${v.projectId}`
      const t = tally.get(key) ?? { count: 0, pending: 0 }
      if (ok(v)) t.count++
      else t.pending++
      tally.set(key, t)
      voters.set(v.voterUid ?? v.voterName, ok(v))
      if (!last || v.createdAt > last) last = v.createdAt
    }
    const rows = (key: string, list: Project[]): Row[] =>
      list
        .map((p) => ({ id: p.id, name: shortName(p.projectName), ...(tally.get(`${key}|${p.id}`) ?? { count: 0, pending: 0 }) }))
        .filter((r) => r.count + r.pending > 0)
        .sort((a, b) => b.count - a.count || b.pending - a.pending || a.name.localeCompare(b.name, 'es'))
    const sections: Section[] = [
      { key: 'general', label: 'EAD', name: 'Mejor proyecto de la Escuela', rows: rows('general', projects) },
      ...CAREERS
        .map((c) => ({ key: c.key as string, label: c.key as string, name: c.name, list: projects.filter((p) => inCareer(p, c.key)) }))
        .filter((s) => s.list.length > 0)
        .map(({ list, ...s }) => ({ ...s, rows: rows(s.key, list) })),
    ]
    const all = [...voters.values()]
    return { sections, confirmed: all.filter(Boolean).length, pendingVoters: all.filter((x) => !x).length, lastVote: last as Date | null }
  }, [projects, votes, faculty])

  const clock = (d: Date) => d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })

  return (
    <div className="min-h-dvh bg-board text-white px-4 md:px-8 pb-10">
      <header className="h-14 flex items-center gap-4">
        <Link to={admin ? '/admin' : '/docentes'} className="code text-[13px] md:text-[15px] text-white/70 hover:text-udem-yellow focus-visible:text-udem-yellow outline-none">
          ← {admin ? 'Admin' : 'Docentes'}
        </Link>
        <p className="code text-[13px] md:text-[15px] text-white/70 ml-auto">
          <span className={`inline-block size-2 rounded-full mr-2 align-middle ${live ? 'bg-green-500' : 'bg-white/30'}`} aria-hidden />
          {live ? 'En vivo' : 'Conectando…'} · Ticket to Fly <span className="text-udem-yellow">{CURRENT.key}</span>
        </p>
      </header>

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6 mt-4 md:mt-6">
        <Fact value={votingOpen === null ? '—' : votingOpen ? 'Abierta' : 'Cerrada'} label="Votación" accent={votingOpen === true} />
        <Fact value={String(confirmed)} label="Docentes que votaron" />
        <Fact value={String(pendingVoters)} label="Por confirmar" accent={pendingVoters > 0} />
        <Fact value={lastVote ? clock(lastVote) : '—'} label="Último voto" />
      </dl>

      <p aria-live="polite" className="text-sm text-red-400 mt-3 min-h-5">{error}</p>

      <ul className="grid md:grid-cols-2 xl:grid-cols-4 gap-1 mt-4">
        {sections.map((s) => (
          <li key={s.key} className={`bg-white/[0.06] p-4 md:p-5 ${s.key === 'general' ? 'md:col-span-2' : ''}`}>
            <Card section={s} rows={s.key === 'general' ? 5 : 3} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function Fact({ value, label, accent = false }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="code text-[13px] text-white/60 mt-1">{label}</dt>
      <dd className={`cond text-[2.6rem] sm:text-6xl md:text-7xl tabular-nums leading-[0.85] ${accent ? 'text-udem-yellow' : ''}`}>{value}</dd>
    </div>
  )
}

function Card({ section, rows }: { section: Section; rows: number }) {
  const top = section.rows[0]
  const score = (r: Row) => `${r.count}|${r.pending}`
  return (
    <>
      <h2 className="flex items-baseline gap-3">
        <span className="code text-[15px] font-bold text-udem-yellow">{section.label}</span>
        <span className="code text-[13px] text-white/55 truncate">{section.name}</span>
      </h2>
      {!top ? (
        <p className="text-lg text-white/45 mt-4">Sin votos aún</p>
      ) : (
        <ol className="mt-3 divide-y divide-white/10">
          {section.rows.slice(0, rows).map((r) => {
            const leading = score(r) === score(top)
            return (
              <li key={r.id} className="flex items-center gap-4 py-2.5">
                <p className={`flex-1 min-w-0 leading-tight line-clamp-2 ${leading ? 'text-xl md:text-2xl font-bold' : 'text-base md:text-lg text-white/75'}`}>
                  {r.name}
                </p>
                {r.pending > 0 && <p className="code text-[13px] text-white/55 tabular-nums shrink-0">+{r.pending}</p>}
                <p className={`cond tabular-nums leading-[0.85] shrink-0 ${leading ? 'text-6xl text-udem-yellow' : 'text-4xl text-white/75'}`}>{r.count}</p>
              </li>
            )
          })}
        </ol>
      )}
    </>
  )
}
