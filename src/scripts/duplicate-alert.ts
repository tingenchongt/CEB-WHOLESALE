import { duplicateTone, wavBytes } from "../lib/duplicate-sound";

const ELEMENT_RATE = 22050;

/**
 * Plays the duplicate alert through Web Audio, and through a plain audio element
 * whenever Web Audio is suspended or stalled, as Safari can leave it.
 */
export function createDuplicateAlert() {
  let context: AudioContext | null = null;
  let buffer: AudioBuffer | null = null;
  let element: HTMLAudioElement | null = null;
  let elementState: "new" | "priming" | "ready" = "new";
  let primedAt = 0;
  let turn = 0;
  let waiting = 0;
  let watchdog = 0;

  const audioElement = () => {
    if (!element) {
      const url = URL.createObjectURL(new Blob([wavBytes(duplicateTone(ELEMENT_RATE), ELEMENT_RATE)], { type: "audio/wav" }));
      element = new Audio(url);
      element.preload = "auto";
    }
    return element;
  };

  const playWebAudio = () => {
    const audio = context;
    if (!audio) return null;
    try {
      if (!buffer) {
        const samples = duplicateTone(audio.sampleRate);
        buffer = audio.createBuffer(1, samples.length, audio.sampleRate);
        buffer.getChannelData(0).set(samples);
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.onended = () => source.disconnect();
      source.start(0);
      return source;
    } catch {
      return null;
    }
  };

  const flushWaiting = () => {
    if (!waiting || context?.state !== "running") return;
    const recent = Date.now() - waiting < 3000;
    waiting = 0;
    if (recent) playWebAudio();
  };

  const playElement = (mine: number) => {
    const fallback = () => {
      if (mine !== turn) return;
      waiting = Date.now();
      flushWaiting();
    };
    try {
      const audio = audioElement();
      elementState = "ready";
      audio.muted = false;
      audio.volume = 1;
      audio.currentTime = 0;
      void audio.play().catch(fallback);
    } catch {
      fallback();
    }
  };

  const unlock = () => {
    try {
      const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Context && (!context || context.state === "closed")) {
        context = new Context();
        buffer = null;
        context.addEventListener("statechange", flushWaiting);
      }
      if (context && context.state !== "running") {
        void context.resume().then(flushWaiting, () => undefined);
        // Safari needs a sound started inside the user gesture before later beeps can play.
        const silent = context.createBufferSource();
        silent.buffer = context.createBuffer(1, 1, context.sampleRate || 22050);
        silent.connect(context.destination);
        silent.onended = () => silent.disconnect();
        silent.start(0);
      }
    } catch {
      // The audio element below still works without Web Audio.
    }
    if (elementState !== "new" || Date.now() - primedAt < 2000) return;
    primedAt = Date.now();
    try {
      const audio = audioElement();
      elementState = "priming";
      audio.muted = true;
      void audio.play().then(() => {
        if (elementState !== "priming") return;
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        elementState = "ready";
      }, () => {
        if (elementState !== "priming") return;
        audio.muted = false;
        elementState = "new";
      });
    } catch {
      elementState = "new";
    }
  };

  const play = () => {
    waiting = 0;
    window.clearTimeout(watchdog);
    turn += 1;
    const mine = turn;
    const audio = context;
    if (audio?.state === "running") {
      const source = playWebAudio();
      if (source) {
        const started = audio.currentTime;
        watchdog = window.setTimeout(() => {
          if (mine !== turn || audio.currentTime > started) return;
          try {
            source.stop();
          } catch {
            // Already stopped.
          }
          playElement(mine);
        }, 400);
        return;
      }
    }
    if (audio && audio.state !== "running" && audio.state !== "closed") void audio.resume().then(flushWaiting, () => undefined);
    playElement(mine);
  };

  const close = () => {
    turn += 1;
    waiting = 0;
    window.clearTimeout(watchdog);
    element?.pause();
    if (element) URL.revokeObjectURL(element.src);
    void context?.close().catch(() => undefined);
  };

  return { unlock, play, close };
}
