import {
  collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase'
import { DOMAIN } from './auth'
import { CURRENT, type Edition } from './editions'
import type { Career } from '../types'

// Quién puede votar se decide después de votar: cualquier cuenta @udem.edu
// deja su voto, pero solo cuenta cuando administración o una dirección de
// programa confirma que esa cuenta es de un docente.
//
//   faculty/{correo}      docente confirmado (vale para todas las ediciones)
//   directors/{correo}    dirección de programa: puede confirmar docentes
//   voters/{edición_uid}  quién votó, sin el contenido del voto: es lo único
//                         que ven las direcciones

export interface Faculty {
  email: string
  name: string
  approvedBy: string
}

export interface VoterRecord {
  uid: string
  name: string
  email: string
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** Separa una lista pegada (comas, espacios o saltos de línea) en correos @udem.edu válidos. */
export function parseEmails(text: string): { valid: string[]; invalid: string[] } {
  const valid = new Set<string>()
  const invalid: string[] = []
  for (const raw of text.split(/[\s,;]+/)) {
    const email = normalizeEmail(raw.replace(/^<|>$/g, ''))
    if (!email) continue
    if (/^[^@\s]+@[^@\s]+$/.test(email) && email.endsWith(`@${DOMAIN}`)) valid.add(email)
    else invalid.push(raw)
  }
  return { valid: [...valid], invalid }
}

export async function getFaculty(): Promise<Map<string, Faculty>> {
  const snap = await getDocs(collection(db, 'faculty'))
  return new Map(snap.docs.map((d) => [d.id, { email: d.id, name: d.data().name ?? '', approvedBy: d.data().approvedBy ?? '' }]))
}

/** Correos confirmados, en vivo: avisa cada vez que se confirma o se quita a alguien. */
export function onFacultyChange(onFaculty: (emails: Set<string>) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(db, 'faculty'), (snap) => onFaculty(new Set(snap.docs.map((d) => d.id))), onError)
}

export async function approveFaculty(people: { email: string; name?: string }[], approvedBy: string) {
  for (let i = 0; i < people.length; i += 400) {
    const batch = writeBatch(db)
    for (const p of people.slice(i, i + 400)) {
      const email = normalizeEmail(p.email)
      batch.set(doc(db, 'faculty', email), {
        email, name: p.name ?? '', approvedBy: normalizeEmail(approvedBy), approvedAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
}

export function revokeFaculty(email: string) {
  return deleteDoc(doc(db, 'faculty', normalizeEmail(email)))
}

/** true = confirmado, false = pendiente, null = no se pudo consultar. */
export async function isApprovedFaculty(email: string): Promise<boolean | null> {
  try {
    return (await getDoc(doc(db, 'faculty', normalizeEmail(email)))).exists()
  } catch {
    return null
  }
}

export interface Director {
  email: string
  /** Carreras cuyos proyectos acomoda en el plano. */
  careers: Career[]
}

export async function getDirectors(): Promise<Director[]> {
  const snap = await getDocs(collection(db, 'directors'))
  return snap.docs
    .map((d) => ({ email: d.id, careers: (d.data().careers ?? []) as Career[] }))
    .sort((a, b) => a.email.localeCompare(b.email))
}

export function setDirectorCareers(email: string, careers: Career[]) {
  return updateDoc(doc(db, 'directors', normalizeEmail(email)), { careers })
}

export function addDirector(email: string, addedBy: string) {
  const id = normalizeEmail(email)
  return setDoc(doc(db, 'directors', id), { email: id, careers: [], addedBy: normalizeEmail(addedBy), addedAt: serverTimestamp() })
}

export function removeDirector(email: string) {
  return deleteDoc(doc(db, 'directors', normalizeEmail(email)))
}

// Administración: acceso completo a Admin y En vivo. id = correo en minúsculas.
export async function getAdmins(): Promise<string[]> {
  const snap = await getDocs(collection(db, 'admins'))
  return snap.docs.map((d) => d.id).sort((a, b) => a.localeCompare(b))
}

export function addAdmin(email: string, addedBy: string) {
  const id = normalizeEmail(email)
  return setDoc(doc(db, 'admins', id), { email: id, addedBy: normalizeEmail(addedBy), addedAt: serverTimestamp() })
}

export function removeAdmin(email: string) {
  return deleteDoc(doc(db, 'admins', normalizeEmail(email)))
}

function voterRef(uid: string, edition: Edition = CURRENT) {
  return doc(db, 'voters', `${edition.key}_${uid}`)
}

/**
 * Deja constancia de que la cuenta votó. Va aparte de los votos a propósito:
 * si este registro falla, el voto ya quedó guardado y se reintenta la próxima
 * vez que la persona abra la votación.
 */
export async function recordVoter(voter: VoterRecord) {
  try {
    await setDoc(voterRef(voter.uid), {
      uid: voter.uid, name: voter.name, email: normalizeEmail(voter.email), edition: CURRENT.key, createdAt: serverTimestamp(),
    })
  } catch (err) {
    console.error(err)
  }
}

export async function getVoters(edition: Edition = CURRENT): Promise<VoterRecord[]> {
  const snap = await getDocs(query(collection(db, 'voters'), where('edition', '==', edition.key)))
  return snap.docs.map((d) => ({ uid: d.data().uid, name: d.data().name ?? '', email: d.data().email ?? '' }))
}
