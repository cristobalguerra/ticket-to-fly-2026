// Sonidos de la ceremonia, sintetizados con Web Audio: no hay archivos que
// cargar ni que puedan fallar en la red del auditorio. El contexto de audio
// solo puede arrancar tras un gesto del usuario, así que se crea en el primer
// clic o tecla.

let ctx: AudioContext | null = null
let master: GainNode | null = null
let muted = false

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (muted) return null
  try {
    if (!ctx) {
      ctx = new AudioContext()
      // Un compresor al final evita que la suma de capas sature las bocinas.
      const comp = ctx.createDynamicsCompressor()
      master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(comp).connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return { ctx, out: master! }
  } catch {
    return null
  }
}

/** Llamar dentro de un clic o tecla para que el navegador permita el audio. */
export function unlockSound() {
  audio()
}

export function setMuted(value: boolean) {
  muted = value
  if (ctx && master) master.gain.setTargetAtTime(value ? 0 : 0.9, ctx.currentTime, 0.02)
}

function noise(ctx: AudioContext, seconds: number): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buffer
  return src
}

/** Clic seco de cada proyecto que pasa por el frente del tambor. */
export function playTick() {
  const a = audio()
  if (!a) return
  const { ctx, out } = a
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(1500, t)
  osc.frequency.exponentialRampToValueAtTime(520, t + 0.05)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.28, t + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
  osc.connect(gain).connect(out)
  osc.start(t)
  osc.stop(t + 0.09)
}

/** Tensión que sube mientras el tambor frena. Devuelve cómo cortarla. */
export function playRiser(seconds: number): () => void {
  const a = audio()
  if (!a) return () => {}
  const { ctx, out } = a
  const t = ctx.currentTime
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.16, t + seconds * 0.85)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
  gain.connect(out)

  // Aire: ruido filtrado que se abre hacia los agudos.
  const air = noise(ctx, seconds)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.4
  band.frequency.setValueAtTime(220, t)
  band.frequency.exponentialRampToValueAtTime(4200, t + seconds)
  air.connect(band).connect(gain)
  air.start(t)

  // Tono: dos sierras desafinadas que suben una octava.
  const tones = [55, 55.6].map((f) => {
    const osc = ctx.createOscillator()
    const low = ctx.createBiquadFilter()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(f, t)
    osc.frequency.exponentialRampToValueAtTime(f * 2, t + seconds)
    low.type = 'lowpass'
    low.frequency.setValueAtTime(300, t)
    low.frequency.exponentialRampToValueAtTime(1800, t + seconds)
    osc.connect(low).connect(gain)
    osc.start(t)
    osc.stop(t + seconds + 0.1)
    return osc
  })

  return () => {
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0.0001, now, 0.03)
    window.setTimeout(() => {
      try { air.stop(); tones.forEach((o) => o.stop()) } catch { /* ya se detuvieron */ }
    }, 200)
  }
}

/** Golpe de revelación: bombo grave, acorde abierto y un platillo de aire. */
export function playReveal(grand: boolean) {
  const a = audio()
  if (!a) return
  const { ctx, out } = a
  const t = ctx.currentTime
  const length = grand ? 5 : 3.2

  // Bombo
  const kick = ctx.createOscillator()
  const kickGain = ctx.createGain()
  kick.type = 'sine'
  kick.frequency.setValueAtTime(150, t)
  kick.frequency.exponentialRampToValueAtTime(38, t + 0.35)
  kickGain.gain.setValueAtTime(0.9, t)
  kickGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.3)
  kick.connect(kickGain).connect(out)
  kick.start(t)
  kick.stop(t + 1.4)

  // Acorde: quintas y octavas (sin tercera, suena amplio y no dulce).
  const root = grand ? 73.42 : 82.41 // Re / Mi
  const ratios = grand ? [1, 1.5, 2, 3, 4, 6] : [1, 1.5, 2, 3, 4]
  const chord = ctx.createGain()
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.setValueAtTime(5200, t)
  low.frequency.exponentialRampToValueAtTime(500, t + length)
  chord.gain.setValueAtTime(0.0001, t)
  chord.gain.exponentialRampToValueAtTime(0.2, t + 0.02)
  chord.gain.exponentialRampToValueAtTime(0.0001, t + length)
  low.connect(chord).connect(out)
  ratios.forEach((r, i) => {
    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.value = root * r
      osc.detune.value = detune
      g.gain.value = 1 / (1 + i * 0.6)
      osc.connect(g).connect(low)
      osc.start(t)
      osc.stop(t + length + 0.1)
    }
  })

  // Platillo
  const crash = noise(ctx, 2.4)
  const high = ctx.createBiquadFilter()
  const crashGain = ctx.createGain()
  high.type = 'highpass'
  high.frequency.value = 5200
  crashGain.gain.setValueAtTime(grand ? 0.3 : 0.2, t)
  crashGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.2)
  crash.connect(high).connect(crashGain).connect(out)
  crash.start(t)
}

/** Paso corto al entrar a cada premio. */
export function playEnter() {
  const a = audio()
  if (!a) return
  const { ctx, out } = a
  const t = ctx.currentTime
  const src = noise(ctx, 0.6)
  const band = ctx.createBiquadFilter()
  const gain = ctx.createGain()
  band.type = 'bandpass'
  band.Q.value = 0.8
  band.frequency.setValueAtTime(300, t)
  band.frequency.exponentialRampToValueAtTime(2400, t + 0.45)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.14, t + 0.2)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
  src.connect(band).connect(gain).connect(out)
  src.start(t)
}
