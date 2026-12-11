import { Link } from 'react-router-dom'
import { useCallback, useEffect, useState } from 'react'
import { useSession } from '../lib/auth'
import { CURRENT } from '../lib/editions'
import {
  approveFaculty, getFaculty, getVoters, normalizeEmail, parseEmails, revokeFaculty, type Faculty as FacultyEntry, type VoterRecord,
} from '../lib/faculty'
import Layout from '../components/Layout'
import AuthGate from '../components/AuthGate'

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'
const LABEL = 'code text-[13px] md:text-sm text-udem-black/70'
const ACTION =
  'code text-[13px] md:text-sm bg-udem-black text-white px-5 py-3.5 hover:bg-udem-yellow hover:text-black focus-visible:bg-udem-yellow focus-visible:text-black outline-none disabled:opacity-50'
const ACTION_STYLE = { transition: `background-color 160ms ${EASE}, color 160ms ${EASE}` }
const LINK = 'code text-[13px] underline underline-offset-4 outline-none disabled:opacity-50'

export default function Faculty() {
  return (
    <AuthGate label="Docentes" director>
      <Panel />
    </AuthGate>
  )
}

const LOAD_ERROR = 'No se pudo cargar la lista. Comprueba que tu cuenta tenga permiso y recarga.'

function Panel() {
  const session = useSession()
  const me = session.user?.email ?? ''
  const [voters, setVoters] = useState<VoterRecord[]>([])
  const [faculty, setFaculty] = useState<Map<string, FacultyEntry>>(new Map())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [paste, setPaste] = useState('')
  const [pasteNote, setPasteNote] = useState('')

  const load = useCallback(async () => {
    try {
      const [v, f] = await Promise.all([getVoters(), getFaculty()])
      setVoters(v)
      setFaculty(f)
      setError('')
    } catch (err) {
      console.error(err)
      setError(LOAD_ERROR)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key)
    try {
      await action()
      await load()
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar el cambio. Intenta de nuevo.')
    } finally {
      setBusy('')
    }
  }

  async function handlePaste() {
    const { valid, invalid } = parseEmails(paste)
    if (valid.length === 0) { setPasteNote('No hay correos @udem.edu válidos en la lista.'); return }
    await run('paste', () => approveFaculty(valid.map((email) => ({ email })), me))
    setPaste('')
    setPasteNote(
      `${valid.length} ${valid.length === 1 ? 'correo confirmado' : 'correos confirmados'}.` +
        (invalid.length ? ` Se omitieron ${invalid.length}: ${invalid.join(', ')}` : ''),
    )
  }

  const sorted = [...voters].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const pending = sorted.filter((v) => !faculty.has(normalizeEmail(v.email)))
  const counted = sorted.filter((v) => faculty.has(normalizeEmail(v.email)))
  const votedEmails = new Set(voters.map((v) => normalizeEmail(v.email)))
  const notVoted = [...faculty.values()].filter((f) => !votedEmails.has(f.email)).sort((a, b) => a.email.localeCompare(b.email))

  return (
    <Layout showBack>
      <div className="px-4 md:px-8 pb-20">
        <div className="pt-8 md:pt-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <h1 className="cond text-[18vw] sm:text-[8.5rem] md:text-[11rem] -ml-[0.015em]">Docentes</h1>
          <p className="code text-[13px] md:text-[15px] leading-[1.7] pb-2 md:pb-4">{CURRENT.label}</p>
        </div>

        <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch] mt-8">
          Cualquier cuenta @udem.edu puede dejar su voto, pero solo cuenta cuando aquí se confirma que es de un docente.
          Aquí no se ve por quién votó cada persona.
        </p>
        <p className="mt-5">
          <Link to="/en-vivo" className="code text-[13px] md:text-sm bg-udem-black text-white px-5 py-3.5 inline-block hover:bg-udem-yellow hover:text-black focus-visible:bg-udem-yellow focus-visible:text-black outline-none">
            → En vivo
          </Link>
        </p>

        <p aria-live="polite" className="text-sm text-red-700 mt-4 min-h-5">{error}</p>

        {loading ? (
          <p className={`${LABEL} mt-12`}>Cargando…</p>
        ) : (
          <>
            <Row label="Por confirmar" note={`${pending.length} ${pending.length === 1 ? 'cuenta' : 'cuentas'}`}>
              {pending.length === 0 ? (
                <p className="text-base text-udem-black/65">No hay votos esperando confirmación.</p>
              ) : (
                <>
                  <ul className="max-w-4xl space-y-1">
                    {pending.map((v) => (
                      <li key={v.uid} className="bg-white flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                        <span className="font-bold text-base">{v.name}</span>
                        <span className="code text-[13px] text-udem-black/70 normal-case">{v.email}</span>
                        <button
                          type="button"
                          disabled={busy !== ''}
                          onClick={() => run(v.uid, () => approveFaculty([{ email: v.email, name: v.name }], me))}
                          className={`${LINK} ml-auto font-bold hover:bg-udem-yellow focus-visible:bg-udem-yellow`}
                        >
                          {busy === v.uid ? 'Guardando…' : 'Es docente'}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-udem-black/65 mt-3 max-w-[62ch]">
                    Si una cuenta no es de un docente, déjala sin confirmar: su voto no se cuenta.
                  </p>
                </>
              )}
            </Row>

            <Row label="Votos que cuentan" note={`${counted.length} ${counted.length === 1 ? 'docente' : 'docentes'}`}>
              {counted.length === 0 ? (
                <p className="text-base text-udem-black/65">Todavía no hay votos confirmados.</p>
              ) : (
                <ul className="max-w-4xl space-y-1">
                  {counted.map((v) => (
                    <li key={v.uid} className="bg-white flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                      <span className="font-bold text-base">{v.name}</span>
                      <span className="code text-[13px] text-udem-black/70 normal-case">{v.email}</span>
                      <button
                        type="button"
                        disabled={busy !== ''}
                        onClick={() => {
                          if (confirm(`¿Quitar la confirmación de ${v.name}? Su voto dejará de contar.`)) run(v.uid, () => revokeFaculty(v.email))
                        }}
                        className={`${LINK} ml-auto hover:text-red-700 focus-visible:text-red-700`}
                      >
                        Quitar confirmación
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Row>

            <Row label="Confirmar por adelantado">
              <p className="text-base md:text-[17px] leading-[1.6] text-udem-black/85 max-w-[62ch]">
                Pega los correos de docentes que ya conoces. Cuando voten, su voto contará sin esperar.
              </p>
              <textarea
                value={paste}
                onChange={(e) => { setPaste(e.target.value); setPasteNote('') }}
                rows={4}
                placeholder={'nombre.apellido@udem.edu\notro.docente@udem.edu'}
                aria-label="Correos de docentes"
                className="code normal-case text-[13px] w-full max-w-2xl mt-4 p-3 bg-white border-2 border-udem-black/20 focus:border-udem-black outline-none"
              />
              <div>
                <button type="button" onClick={handlePaste} disabled={busy !== '' || !paste.trim()} className={`${ACTION} mt-3`} style={ACTION_STYLE}>
                  {busy === 'paste' ? 'Guardando…' : '→ Confirmar correos'}
                </button>
              </div>
              <p aria-live="polite" className="text-sm text-udem-black/75 mt-3 min-h-5 max-w-[62ch]">{pasteNote}</p>
            </Row>

            {notVoted.length > 0 && (
              <Row label="Confirmados sin voto" note={`${notVoted.length} ${notVoted.length === 1 ? 'correo' : 'correos'}`}>
                <ul className="max-w-4xl space-y-1">
                  {notVoted.map((f) => (
                    <li key={f.email} className="bg-white flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                      <span className="code text-[13px] text-udem-black/70 normal-case">{f.email}</span>
                      <button
                        type="button"
                        disabled={busy !== ''}
                        onClick={() => run(f.email, () => revokeFaculty(f.email))}
                        className={`${LINK} ml-auto hover:text-red-700 focus-visible:text-red-700`}
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              </Row>
            )}
          </>
        )}
      </div>
    </Layout>
  )
}

function Row({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="grid md:grid-cols-12 gap-x-8 gap-y-4 mt-14 md:mt-20">
      <div className="md:col-span-3">
        <h2 className={LABEL}>{label}</h2>
        {note && <p className="code text-[13px] text-udem-black/50 mt-1 tabular-nums">{note}</p>}
      </div>
      <div className="md:col-span-9">{children}</div>
    </section>
  )
}
