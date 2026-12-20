import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildPhrases,
  Narrator,
  phraseAt,
  pickVoice,
  tokenForChar,
} from "@/components/reader/narration";
import { buildDoc, placeAt } from "@/components/reader/text";
import { lastRead, sanitizePrefs, type Book } from "@/lib/storage";

const MIXED = `Evening came, slowly at first. Then all at once.

कर्मण्येवाधिकारस्ते मा फलेषु कदाचन। मा कर्मफलहेतुर्भूः॥

Your right is to the work alone.`;

describe("phrases", () => {
  const doc = buildDoc(MIXED);
  const phrases = buildPhrases(doc);

  it("breaks at punctuation, danda and paragraph, covering every token once", () => {
    expect(phrases.map((p) => p.text)).toEqual([
      "Evening came,",
      "slowly at first.",
      "Then all at once.",
      "कर्मण्येवाधिकारस्ते मा फलेषु कदाचन।",
      "मा कर्मफलहेतुर्भूः॥",
      "Your right is to the work alone.",
    ]);
    const covered = phrases.flatMap((p) =>
      Array.from({ length: p.last - p.first + 1 }, (_, i) => p.first + i),
    );
    expect(covered).toEqual(doc.tokens.map((t) => t.i));
  });

  it("marks Devanagari phrases so they get a Sanskrit or Hindi voice", () => {
    expect(phrases.map((p) => p.deva)).toEqual([false, false, false, true, true, false]);
  });

  it("splits a phrase where the script changes mid-line", () => {
    const p = buildPhrases(buildDoc("The verse धर्मक्षेत्रे कुरुक्षेत्रे begins here"));
    expect(p.map((x) => x.text)).toEqual(["The verse", "धर्मक्षेत्रे कुरुक्षेत्रे", "begins here"]);
  });

  it("caps very long unpunctuated runs so a voice never reads a wall of words", () => {
    const p = buildPhrases(buildDoc(Array.from({ length: 40 }, (_, i) => "w" + i).join(" ")));
    expect(Math.max(...p.map((x) => x.last - x.first + 1))).toBeLessThanOrEqual(14);
  });

  it("maps boundary character offsets and token indices back to the right place", () => {
    const second = phrases[1]; // "slowly at first."
    expect(tokenForChar(second, 0)).toBe(second.first);
    expect(tokenForChar(second, 7)).toBe(second.first + 1);
    expect(tokenForChar(second, 10)).toBe(second.first + 2);
    expect(phraseAt(phrases, second.first + 2)).toBe(1);
    expect(phraseAt(phrases, 0)).toBe(0);
    expect(phraseAt([], 3)).toBe(-1);
  });
});

describe("voice choice", () => {
  const v = (lang: string, localService = true, name = lang) =>
    ({ lang, localService, name }) as SpeechSynthesisVoice;
  it("prefers on-device Indian voices, Sanskrit before Hindi for Devanagari", () => {
    const voices = [v("en-US"), v("en-IN"), v("hi-IN"), v("sa-IN", false)];
    expect(pickVoice(voices, false)?.lang).toBe("en-IN");
    expect(pickVoice(voices, true)?.lang).toBe("sa-IN");
    expect(pickVoice([v("en-GB")], true)).toBeNull();
  });
});

type Utter = {
  text: string;
  lang?: string;
  rate?: number;
  voice?: unknown;
  onstart?: () => void;
  onend?: () => void;
  onboundary?: (e: { name?: string; charIndex: number }) => void;
  onerror?: (e: { error: string }) => void;
};

function installSpeech(voices: Array<{ lang: string; localService: boolean; name: string }>) {
  const spoken: Utter[] = [];
  const synth = { speak: (u: Utter) => spoken.push(u), cancel: vi.fn(), getVoices: () => voices };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      text: string;
      constructor(t: string) {
        this.text = t;
      }
    },
  );
  return { spoken, synth };
}

describe("Narrator", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("drives the clock from speech: phrase start, word boundaries, phrase end", () => {
    const { spoken } = installSpeech([{ lang: "en-IN", localService: true, name: "Local" }]);
    const doc = buildDoc("Evening came, slowly at first.");
    const n = new Narrator();
    n.load(doc, buildPhrases(doc));
    n.setVoice(true);
    const states: string[] = [];
    n.onState = (s) => s.precision && states.push(s.precision);
    n.play();
    expect(spoken[0].text).toBe("Evening came,");
    expect(spoken[0].lang).toBe("en-IN");
    // Not yet started: the light waits at the phrase start.
    expect(n.now()).toBe(doc.tokens[0].start);
    spoken[0].onstart?.();
    expect(states.at(-1)).toBe("phrase");
    spoken[0].onboundary?.({ name: "word", charIndex: 8 });
    expect(states.at(-1)).toBe("word");
    expect(n.now()).toBeGreaterThanOrEqual(doc.tokens[1].start);
    // The light never runs past the word being spoken.
    expect(n.now()).toBeLessThanOrEqual(doc.tokens[1].start + doc.tokens[1].dur);
    spoken[0].onend?.();
    expect(spoken[1].text).toBe("slowly at first.");
    spoken[1].onstart?.();
    spoken[1].onend?.();
    expect(n.playing).toBe(false);
    expect(n.now()).toBe(doc.total);
  });

  it("repeats the current phrase on request and stops speech when paused", () => {
    const { spoken, synth } = installSpeech([{ lang: "en-IN", localService: true, name: "Local" }]);
    const doc = buildDoc("One, two, three.");
    const n = new Narrator();
    n.load(doc, buildPhrases(doc));
    n.setVoice(true);
    n.play();
    spoken[0].onstart?.();
    spoken[0].onend?.();
    expect(spoken.at(-1)?.text).toBe("two,");
    n.again();
    expect(spoken.at(-1)?.text).toBe("two,");
    const before = synth.cancel.mock.calls.length;
    n.pause();
    expect(synth.cancel.mock.calls.length).toBeGreaterThan(before);
    // A late event from the cancelled utterance must not move anything.
    const t = n.now();
    spoken.at(-1)?.onend?.();
    expect(n.now()).toBe(t);
  });

  it("guides Sanskrit silently and says so when no Devanagari voice is installed", () => {
    vi.useFakeTimers();
    const { spoken } = installSpeech([{ lang: "en-IN", localService: true, name: "Local" }]);
    const doc = buildDoc("धर्मक्षेत्रे कुरुक्षेत्रे।\n\nThen English.");
    const n = new Narrator();
    n.load(doc, buildPhrases(doc));
    n.setVoice(true);
    n.play();
    expect(spoken).toHaveLength(0);
    expect(n.state.precision).toBe("silent");
    expect(n.state.notice).toMatch(/No Sanskrit or Hindi voice/);
    vi.runOnlyPendingTimers();
    expect(spoken[0]?.text).toBe("Then English.");
  });

  it("behaves exactly like the silent clock when the voice is off", () => {
    const doc = buildDoc("A quiet line.");
    const n = new Narrator();
    n.load(doc, buildPhrases(doc));
    n.seek(0.5);
    expect(n.now()).toBe(0.5);
    expect(n.voice).toBe(false);
  });
});

describe("returning to a place", () => {
  it("describes the saved sentence and how far through the text it is", () => {
    const doc = buildDoc("First sentence here. Second one is where I stopped. Third.");
    const place = placeAt(doc, 5);
    expect(place?.sentence).toBe("Second one is where I stopped.");
    expect(place?.percent).toBeGreaterThan(20);
    expect(place?.percent).toBeLessThan(80);
    expect(placeAt(doc, 999)).toBeNull();
  });

  it("picks the most recently read book, falling back for books saved before lastReadAt", () => {
    const b = (id: string, extra: Partial<Book>): Book => ({
      id,
      title: id,
      text: "x",
      createdAt: 1,
      progress: 0,
      ...extra,
    });
    expect(
      lastRead([
        b("a", { progress: 3, lastReadAt: 10 }),
        b("b", { progress: 4, lastReadAt: 20 }),
        b("c", { progress: 0, lastReadAt: 30 }),
      ])?.id,
    ).toBe("b");
    expect(
      lastRead([b("old", { progress: 2, createdAt: 5 }), b("new", { createdAt: 9 })])?.id,
    ).toBe("old");
    expect(lastRead([b("none", {})])).toBeNull();
  });

  it("keeps the voice preference only when it is a real boolean", () => {
    expect(sanitizePrefs({ voice: true }).voice).toBe(true);
    expect(sanitizePrefs({ voice: "yes" }).voice).toBe(false);
  });
});
