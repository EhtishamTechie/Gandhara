import { getImageUrl } from '../../utils/imageHelper';

/** Every page and cover is drawn at this ratio (portrait 3:4). */
export const PAGE_RATIO = 3 / 4;

/**
 * Resolves a book or place image. Local /uploads files ask for the original
 * size, because the uploads middleware otherwise shrinks them to 600px.
 */
export const bookImage = (url) => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  const resolved = getImageUrl(url);
  return resolved.includes('/uploads/') ? `${resolved}?size=original` : resolved;
};

const MUTE_KEY = 'gandhara.book.muted';

export const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

export const saveMuted = (muted) => {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch { /* storage unavailable: the choice lasts for this visit */ }
};

/**
 * A short paper "flip" made with the Web Audio API: a burst of filtered
 * noise. It is generated in the browser, so there is no audio file to load
 * and no licence to manage. Create it from a user gesture.
 */
export const createFlipSound = () => {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  const ctx = new AudioContextClass();
  const seconds = 0.42;
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const t = i / length;
    const envelope = t < 0.07 ? t / 0.07 : (1 - (t - 0.07) / 0.93) ** 2.4;
    const flutter = 0.65 + 0.35 * Math.sin(t * 46);   // paper rustle
    data[i] = (Math.random() * 2 - 1) * envelope * flutter;
  }

  return {
    play() {
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 0.9 + Math.random() * 0.2;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
      filter.frequency.setValueAtTime(2800, now);
      filter.frequency.exponentialRampToValueAtTime(650, now + seconds);

      const gain = ctx.createGain();
      gain.gain.value = 0.32;

      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(now);
    }
  };
};
