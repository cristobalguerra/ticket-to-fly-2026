// Música de la ceremonia. Un solo tema suena durante todo el acto y lo que
// cambia es cómo se oye: apagado y lejano mientras gira la rueda, abriéndose
// cuando frena, y completo al revelar al ganador. El premio de la Escuela
// entra con el tramo final de la canción.
//
// El audio solo puede arrancar tras un gesto del usuario, así que el contexto
// se crea en el primer clic o tecla.

const FILES = {
  tema: `${import.meta.env.BASE_URL}audio/tema.mp3`,
  final: `${import.meta.env.BASE_URL}audio/final.mp3`,
}

const LEVEL = { bed: 0.32, build: 0.8, reveal: 1 }
const MUFFLED_HZ = 650
const OPEN_HZ = 19000

type Rig = {
  ctx: AudioContext
  master: GainNode
  filter: BiquadFilterNode
  themeGain: GainNode
  send: GainNode
  finalGain: GainNode
}

let rig: Rig | null = null
let muted = false
const buffers: { tema?: AudioBuffer; final?: AudioBuffer } = {}
let themeSrc: AudioBufferSourceNode | null = null
let finalSrc: AudioBufferSourceNode | null = null
// Lo último que se pidió; se aplica al terminar de cargar si aún no había audio.
let wanted: (() => void) | null = null

function impulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3)
    }
  }
  return buffer
}

function setup(): Rig | null {
  if (rig) {
    if (rig.ctx.state === 'suspended') void rig.ctx.resume()
    return rig
  }
  try {
    const ctx = new AudioContext()
    const master = ctx.createGain()
    master.gain.value = muted ? 0 : 1
    master.connect(ctx.destination)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.9
    filter.frequency.value = MUFFLED_HZ

    const themeGain = ctx.createGain()
    themeGain.gain.value = 0
    filter.connect(themeGain).connect(master)

    // Sala: da profundidad al tema mientras está lejos.
    const room = ctx.createConvolver()
    room.buffer = impulse(ctx, 2.8)
    const send = ctx.createGain()
    send.gain.value = 0
    themeGain.connect(send).connect(room).connect(master)

    const finalGain = ctx.createGain()
    finalGain.gain.value = 0
    finalGain.connect(master)

    rig = { ctx, master, filter, themeGain, send, finalGain }
    for (const key of ['tema', 'final'] as const) {
      fetch(FILES[key])
        .then((r) => r.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => { buffers[key] = buffer; wanted?.() })
        .catch(() => { /* sin música: la ceremonia sigue en silencio */ })
    }
    return rig
  } catch {
    return null
  }
}

function glide(param: AudioParam, value: number, seconds: number, ctx: AudioContext, curve: 'linear' | 'exp' = 'linear') {
  const t = ctx.currentTime
  param.cancelScheduledValues(t)
  param.setValueAtTime(Math.max(param.value, curve === 'exp' ? 0.0001 : 0), t)
  if (curve === 'exp') param.exponentialRampToValueAtTime(Math.max(value, 0.0001), t + seconds)
  else param.linearRampToValueAtTime(value, t + seconds)
}

function ensureTheme(r: Rig) {
  if (themeSrc || !buffers.tema) return
  themeSrc = r.ctx.createBufferSource()
  themeSrc.buffer = buffers.tema
  themeSrc.loop = true
  themeSrc.connect(r.filter)
  themeSrc.start()
}

function dropFinal(r: Rig, seconds: number) {
  if (!finalSrc) return
  const src = finalSrc
  finalSrc = null
  glide(r.finalGain.gain, 0, seconds, r.ctx)
  window.setTimeout(() => { try { src.stop() } catch { /* ya terminó */ } }, seconds * 1000 + 100)
}

/** Llamar dentro de un clic o tecla para que el navegador permita el audio. */
export function unlockSound() {
  setup()
}

export function setMuted(value: boolean) {
  muted = value
  if (rig) glide(rig.master.gain, value ? 0 : 1, 0.25, rig.ctx)
}

/** Rueda girando: el tema de fondo, apagado y con sala. */
export function musicBed() {
  const r = setup()
  if (!r) return
  wanted = musicBed
  ensureTheme(r)
  dropFinal(r, 1.5)
  glide(r.filter.frequency, MUFFLED_HZ, 1.6, r.ctx, 'exp')
  glide(r.themeGain.gain, LEVEL.bed, 1.8, r.ctx)
  glide(r.send.gain, 0.55, 1.8, r.ctx)
}

/** La rueda frena: el tema se abre y sube durante `seconds`. */
export function musicBuild(seconds: number) {
  const r = setup()
  if (!r) return
  wanted = () => musicBuild(seconds)
  ensureTheme(r)
  glide(r.filter.frequency, 9000, seconds, r.ctx, 'exp')
  glide(r.themeGain.gain, LEVEL.build, seconds, r.ctx)
  glide(r.send.gain, 0.2, seconds, r.ctx)
}

/** Ganador en pantalla: el tema completo; en el premio de la Escuela, el final de la canción. */
export function musicReveal(grand: boolean) {
  const r = setup()
  if (!r) return
  wanted = () => musicReveal(grand)
  ensureTheme(r)
  glide(r.filter.frequency, OPEN_HZ, 0.12, r.ctx, 'exp')
  glide(r.send.gain, 0.08, 0.4, r.ctx)
  if (grand && buffers.final) {
    if (!finalSrc) {
      finalSrc = r.ctx.createBufferSource()
      finalSrc.buffer = buffers.final
      finalSrc.connect(r.finalGain)
      finalSrc.start()
    }
    glide(r.finalGain.gain, LEVEL.reveal, 0.15, r.ctx)
    glide(r.themeGain.gain, 0, 0.6, r.ctx)
  } else {
    glide(r.themeGain.gain, LEVEL.reveal, 0.12, r.ctx)
  }
}

/** Al salir de la ceremonia. */
export function musicStop() {
  wanted = null
  if (!rig) return
  const r = rig
  dropFinal(r, 1)
  glide(r.themeGain.gain, 0, 1, r.ctx)
  glide(r.send.gain, 0, 1, r.ctx)
  const src = themeSrc
  themeSrc = null
  window.setTimeout(() => { try { src?.stop() } catch { /* ya terminó */ } }, 1100)
}
