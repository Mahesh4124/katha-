import { Clock, indexAt, type Doc, type Token } from "./text";

/**
 * On-device narration for Katha.
 *
 * The reading ribbon only ever calls `clock.now()`. `Narrator` keeps that contract, so the
 * ribbon follows real speech without knowing that speech exists. When the voice is off it
 * behaves exactly like the silent `Clock`.
 *
 * Precision is reported honestly:
 *  - "word":   the voice reports word boundaries; the light is re-anchored on every word.
 *  - "phrase": the voice only reports when a phrase starts and ends; the light starts and
 *              finishes with the phrase and is estimated in between.
 *  - "silent": no voice for this script on this device; the light moves at reading pace.
 */

export type Phrase = {
  first: number;
  last: number;
  start: number;
  end: number;
  text: string;
  deva: boolean;
  /** Character offset of each token inside `text`, used to map boundary events. */
  offsets: number[];
};
export type Precision = "word" | "phrase" | "silent";
export type NarrationState = {
  speaking: boolean;
  phrase: number;
  precision: Precision | null;
  notice: string | null;
};

const DEVA = /[\u0900-\u097F]/;
const HARD = /[.!?।॥]["”’)\]]*$/;
const SOFT = /[,;:—–]["”’)\]]*$/;
const MAX_WORDS = 14;

/** Group tokens into speakable phrases: punctuation, paragraph and script changes break them. */
export function buildPhrases(doc: Doc): Phrase[] {
  const out: Phrase[] = [];
  for (const para of doc.paras) {
    let group: Token[] = [];
    const flush = () => {
      if (!group.length) return;
      const offsets: number[] = [];
      let text = "";
      for (const t of group) {
        if (text) text += " ";
        offsets.push(text.length);
        text += t.text;
      }
      const a = group[0];
      const b = group[group.length - 1];
      out.push({
        first: a.i,
        last: b.i,
        start: a.start,
        end: b.start + b.dur,
        text,
        deva: DEVA.test(text),
        offsets,
      });
      group = [];
    };
    for (const piece of para.pieces) {
      const tok = piece.w;
      if (!tok) continue;
      const prev = group[group.length - 1];
      if (prev && DEVA.test(prev.text) !== DEVA.test(tok.text)) flush();
      group.push(tok);
      if (HARD.test(tok.text) || SOFT.test(tok.text) || group.length >= MAX_WORDS) flush();
    }
    flush();
  }
  return out;
}

export function phraseAt(phrases: Phrase[], tokenIndex: number): number {
  if (!phrases.length) return -1;
  let lo = 0;
  let hi = phrases.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (phrases[mid].first <= tokenIndex) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Maps a boundary charIndex to the token it falls in. */
export function tokenForChar(p: Phrase, charIndex: number): number {
  let k = 0;
  for (let i = 0; i < p.offsets.length; i++) if (p.offsets[i] <= charIndex) k = i;
  return p.first + k;
}

type Synth = Pick<SpeechSynthesis, "speak" | "cancel" | "getVoices"> & {
  addEventListener?: SpeechSynthesis["addEventListener"];
};

export function speechAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

const DEVA_LANGS = ["sa", "hi", "mr", "ne"];

/** Prefer on-device voices so narration works offline and costs nothing. */
export function pickVoice(voices: SpeechSynthesisVoice[], deva: boolean) {
  const prefixes = deva ? DEVA_LANGS : ["en"];
  for (const prefix of prefixes) {
    const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    if (!matching.length) continue;
    const local = matching.filter((v) => v.localService);
    const indian = (local.length ? local : matching).find((v) => /-IN$/i.test(v.lang));
    return indian || local[0] || matching[0];
  }
  return null;
}

export class Narrator extends Clock {
  voice = false;
  phrases: Phrase[] = [];
  tokens: Token[] = [];
  total = 0;
  state: NarrationState = { speaking: false, phrase: -1, precision: null, notice: null };
  onState: ((s: NarrationState) => void) | null = null;

  private synth: Synth | null = null;
  private gen = 0;
  private anchorT = 0;
  private anchorWall = 0;
  private capT = 0;
  /** Estimated timeline seconds per wall second, learned from each finished phrase. */
  private speed = 1;
  /** Speed used for the phrase in flight: learned for voices, reading pace for silent lines. */
  private phraseSpeed = 1;
  private learnedRate = 1;
  private sawWords = false;
  private silentTimer = 0;
  private phraseWallStart = 0;

  load(doc: Doc, phrases: Phrase[]) {
    this.tokens = doc.tokens;
    this.total = doc.total;
    this.phrases = phrases;
  }

  setVoice(on: boolean) {
    if (on === this.voice) return;
    const wasPlaying = this.playing;
    if (wasPlaying) this.pause();
    this.voice = on && speechAvailable();
    this.emit({ precision: null, notice: null });
    if (wasPlaying) this.play();
  }

  override now() {
    if (!this.voice) return super.now();
    if (this.playing && this.state.speaking) {
      const wall = (performance.now() - this.anchorWall) / 1000;
      this.t = Math.min(this.capT, this.anchorT + wall * this.phraseSpeed);
    }
    return this.t;
  }

  override play() {
    if (!this.voice) return super.play();
    if (!this.phrases.length) return;
    this.playing = true;
    this.started = true;
    const p = phraseAt(this.phrases, Math.max(0, indexAt(this.tokens, this.t)));
    this.speakPhrase(p);
  }

  override pause() {
    if (!this.voice) return super.pause();
    this.now();
    this.playing = false;
    this.stopSpeech();
    this.emit({ speaking: false });
  }

  override seek(t: number) {
    if (!this.voice) return super.seek(t);
    this.t = Math.max(0, t);
    this.started = true;
    if (this.playing) {
      const p = phraseAt(this.phrases, Math.max(0, indexAt(this.tokens, this.t)));
      this.speakPhrase(p);
    }
  }

  /** Explicit "say that again": back to the start of the current phrase and speak it. */
  again() {
    if (!this.phrases.length) return;
    const p = Math.max(0, phraseAt(this.phrases, Math.max(0, indexAt(this.tokens, this.now()))));
    this.t = this.phrases[p].start;
    this.started = true;
    if (!this.playing) this.playing = true;
    this.speakPhrase(p);
  }

  step(delta: number) {
    if (!this.phrases.length) return;
    const cur = Math.max(0, phraseAt(this.phrases, Math.max(0, indexAt(this.tokens, this.now()))));
    const p = Math.max(0, Math.min(this.phrases.length - 1, cur + delta));
    this.t = this.phrases[p].start;
    this.started = true;
    if (this.playing) this.speakPhrase(p);
  }

  dispose() {
    this.playing = false;
    this.stopSpeech();
    this.onState = null;
  }

  private emit(patch: Partial<NarrationState>) {
    this.state = { ...this.state, ...patch };
    this.onState?.(this.state);
  }

  private stopSpeech() {
    this.gen++;
    window.clearTimeout(this.silentTimer);
    try {
      this.synth?.cancel();
    } catch {
      /* nothing to cancel */
    }
  }

  private finish() {
    this.playing = false;
    this.t = this.total;
    this.emit({ speaking: false });
  }

  private speakPhrase(index: number) {
    this.stopSpeech();
    const p = this.phrases[index];
    if (!p) return this.finish();
    const gen = this.gen;
    if (this.learnedRate !== this.rate) {
      this.speed = this.rate;
      this.learnedRate = this.rate;
    }
    this.t = p.start;
    this.anchorT = p.start;
    this.anchorWall = performance.now();
    this.capT = p.start;
    this.phraseSpeed = this.speed;
    this.emit({ phrase: index });

    this.synth = window.speechSynthesis;
    const voices = this.synth.getVoices();
    const voice = pickVoice(voices, p.deva);
    if (!voice && voices.length) return this.readSilently(index, gen);

    const u = new SpeechSynthesisUtterance(p.text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || (p.deva ? "hi-IN" : "en-IN");
    u.rate = this.rate;
    u.onstart = () => {
      if (gen !== this.gen) return;
      this.phraseWallStart = performance.now();
      this.anchorT = p.start;
      this.anchorWall = this.phraseWallStart;
      // Until a word boundary arrives, only the phrase is known: let the light run to its end.
      this.capT = this.sawWords ? p.start + this.tokens[p.first].dur : p.end - 0.01;
      this.emit({
        speaking: true,
        precision: this.sawWords ? "word" : "phrase",
        notice: null,
      });
    };
    u.onboundary = (e) => {
      if (gen !== this.gen || (e.name && e.name !== "word")) return;
      const ti = tokenForChar(p, e.charIndex);
      const tok = this.tokens[ti];
      if (!tok) return;
      this.sawWords = true;
      this.anchorT = Math.max(this.now(), tok.start);
      this.anchorWall = performance.now();
      this.capT = tok.start + tok.dur;
      if (this.state.precision !== "word") this.emit({ precision: "word" });
    };
    u.onend = () => {
      if (gen !== this.gen) return;
      const wall = (performance.now() - this.phraseWallStart) / 1000;
      if (wall > 0.25) {
        const observed = (p.end - p.start) / wall;
        this.speed = this.speed * 0.6 + observed * 0.4;
      }
      this.t = p.end;
      this.next(index);
    };
    u.onerror = (e) => {
      if (gen !== this.gen) return;
      if (e.error === "interrupted" || e.error === "canceled") return;
      this.playing = false;
      this.emit({
        speaking: false,
        notice:
          e.error === "not-allowed"
            ? "Tap play again to let this device speak."
            : "This device's voice stopped unexpectedly. The silent guide still works.",
      });
    };
    this.synth.speak(u);
  }

  /** No voice installed for this script: keep the guide moving at reading pace, and say so. */
  private readSilently(index: number, gen: number) {
    const p = this.phrases[index];
    this.anchorT = p.start;
    this.anchorWall = performance.now();
    this.capT = p.end - 0.01;
    this.phraseSpeed = this.rate;
    this.emit({
      speaking: true,
      precision: "silent",
      notice: p.deva
        ? "No Sanskrit or Hindi voice is installed on this device, so these lines are guided silently."
        : "No English voice is installed on this device, so these lines are guided silently.",
    });
    this.silentTimer = window.setTimeout(
      () => {
        if (gen !== this.gen) return;
        this.t = p.end;
        this.next(index);
      },
      ((p.end - p.start) / this.rate) * 1000,
    );
  }

  private next(index: number) {
    if (!this.playing) return;
    if (index + 1 < this.phrases.length) this.speakPhrase(index + 1);
    else this.finish();
  }
}
