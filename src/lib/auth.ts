import { useEffect, useState } from 'react'
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut, onAuthStateChanged, type User,
} from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { app, db } from '../firebase'
import { CAREERS, type Career } from '../types'

export const auth = getAuth(app)
export const DOMAIN = 'udem.edu'

export function isUdem(user: User | null): user is User {
  return !!user && user.emailVerified && (user.email ?? '').toLowerCase().endsWith(`@${DOMAIN}`)
}

/** Abre la ventana de Google. Solo acepta cuentas institucionales. */
export async function signIn(): Promise<User> {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ hd: DOMAIN, prompt: 'select_account' })
  const { user } = await signInWithPopup(auth, provider)
  if (!isUdem(user)) {
    await fbSignOut(auth)
    throw new Error(`Entra con tu cuenta @${DOMAIN}.`)
  }
  return user
}

export function signOut() {
  return fbSignOut(auth)
}

/** Los administradores se dan de alta en Firestore: colección `admins`, id = correo. */
export async function checkAdmin(user: User): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', (user.email ?? '').toLowerCase()))
    return snap.exists()
  } catch {
    return false
  }
}

/** Las direcciones de programa confirman docentes: colección `directors`, id = correo. */
export async function checkDirector(user: User): Promise<{ director: boolean; careers: Career[] }> {
  try {
    const snap = await getDoc(doc(db, 'directors', (user.email ?? '').toLowerCase()))
    return { director: snap.exists(), careers: (snap.data()?.careers ?? []) as Career[] }
  } catch {
    return { director: false, careers: [] }
  }
}

export interface Session {
  user: User | null
  admin: boolean
  /** Puede confirmar docentes: dirección de programa o administración. */
  director: boolean
  /** Carreras cuyos proyectos puede acomodar en el plano. Administración: todas. */
  careers: Career[]
  loading: boolean
}

export function useSession(): Session {
  const [session, setSession] = useState<Session>({ user: null, admin: false, director: false, careers: [], loading: true })

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!isUdem(u)) {
          setSession({ user: null, admin: false, director: false, careers: [], loading: false })
          return
        }
        const [admin, d] = await Promise.all([checkAdmin(u), checkDirector(u)])
        setSession({
          user: u, admin, director: admin || d.director,
          careers: admin ? CAREERS.map((c) => c.key) : d.careers,
          loading: false,
        })
      }),
    [],
  )

  return session
}
