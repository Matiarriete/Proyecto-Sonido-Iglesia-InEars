/**
 * Alertas sonoras ligeras generadas con Web Audio API (sin archivos externos,
 * compatible con uso offline en la LAN de la iglesia).
 */

type AlertKind = 'new' | 'escalated';

let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedContext) {
    sharedContext = new AudioCtx();
  }
  if (sharedContext.state === 'suspended') {
    sharedContext.resume().catch(() => {});
  }
  return sharedContext;
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  gainPeak: number
): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(
    gainPeak,
    ctx.currentTime + startOffset + 0.02
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + startOffset + duration
  );

  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(ctx.currentTime + startOffset);
  oscillator.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playAlertSound(kind: AlertKind): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (kind === 'escalated') {
      playTone(ctx, 660, 0, 0.16, 0.18);
      playTone(ctx, 880, 0.2, 0.22, 0.2);
    } else {
      playTone(ctx, 523.25, 0, 0.18, 0.14);
    }
  } catch {
    // Algunos navegadores bloquean audio antes de la primera interacción.
  }
}
