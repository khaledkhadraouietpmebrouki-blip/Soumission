const SOUND_PREF_KEY = 'carnet_consultations_sound_v1';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export function isAlertAudioUnlocked(): boolean {
  if (!sharedAudioCtx) return audioUnlocked;
  return audioUnlocked || sharedAudioCtx.state === 'running';
}

export async function unlockAlertAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    audioUnlocked = ctx.state === 'running';
    return audioUnlocked;
  } catch {
    return false;
  }
}

export async function playAlertSound(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }
    audioUnlocked = true;

    const now = ctx.currentTime;
    // Two crisp 3-note chimes (A5 -> D6 -> E6) clearly audible on phone speakers
    const notes = [
      {freq: 880, start: 0, dur: 0.2},
      {freq: 1174.66, start: 0.18, dur: 0.22},
      {freq: 1318.51, start: 0.36, dur: 0.34},
      {freq: 880, start: 0.85, dur: 0.2},
      {freq: 1174.66, start: 1.03, dur: 0.22},
      {freq: 1318.51, start: 1.21, dur: 0.4},
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.28, now + note.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([180, 100, 180]);
      } catch {
        // Ignore vibration unsupported/blocked
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function loadSoundPref(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function saveSoundPref(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}
