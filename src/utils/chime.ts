let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 1.2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * Synthesizes an old wooden door slowly creaking open (~0.82s):
 * latch release click -> stick-slip wooden hinge creak -> soft wooden settle.
 */
export function playDoorCreak(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const noise = getNoiseBuffer(ctx);

  // Master gentle compressor/gain to keep output warm and balanced
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.9, now);
  master.connect(ctx.destination);

  // 1. Subtle brass latch release click (0.00s - 0.05s)
  const latchNoise = ctx.createBufferSource();
  latchNoise.buffer = noise;
  const latchFilter = ctx.createBiquadFilter();
  latchFilter.type = 'bandpass';
  latchFilter.frequency.setValueAtTime(1950, now);
  latchFilter.Q.setValueAtTime(3.2, now);
  const latchGain = ctx.createGain();
  latchGain.gain.setValueAtTime(0.0001, now);
  latchGain.gain.exponentialRampToValueAtTime(0.12, now + 0.006);
  latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  latchNoise.connect(latchFilter);
  latchFilter.connect(latchGain);
  latchGain.connect(master);
  latchNoise.start(now);
  latchNoise.stop(now + 0.05);

  // 2. Slow wooden creak using stick-slip FM-modulated sawtooth through wood-body formants
  const creakStart = now + 0.045;
  const creakDur = 0.72;

  const creakOsc = ctx.createOscillator();
  creakOsc.type = 'sawtooth';
  // Organic slow pitch contour of an old wooden hinge opening
  creakOsc.frequency.setValueAtTime(148, creakStart);
  creakOsc.frequency.linearRampToValueAtTime(215, creakStart + 0.18);
  creakOsc.frequency.linearRampToValueAtTime(178, creakStart + 0.34);
  creakOsc.frequency.linearRampToValueAtTime(268, creakStart + 0.56);
  creakOsc.frequency.linearRampToValueAtTime(196, creakStart + creakDur);

  // Stick-slip chatter LFO (irregular wooden friction pulses)
  const slipLfo = ctx.createOscillator();
  slipLfo.type = 'sine';
  slipLfo.frequency.setValueAtTime(16, creakStart);
  slipLfo.frequency.linearRampToValueAtTime(24, creakStart + 0.35);
  slipLfo.frequency.linearRampToValueAtTime(13, creakStart + creakDur);

  const slipDepth = ctx.createGain();
  slipDepth.gain.setValueAtTime(18, creakStart);
  slipDepth.gain.linearRampToValueAtTime(26, creakStart + 0.4);
  slipDepth.gain.linearRampToValueAtTime(12, creakStart + creakDur);

  slipLfo.connect(slipDepth);
  slipDepth.connect(creakOsc.frequency);

  // Two parallel woody formant resonances (hollow door body + dry wood grain)
  const woodBody = ctx.createBiquadFilter();
  woodBody.type = 'bandpass';
  woodBody.frequency.setValueAtTime(410, creakStart);
  woodBody.frequency.linearRampToValueAtTime(520, creakStart + 0.45);
  woodBody.frequency.linearRampToValueAtTime(380, creakStart + creakDur);
  woodBody.Q.setValueAtTime(4.8, creakStart);

  const woodGrain = ctx.createBiquadFilter();
  woodGrain.type = 'bandpass';
  woodGrain.frequency.setValueAtTime(1080, creakStart);
  woodGrain.frequency.linearRampToValueAtTime(1380, creakStart + 0.52);
  woodGrain.frequency.linearRampToValueAtTime(920, creakStart + creakDur);
  woodGrain.Q.setValueAtTime(5.5, creakStart);

  const warmLowpass = ctx.createBiquadFilter();
  warmLowpass.type = 'lowpass';
  warmLowpass.frequency.setValueAtTime(2100, creakStart);

  const creakGain = ctx.createGain();
  creakGain.gain.setValueAtTime(0.0001, creakStart);
  creakGain.gain.exponentialRampToValueAtTime(0.15, creakStart + 0.08);
  creakGain.gain.linearRampToValueAtTime(0.085, creakStart + 0.28);
  creakGain.gain.linearRampToValueAtTime(0.17, creakStart + 0.48);
  creakGain.gain.exponentialRampToValueAtTime(0.0001, creakStart + creakDur);

  // Subtle amplitude modulation for gritty stick-slip texture
  const amLfo = ctx.createOscillator();
  amLfo.type = 'triangle';
  amLfo.frequency.setValueAtTime(19, creakStart);
  amLfo.frequency.linearRampToValueAtTime(11, creakStart + creakDur);
  const amGain = ctx.createGain();
  amGain.gain.setValueAtTime(0.045, creakStart);
  amLfo.connect(amGain);
  amGain.connect(creakGain.gain);

  creakOsc.connect(woodBody);
  creakOsc.connect(woodGrain);
  woodBody.connect(warmLowpass);
  woodGrain.connect(warmLowpass);
  warmLowpass.connect(creakGain);
  creakGain.connect(master);

  creakOsc.start(creakStart);
  slipLfo.start(creakStart);
  amLfo.start(creakStart);
  creakOsc.stop(creakStart + creakDur + 0.04);
  slipLfo.stop(creakStart + creakDur + 0.04);
  amLfo.stop(creakStart + creakDur + 0.04);

  // 3. Subtle woody friction air layer
  const frictionSrc = ctx.createBufferSource();
  frictionSrc.buffer = noise;
  const frictionFilter = ctx.createBiquadFilter();
  frictionFilter.type = 'bandpass';
  frictionFilter.frequency.setValueAtTime(720, creakStart);
  frictionFilter.Q.setValueAtTime(3.0, creakStart);
  const frictionGain = ctx.createGain();
  frictionGain.gain.setValueAtTime(0.0001, creakStart);
  frictionGain.gain.exponentialRampToValueAtTime(0.032, creakStart + 0.14);
  frictionGain.gain.exponentialRampToValueAtTime(0.0001, creakStart + creakDur);
  frictionSrc.connect(frictionFilter);
  frictionFilter.connect(frictionGain);
  frictionGain.connect(master);
  frictionSrc.start(creakStart);
  frictionSrc.stop(creakStart + creakDur + 0.02);

  // 4. Gentle low wooden settle thud as the door finishes opening
  const settleTime = creakStart + creakDur - 0.05;
  const settleOsc = ctx.createOscillator();
  settleOsc.type = 'sine';
  settleOsc.frequency.setValueAtTime(102, settleTime);
  settleOsc.frequency.exponentialRampToValueAtTime(54, settleTime + 0.11);
  const settleGain = ctx.createGain();
  settleGain.gain.setValueAtTime(0.0001, settleTime);
  settleGain.gain.exponentialRampToValueAtTime(0.09, settleTime + 0.012);
  settleGain.gain.exponentialRampToValueAtTime(0.0001, settleTime + 0.13);
  settleOsc.connect(settleGain);
  settleGain.connect(master);
  settleOsc.start(settleTime);
  settleOsc.stop(settleTime + 0.14);
}

/**
 * Synthesizes a classic locked wooden door rattling when someone tries the handle (~0.38s):
 * quick double-jiggle of hollow wooden jamb thuds + metallic latch clinks.
 */
export function playLockedRattle(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const noise = getNoiseBuffer(ctx);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.95, now);
  master.connect(ctx.destination);

  // Four quick rattle hits (two double-jiggles: klack-klack, klack-klack)
  const hits = [
    { offset: 0.0, amp: 0.9, pitch: 142, metalFreq: 2450 },
    { offset: 0.085, amp: 1.0, pitch: 128, metalFreq: 2850 },
    { offset: 0.195, amp: 0.82, pitch: 136, metalFreq: 2350 },
    { offset: 0.285, amp: 0.65, pitch: 118, metalFreq: 2680 },
  ];

  for (const hit of hits) {
    const t = now + hit.offset;

    // Hollow wooden door knocking against frame
    const woodOsc = ctx.createOscillator();
    woodOsc.type = 'triangle';
    woodOsc.frequency.setValueAtTime(hit.pitch, t);
    woodOsc.frequency.exponentialRampToValueAtTime(56, t + 0.055);
    const woodGain = ctx.createGain();
    woodGain.gain.setValueAtTime(0.0001, t);
    woodGain.gain.exponentialRampToValueAtTime(0.16 * hit.amp, t + 0.005);
    woodGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);
    woodOsc.connect(woodGain);
    woodGain.connect(master);
    woodOsc.start(t);
    woodOsc.stop(t + 0.075);

    // Dull wood impact body noise
    const thudNoise = ctx.createBufferSource();
    thudNoise.buffer = noise;
    const thudFilter = ctx.createBiquadFilter();
    thudFilter.type = 'lowpass';
    thudFilter.frequency.setValueAtTime(420, t);
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.0001, t);
    thudGain.gain.exponentialRampToValueAtTime(0.14 * hit.amp, t + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    thudNoise.connect(thudFilter);
    thudFilter.connect(thudGain);
    thudGain.connect(master);
    thudNoise.start(t);
    thudNoise.stop(t + 0.06);

    // Metallic lock/latch clink
    const latchNoise = ctx.createBufferSource();
    latchNoise.buffer = noise;
    const latchFilter = ctx.createBiquadFilter();
    latchFilter.type = 'bandpass';
    latchFilter.frequency.setValueAtTime(hit.metalFreq, t);
    latchFilter.Q.setValueAtTime(4.5, t);
    const latchGain = ctx.createGain();
    latchGain.gain.setValueAtTime(0.0001, t);
    latchGain.gain.exponentialRampToValueAtTime(0.13 * hit.amp, t + 0.003);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
    latchNoise.connect(latchFilter);
    latchFilter.connect(latchGain);
    latchGain.connect(master);
    latchNoise.start(t);
    latchNoise.stop(t + 0.04);
  }
}
