import {
  collection, addDoc, getDocs, deleteDoc, doc, query, orderBy, where, serverTimestamp, updateDoc,
} from 'firebase/firestore'
import { db } from '../firebase'
import { inCareer, type Project, type Career } from '../types'
import { CURRENT, type Edition } from './editions'
import { clearCached, readCached, writeCached } from './projectCache'

const col = collection(db, 'projects')

/** Limpia una lista de correos escrita a mano: minúsculas, sin repetidos, solo @udem.edu. */
export function parseEditors(text: string): string[] {
  const emails = text.toLowerCase().split(/[\s,;]+/).filter((e) => /^[^@\s]+@udem\.edu$/.test(e))
  return [...new Set(emails)]
}

export function canEdit(project: Project, email: string | null | undefined, admin: boolean): boolean {
  return admin || (!!email && (project.editors ?? []).includes(email.toLowerCase()))
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

async function resizeImage(file: File, maxWidth = 800): Promise<string> {
  const base64 = await fileToBase64(file)
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      let w = img.width
      let h = img.height
      if (w > maxWidth) {
        h = (h * maxWidth) / w
        w = maxWidth
      }
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.7))
    }
    img.src = base64
  })
}

export async function addProject(
  data: Omit<Project, 'id' | 'coverUrl' | 'createdAt'>,
  imageFile: File,
): Promise<string> {
  // `editors` llega con el correo de quien lo crea (o la lista que ponga administración).
  const coverUrl = await resizeImage(imageFile)

  const docRef = await addDoc(col, {
    career: data.career,
    withCareer: data.withCareer ?? null,
    projectName: data.projectName,
    teamName: data.teamName,
    description: data.description,
    slotId: data.slotId ?? null,
    editors: data.editors ?? [],
    coverUrl,
    edition: CURRENT.key,
    createdAt: serverTimestamp(),
  })

  await invalidate()
  return docRef.id
}

// Cuánto dura la copia local. La edición en curso cambia mientras se suben
// proyectos; las anteriores ya no cambian.
const TTL_CURRENT = 10 * 60_000
const TTL_ARCHIVED = 24 * 60 * 60_000

/** Tras cualquier cambio a un proyecto: la siguiente lectura va a la red. */
function invalidate() {
  byCareerCache = null
  return clearCached()
}

// Los proyectos de cada edición se separan por fecha de creación, sin migrar
// ni modificar documentos de semestres anteriores.
//
// Por defecto sirve la copia local si es reciente. `fresh` obliga a leer de
// la red: lo usan las pantallas donde se administra o se edita.
export async function getProjects(edition: Edition = CURRENT, { fresh = false } = {}): Promise<Project[]> {
  if (!fresh) {
    const cached = await readCached(edition.key, edition.to ? TTL_ARCHIVED : TTL_CURRENT)
    if (cached) return cached
  }

  const bounds = [where('createdAt', '>=', edition.from)]
  if (edition.to) bounds.push(where('createdAt', '<', edition.to))

  const snap = await getDocs(query(col, ...bounds, orderBy('createdAt', 'asc')))
  const projects = snap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
    createdAt: d.data().createdAt?.toDate?.() ?? new Date(),
  })) as Project[]
  await writeCached(edition.key, projects)
  return projects
}

// La votación pide los proyectos carrera por carrera; se descarga la edición
// una sola vez y se reparte en memoria.
let byCareerCache: { key: string; at: number; promise: Promise<Project[]> } | null = null

export async function getProjectsByCareer(career: Career, edition: Edition = CURRENT): Promise<Project[]> {
  if (!byCareerCache || byCareerCache.key !== edition.key || Date.now() - byCareerCache.at > 60_000) {
    const promise = getProjects(edition)
    promise.catch(() => { byCareerCache = null })
    byCareerCache = { key: edition.key, at: Date.now(), promise }
  }
  return (await byCareerCache.promise).filter((p) => inCareer(p, career))
}

export async function updateProject(
  id: string,
  data: Partial<Pick<Project, 'career' | 'withCareer' | 'projectName' | 'teamName' | 'description' | 'slotId' | 'editors'>>,
  imageFile?: File,
) {
  const updates: Record<string, unknown> = { ...data }
  if (imageFile) {
    updates.coverUrl = await resizeImage(imageFile)
  }
  await updateDoc(doc(db, 'projects', id), updates)
  await invalidate()
}

export async function deleteProject(id: string) {
  await deleteDoc(doc(db, 'projects', id))
  await invalidate()
}

/** Asigna o libera (null) el lugar del proyecto en el plano. */
export async function setProjectSlot(id: string, slotId: string | null) {
  await updateDoc(doc(db, 'projects', id), { slotId })
  await invalidate()
}
