import type { Project } from '../types'

// Copia local de los proyectos de una edición, en IndexedDB (las portadas
// pesan varios MB y no caben en localStorage). Evita volver a leer toda la
// colección cada vez que alguien abre Proyectos, Espacios o la boleta: el
// plan gratuito de Firestore cobra una lectura por proyecto y por visita.
// Si IndexedDB no está disponible, todo falla en silencio y se lee de la red.

const DB = 'ttf-cache'
const STORE = 'projects'

interface Entry {
  at: number
  projects: Project[]
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = work(tx.objectStore(STORE))
        tx.oncomplete = () => { db.close(); resolve(req.result) }
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
      }),
  )
}

/** Los proyectos guardados de la edición, si la copia tiene menos de `maxAge` ms. */
export async function readCached(key: string, maxAge: number): Promise<Project[] | null> {
  try {
    const entry = await run<Entry | undefined>('readonly', (s) => s.get(key))
    if (!entry || !Array.isArray(entry.projects)) return null
    const age = Date.now() - entry.at
    return age >= 0 && age < maxAge ? entry.projects : null
  } catch {
    return null
  }
}

export async function writeCached(key: string, projects: Project[]) {
  try {
    await run('readwrite', (s) => s.put({ at: Date.now(), projects } satisfies Entry, key))
  } catch {
    // Sin copia local: la próxima visita lee de la red.
  }
}

export async function clearCached() {
  try {
    await run('readwrite', (s) => s.clear())
  } catch {
    // Nada que borrar.
  }
}
