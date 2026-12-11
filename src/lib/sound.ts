// Música de la ceremonia. Un solo tema suena durante todo el acto y lo que
// cambia es cómo se oye: apagado y lejano mientras gira la rueda, abriéndose
// cuando frena, y completo al revelar al ganador. Cada premio arranca en un
// extracto distinto de la canción para que no se repita; el premio de la
// Escuela entra con el tramo más fuerte y se va apagando solo.
//
// El audio solo puede arrancar tras un gesto del usuario, así que el contexto
// se crea en el primer clic o tecla.

const FILE = `${import.meta.env.BASE_URL}audio/tema.mp3`

// Segundo de la canción donde arranca cada premio, en orden.
const EXCERPTS = [0, 64, 22, 104, 42, 86, 120, 134]
// Tramo más fuerte, reservado para el premio de la Escuela.
const GRAND_AT = 148
const GRAND_HOLD = 8
const GRAND_FADE = 6
// El fondo se repite sin llegar al tramo del gran premio.
const LOOP_END = 146
const SWAP = 1.6

const LEVEL = { bed: 0.32, build: 0.8, reveal: 1, outro: 0.5 }
// Despedida: la canción entra desde el principio con un cruce lento.
const OUTRO_SWAP = 2.5
const MUFFLED_HZ = 650
const OPEN_HZ = 19000

type Rig = {
  ctx: AudioContext
  master: GainNode
  filter: BiquadFilterNode
  themeGain: GainNode
  send: GainNode
}

let rig: Rig | null = null
let muted = false
let buffer: AudioBuffer | null = null
let voice: { src: AudioBufferSourceNode; gain: GainNode; at: number; whole: boolean } | null = null
// Segundo de la canción que debería estar sonando; si el archivo aún no
// cargó, arranca ahí en cuanto esté listo.
let wantedAt: number | null = null
// La despedida pide la canción entera, sin el corte del fondo.
let wantedWhole = false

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

    rig = { ctx, master, filter, themeGain, send }
    fetch(FILE)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((decoded) => { buffer = decoded; if (rig && wantedAt !== null) playFrom(rig, wantedAt, SWAP, wantedWhole) })
      .catch(() => { /* sin música: la ceremonia sigue en silencio */ })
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

/** Deja sonando la canción desde el segundo `at`, cruzando con lo que hubiera.
 *  Con `whole` corre entera, de principio a fin, y vuelve a empezar. */
function playFrom(r: Rig, at: number, fade: number, whole = false) {
  wantedAt = at
  wantedWhole = whole
  if (!buffer || (voice?.at === at && voice.whole === whole)) return
  dropVoice(r, fade)
  const src = r.ctx.createBufferSource()
  const gain = r.ctx.createGain()
  src.buffer = buffer
  if (whole) src.loop = true
  else if (at < LOOP_END) { src.loop = true; src.loopEnd = LOOP_END }
  gain.gain.value = 0
  src.connect(gain).connect(r.filter)
  src.start(0, at)
  glide(gain.gain, 1, fade, r.ctx)
  voice = { src, gain, at, whole }
}

function dropVoice(r: Rig, fade: number) {
  if (!voice) return
  const old = voice
  voice = null
  glide(old.gain.gain, 0, fade, r.ctx)
  window.setTimeout(() => { try { old.src.stop() } catch { /* ya terminó */ } }, fade * 1000 + 100)
}

/** Llamar dentro de un clic o tecla para que el navegador permita el audio. */
export function unlockSound() {
  setup()
}

export function setMuted(value: boolean) {
  muted = value
  if (rig) glide(rig.master.gain, value ? 0 : 1, 0.25, rig.ctx)
}

/** Rueda girando: el extracto del premio `index`, de fondo, apagado y con sala. */
export function musicBed(index: number) {
  const r = setup()
  if (!r) return
  playFrom(r, EXCERPTS[((index % EXCERPTS.length) + EXCERPTS.length) % EXCERPTS.length], SWAP)
  glide(r.filter.frequency, MUFFLED_HZ, 1.6, r.ctx, 'exp')
  glide(r.themeGain.gain, LEVEL.bed, 1.8, r.ctx)
  glide(r.send.gain, 0.55, 1.8, r.ctx)
}

/** La rueda frena: el tema se abre y sube durante `seconds`. */
export function musicBuild(seconds: number) {
  const r = setup()
  if (!r) return
  glide(r.filter.frequency, 9000, seconds, r.ctx, 'exp')
  glide(r.themeGain.gain, LEVEL.build, seconds, r.ctx)
  glide(r.send.gain, 0.2, seconds, r.ctx)
}

/** Ganador en pantalla: el tema completo. En el premio de la Escuela entra el
 *  tramo más fuerte y después solo va bajando el volumen hasta el silencio. */
export function musicReveal(grand: boolean) {
  const r = setup()
  if (!r) return
  glide(r.filter.frequency, OPEN_HZ, 0.12, r.ctx, 'exp')
  glide(r.send.gain, 0.08, 0.4, r.ctx)
  glide(r.themeGain.gain, LEVEL.reveal, 0.12, r.ctx)
  if (grand) {
    playFrom(r, GRAND_AT, 0.2)
    const t = r.ctx.currentTime
    r.themeGain.gain.setValueAtTime(LEVEL.reveal, t + GRAND_HOLD)
    r.themeGain.gain.linearRampToValueAtTime(0, t + GRAND_HOLD + GRAND_FADE)
  }
}

/** Despedida: la canción completa desde el principio, limpia y a volumen
 *  medio, y se queda sonando mientras la pantalla de cierre siga abierta. */
export function musicOutro() {
  const r = setup()
  if (!r) return
  playFrom(r, 0, OUTRO_SWAP, true)
  glide(r.filter.frequency, OPEN_HZ, OUTRO_SWAP, r.ctx, 'exp')
  glide(r.send.gain, 0.08, OUTRO_SWAP, r.ctx)
  glide(r.themeGain.gain, LEVEL.outro, OUTRO_SWAP, r.ctx)
}

/** Al salir de la ceremonia. */
export function musicStop() {
  wantedAt = null
  if (!rig) return
  dropVoice(rig, 1)
  glide(rig.send.gain, 0, 1, rig.ctx)
}
