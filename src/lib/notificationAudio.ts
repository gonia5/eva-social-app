// Gentle Audio Ping & Vibration Helper for Realtime In-App Notifications
export function playNotificationSound(): void {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    // Gentle melodic chime: E5 (659.25Hz) climbing to G#5 (830.61Hz)
    osc.frequency.setValueAtTime(659.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(830.61, ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.45);

    // Subtle haptic feedback if mobile device supports it
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 50, 40]);
    }
  } catch (err) {
    // Audio context may be restricted before user gesture; gracefully fallback
    console.debug('Notification audio ignored:', err);
  }
}
