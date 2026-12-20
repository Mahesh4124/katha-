import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, FileText, Image as ImageIcon, PenLine, X } from "lucide-react";

/**
 * Page-scan journey: DESIGN PREVIEW.
 * Shows how a photographed Sanskrit page will become a readable, correctable text.
 * Everything here is sample data. No text recognition runs, and the UI says so.
 */

type Word = {
  id: string;
  read: string;
  conf: number;
  alts?: string[] | undefined;
  script: "deva" | "latn";
};
type Line = Word[];

const w = (
  id: string,
  read: string,
  conf = 0.97,
  alts?: string[],
  script: Word["script"] = "deva",
): Word => ({ id, read, conf, alts, script });

const PAGE: { heading: string; lines: Line[] } = {
  heading: "श्रीमद्भगवद्गीता · २.४७",
  lines: [
    [
      w("a1", "कर्मण्येवाधिकारस्ते"),
      w("a2", "मा"),
      w("a3", "फलेश", 0.46, ["फलेषु", "फलेशु"]),
      w("a4", "कदाचन।"),
    ],
    [
      w("b1", "मा"),
      w("b2", "कर्मफलहेतुर्भूमा", 0.41, ["कर्मफलहेतुर्भूर्मा", "कर्मफलहेतुभूर्मा"]),
      w("b3", "ते"),
      w("b4", "सङ्गोस्त्वकर्मणि॥", 0.55, ["सङ्गोऽस्त्वकर्मणि॥"]),
    ],
    [
      w("c1", "karmaṇy", 0.95, undefined, "latn"),
      w("c2", "evādhikāras", 0.93, undefined, "latn"),
      w("c3", "te", 0.98, undefined, "latn"),
      w("c4", "mā", 0.96, undefined, "latn"),
      w("c5", "phalesu", 0.62, ["phaleṣu"], "latn"),
      w("c6", "kadācana", 0.94, undefined, "latn"),
    ],
  ],
};
const UNSURE = 0.7;

type Phase = "choose" | "place" | "read" | "review" | "done";

export function ScanJourney({ reduceMotion }: { reduceMotion: boolean }) {
  const [phase, setPhase] = useState<Phase>("choose");
  const [shown, setShown] = useState(0); // words recognised so far, in reading order
  const [scanLine, setScanLine] = useState(-1);
  const [fixed, setFixed] = useState<Record<string, string>>({});
  const [kept, setKept] = useState<Record<string, true>>({});
  const [open, setOpen] = useState<Word | null>(null);
  const [view, setView] = useState<"text" | "page">("text");
  const pageRef = useRef<HTMLDivElement>(null);
  const all = useMemo(() => PAGE.lines.flat(), []);
  const unsure = all.filter((x) => x.conf < UNSURE);
  const pending = unsure.filter((x) => !fixed[x.id] && !kept[x.id]);

  // Choreography: the page settles, then a warm line reads it, one printed line at a time.
  useEffect(() => {
    if (phase === "place") {
      const id = window.setTimeout(() => setPhase("read"), reduceMotion ? 50 : 1500);
      return () => window.clearTimeout(id);
    }
    if (phase !== "read") return;
    if (reduceMotion) {
      setShown(all.length);
      setPhase("review");
      return;
    }
    const timers: number[] = [];
    let at = 300;
    let count = 0;
    PAGE.lines.forEach((line, li) => {
      timers.push(window.setTimeout(() => setScanLine(li), at));
      line.forEach(() => {
        at += 260;
        count += 1;
        const n = count;
        timers.push(window.setTimeout(() => setShown(n), at));
      });
      at += 420;
    });
    timers.push(
      window.setTimeout(() => {
        setScanLine(-1);
        setPhase("review");
      }, at + 300),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [phase, reduceMotion, all.length]);

  const restart = () => {
    setFixed({});
    setKept({});
    setShown(0);
    setOpen(null);
    setView("text");
    setPhase("choose");
  };

  const final = (x: Word) => fixed[x.id] ?? x.read;

  return (
    <div className="katha-scan" data-phase={phase} data-reduce={reduceMotion ? "" : undefined}>
      <header className="katha-scan__top">
        <a href="/" className="katha-round" aria-label="Back to Katha">
          <ArrowLeft size={18} />
        </a>
        <div>
          <span className="katha-overline">ADD FROM A PAGE</span>
          <h1>Bring a page in</h1>
        </div>
      </header>
      <p className="katha-scan__honest" role="note">
        Design preview · sample page · no text recognition runs yet
      </p>

      {phase === "choose" && (
        <section className="katha-scan__choose rise-in" aria-label="Choose a source">
          <p>
            Photograph a printed page, and Katha will turn it into text you can read, hear and mark.
            Anything it is unsure of is shown to you, never silently guessed.
          </p>
          <button className="katha-scan__source" onClick={() => setPhase("place")}>
            <Camera size={22} />
            <span>
              <strong>Use the sample page</strong>
              <small>Gītā 2.47 in Devanagari, with a transliteration line</small>
            </span>
          </button>
          <div className="katha-scan__source is-later" aria-disabled="true">
            <ImageIcon size={22} />
            <span>
              <strong>Photo from your gallery</strong>
              <small>Coming with on-device recognition</small>
            </span>
          </div>
          <div className="katha-scan__source is-later" aria-disabled="true">
            <FileText size={22} />
            <span>
              <strong>PDF</strong>
              <small>Coming later · TXT and pasted text work today</small>
            </span>
          </div>
        </section>
      )}

      {phase !== "choose" && (
        <div className="katha-scan__stage">
          <div
            ref={pageRef}
            className={"katha-scan__page" + (view === "page" ? " is-focus" : "")}
            aria-label="Photographed page (sample)"
            role="img"
          >
            <div className="katha-scan__paper">
              <div className="katha-scan__heading">{PAGE.heading}</div>
              {PAGE.lines.map((line, li) => (
                <div
                  key={li}
                  className={
                    "katha-scan__print" +
                    (line[0].script === "latn" ? " is-latn" : "") +
                    (scanLine === li ? " is-scanning" : "")
                  }
                >
                  {line.map((x) => (
                    <span
                      key={x.id}
                      data-word={x.id}
                      className={open?.id === x.id ? "is-looking" : undefined}
                    >
                      {x.alts?.[0] ?? x.read}
                    </span>
                  ))}
                </div>
              ))}
              <span className="katha-scan__beam" aria-hidden="true" />
            </div>
            {phase === "place" && <span className="katha-scan__corners" aria-hidden="true" />}
          </div>

          {(phase === "read" || phase === "review" || phase === "done") && (
            <section
              className={"katha-scan__text ink-panel" + (view === "page" ? " is-back" : "")}
              aria-label="Recognised text"
            >
              <div className="katha-scan__text-head">
                <span className="katha-overline">
                  {phase === "read"
                    ? "READING THE PAGE…"
                    : pending.length
                      ? pending.length +
                        (pending.length === 1 ? " WORD NEEDS" : " WORDS NEED") +
                        " YOUR EYE"
                      : "READY TO READ"}
                </span>
                {phase !== "read" && (
                  <div className="katha-scan__toggle" role="group" aria-label="Show">
                    <button aria-pressed={view === "text"} onClick={() => setView("text")}>
                      Text
                    </button>
                    <button aria-pressed={view === "page"} onClick={() => setView("page")}>
                      Page
                    </button>
                  </div>
                )}
              </div>
              {PAGE.lines.map((line, li) => (
                <p key={li} className={line[0].script === "deva" ? "font-deva" : "is-latn"}>
                  {line.map((x) => {
                    const idx = all.indexOf(x);
                    if (idx >= shown) return null;
                    const doubt = x.conf < UNSURE && !fixed[x.id] && !kept[x.id];
                    const mended = !!fixed[x.id];
                    return (
                      <span key={x.id}>
                        {doubt && phase !== "read" ? (
                          <button
                            className="katha-scan__word is-doubt"
                            onClick={() => setOpen(x)}
                            aria-label={"Check " + x.read + ", Katha is not sure"}
                          >
                            {x.read}
                          </button>
                        ) : (
                          <span
                            className={
                              "katha-scan__word" +
                              (doubt ? " is-doubt" : "") +
                              (mended ? " is-mended" : "") +
                              (kept[x.id] ? " is-kept" : "")
                            }
                          >
                            {final(x)}
                          </span>
                        )}{" "}
                      </span>
                    );
                  })}
                </p>
              ))}
              {phase === "review" && (
                <div className="katha-scan__actions">
                  <button className="katha-ghost-button" onClick={restart}>
                    Start over
                  </button>
                  <button className="katha-primary-action" onClick={() => setPhase("done")}>
                    {pending.length ? "Read anyway" : "Add to shelf"}
                  </button>
                </div>
              )}
              {phase === "done" && (
                <div className="katha-scan__done rise-in" role="status">
                  <Check size={18} />
                  <p>
                    <strong>This is where the passage would join your shelf.</strong>
                    {Object.keys(fixed).length} correction
                    {Object.keys(fixed).length === 1 ? "" : "s"} saved with the text
                    {pending.length ? ", " + pending.length + " still marked unsure" : ""}. The
                    original page stays attached, so you can glance back at it while reading.
                  </p>
                  <button className="katha-ghost-button" onClick={restart}>
                    See it again
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {open && (
        <CorrectionSheet
          word={open}
          pageRef={pageRef}
          onClose={() => setOpen(null)}
          onKeep={() => {
            setKept((k) => ({ ...k, [open.id]: true }));
            setOpen(null);
          }}
          onFix={(value) => {
            setFixed((f) => ({ ...f, [open.id]: value }));
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

function CorrectionSheet({
  word,
  pageRef,
  onClose,
  onKeep,
  onFix,
}: {
  word: Word;
  pageRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onKeep: () => void;
  onFix: (v: string) => void;
}) {
  const [value, setValue] = useState(word.alts?.[0] ?? word.read);
  const cropRef = useRef<HTMLDivElement>(null);

  // Show the very place on the page, magnified, so the reader corrects against the source.
  useEffect(() => {
    const page = pageRef.current;
    const crop = cropRef.current;
    if (!page || !crop) return;
    const paper = page.querySelector<HTMLElement>(".katha-scan__paper");
    const target = page.querySelector<HTMLElement>('[data-word="' + word.id + '"]');
    if (!paper || !target) return;
    const clone = paper.cloneNode(true) as HTMLElement;
    clone.classList.add("is-clone");
    crop.replaceChildren(clone);
    const pr = paper.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    // The page may be shown scaled down; work in its natural, unscaled size.
    const ratio = pr.width / Math.max(1, paper.offsetWidth);
    const tw = tr.width / ratio;
    const scale = Math.min(3, (crop.clientWidth * 0.8) / Math.max(1, tw));
    const cx = (tr.left - pr.left) / ratio + tw / 2;
    const cy = (tr.top - pr.top) / ratio + tr.height / ratio / 2;
    clone.style.width = paper.offsetWidth + "px";
    clone.style.transformOrigin = "0 0";
    clone.style.transform = `translate(${crop.clientWidth / 2 - cx * scale}px, ${
      crop.clientHeight / 2 - cy * scale
    }px) scale(${scale})`;
  }, [pageRef, word.id]);

  const sure = Math.round(word.conf * 100);
  return (
    <div className="katha-modal-backdrop">
      <button className="katha-modal-scrim" onClick={onClose} aria-label="Close" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Check a word"
        className="katha-modal katha-scan__sheet"
      >
        <div className="katha-modal-head">
          <div>
            <span>KATHA IS NOT SURE · {sure}% CONFIDENT</span>
            <h2 lang={word.script === "deva" ? "sa" : undefined}>{word.read}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="katha-round">
            <X size={19} />
          </button>
        </div>
        <span className="katha-scan__label">On the page</span>
        <div ref={cropRef} className="katha-scan__crop" aria-hidden="true" />
        <span className="katha-scan__label">Suggestions</span>
        <div className="katha-scan__alts">
          {(word.alts ?? []).map((a) => (
            <button
              key={a}
              aria-pressed={value === a}
              className={value === a ? "is-on" : ""}
              onClick={() => setValue(a)}
              lang={word.script === "deva" ? "sa" : undefined}
            >
              {a}
            </button>
          ))}
        </div>
        <label className="katha-scan__label" htmlFor="katha-fix">
          <PenLine size={13} /> Or type it
        </label>
        <input
          id="katha-fix"
          className={"katha-field" + (word.script === "deva" ? " font-deva" : "")}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          lang={word.script === "deva" ? "sa" : undefined}
        />
        <div className="katha-scan__actions">
          <button className="katha-ghost-button" onClick={onKeep}>
            Keep Katha's reading
          </button>
          <button
            className="katha-primary-action"
            disabled={!value.trim()}
            onClick={() => onFix(value.trim())}
          >
            Use this
          </button>
        </div>
      </section>
    </div>
  );
}
