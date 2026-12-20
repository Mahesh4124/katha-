import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Moon,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Scene, SCENE_ART, THEMES } from "@/components/scenes/Scene";
import { lastRead, MAX_TEXT_CHARS, type Book, type Prefs, type ThemeId } from "@/lib/storage";
import { buildDoc, placeAt } from "@/components/reader/text";
import { DEMO_TEXT, DEMO_TITLE } from "@/lib/demo";
import { GatherIntoBook } from "./GatherIntoBook";

type Gathering = {
  words: string[];
  title: string;
  image: string;
  from: { x: number; y: number; width: number; height: number };
};

type Props = {
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  books: Book[];
  error: string | null;
  onDemo: () => void;
  onOpen: (b: Book, from?: HTMLElement | null) => void;
  onDelete: (id: string) => void;
  onSave: (title: string, text: string, coverImage?: string) => Promise<void>;
  onCover?: (id: string, coverImage?: string) => Promise<void>;
};

/** Never upload source images. Resize a local JPEG/PNG/WebP before storing it. */
async function prepareCover(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8_000_000)
    throw new Error("Choose a JPEG, PNG or WebP cover under 8 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 660;
    canvas.height = 940;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser cannot prepare this cover.");
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    const result = canvas.toDataURL("image/jpeg", 0.8);
    if (result.length > 2_500_000) throw new Error("The optimized cover is too large.");
    return result;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The image a cover shows: the reader's own, or a scene chosen from the title. */
function coverImageFor(book: Pick<Book, "title" | "coverImage">) {
  const variants: Array<"lotus" | "sakura"> = ["lotus", "sakura", "lotus", "sakura"];
  const number = Array.from(book.title).reduce((n, c) => n + (c.codePointAt(0) || 0), 0);
  const theme = variants[number % variants.length];
  return book.coverImage &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(book.coverImage)
    ? book.coverImage
    : SCENE_ART[theme].light;
}

export function CoverArt({ book }: { book: Book }) {
  const background = coverImageFor(book);
  return (
    <>
      <span
        className="katha-cover-photo"
        style={{ backgroundImage: 'url("' + background + '")' }}
      />
      <span className="katha-cover-tint" />
      <span className="katha-cover-ornament" aria-hidden="true">
        ✦
      </span>
      <span className="katha-cover-title">
        <strong>{book.title}</strong>
      </span>
      <span className="katha-cover-pages" />
    </>
  );
}

/** The full opening plays once per visit; coming back from a book is quicker. */
let openedOnce = false;

export function Library({
  prefs,
  setPrefs,
  books,
  error,
  onDemo,
  onOpen,
  onDelete,
  onSave,
  onCover,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(0);
  const [options, setOptions] = useState(false);
  const [gathering, setGathering] = useState<Gathering | null>(null);
  const [landed, setLanded] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const placedReturn = useRef(false);
  const matches = useMemo(
    () => books.filter((b) => b.title.toLowerCase().includes(search.trim().toLowerCase())),
    [books, search],
  );
  useEffect(
    () => setSelected((i) => Math.min(i, Math.max(0, matches.length - 1))),
    [matches.length],
  );
  const returnBook = useMemo(() => lastRead(books), [books]);
  // The book you were reading comes forward on its own; no need to say "welcome back".
  useEffect(() => {
    if (placedReturn.current || !returnBook || search) return;
    const i = matches.findIndex((b) => b.id === returnBook.id);
    if (i >= 0) {
      setSelected(i);
      placedReturn.current = true;
    }
  }, [matches, returnBook, search]);
  const activeBook = matches[selected] || null;
  useEffect(() => {
    if (!landed) return;
    const id = window.setTimeout(() => setLanded(0), 2600);
    return () => window.clearTimeout(id);
  }, [landed]);
  useEffect(() => setOptions(false), [activeBook?.id]);
  const activePlace = useMemo(
    () =>
      activeBook && activeBook.progress > 0
        ? placeAt(buildDoc(activeBook.text), activeBook.progress)
        : null,
    [activeBook],
  );
  const coverBook = books.find((b) => b.id === coverFor) || null;
  const turn = (delta: number) => {
    if (matches.length > 1) setSelected((i) => (i + delta + matches.length) % matches.length);
  };
  const [intro] = useState(() => (openedOnce ? "return" : "first"));
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    openedOnce = true;
    const id = window.setTimeout(() => setSettled(true), intro === "first" ? 3500 : 900);
    return () => window.clearTimeout(id);
  }, [intro]);
  const reduce =
    prefs.reduceMotion ||
    (typeof window !== "undefined" &&
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false));

  return (
    <div
      className="katha-home kh relative min-h-screen"
      data-world={prefs.theme}
      data-intro={intro}
      data-settled={settled ? "" : undefined}
      data-reduce={reduce ? "" : undefined}
    >
      <div className="fixed inset-0 pointer-events-none">
        <Scene
          theme={prefs.theme}
          mode={prefs.mode}
          intensity={prefs.intensity}
          reduce={prefs.reduceMotion}
        />
      </div>
      <div className="katha-home-shade pointer-events-none fixed inset-0" />
      {intro === "first" && (
        <div className="kh-dawn pointer-events-none fixed inset-0" aria-hidden="true" />
      )}
      <main className="kh-main relative z-10">
        <header className="kh-top">
          <span className="kh-mark" role="img" aria-label="Katha">
            ✧
          </span>
          <div className="kh-tools">
            {searching && (
              <input
                autoFocus
                className="katha-search kh-search"
                aria-label="Search your books"
                placeholder="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
            {books.length > 1 && (
              <button
                className="kh-icon"
                aria-label={searching ? "Close search" : "Search books"}
                onClick={() => {
                  setSearching(!searching);
                  setSearch("");
                }}
              >
                {searching ? <X size={18} /> : <Search size={18} />}
              </button>
            )}
            <div className="kh-worlds" role="group" aria-label="World">
              {(Object.keys(THEMES) as ThemeId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-label={THEMES[id].name}
                  title={THEMES[id].name}
                  aria-pressed={prefs.theme === id}
                  className={"kh-orb" + (prefs.theme === id ? " is-on" : "")}
                  style={{ backgroundImage: 'url("' + SCENE_ART[id].light + '")' }}
                  onClick={() => setPrefs({ ...prefs, theme: id })}
                />
              ))}
            </div>
            <button
              className="kh-icon"
              aria-label="Toggle day or night"
              onClick={() => setPrefs({ ...prefs, mode: prefs.mode === "dark" ? "light" : "dark" })}
            >
              {prefs.mode === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>

        {error && (
          <p role="alert" className="katha-form-error kh-error">
            {error}
          </p>
        )}

        <section className="kh-stage" aria-label="Your books">
          <div
            ref={stageRef}
            data-landed={landed ? "" : undefined}
            data-gathering={gathering ? "" : undefined}
            data-sway={matches.length > 1 ? "" : undefined}
            className="katha-cover-stage kh-shelf"
            role="region"
            aria-label="Swipe book shelf"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") turn(-1);
              if (e.key === "ArrowRight") turn(1);
            }}
            onTouchStart={(e) => {
              touchX.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              const start = touchX.current;
              touchX.current = null;
              if (start !== null) {
                const dx = e.changedTouches[0].clientX - start;
                if (Math.abs(dx) > 42) turn(dx < 0 ? 1 : -1);
              }
            }}
          >
            {!matches.length && !search.trim() ? (
              <button
                className="katha-book-card katha-book-card--sample kh-card"
                style={{ ["--k" as string]: 0 } as CSSProperties}
                aria-label={"Open sample reading, " + DEMO_TITLE}
                onClick={onDemo}
              >
                <span
                  className="katha-cover-photo"
                  style={{ backgroundImage: 'url("' + SCENE_ART[prefs.theme].light + '")' }}
                />
                <span className="katha-cover-tint" />
                <span className="katha-cover-ornament" aria-hidden="true">
                  ✦
                </span>
                <span className="katha-cover-title">
                  <strong>{DEMO_TITLE}</strong>
                </span>
                <span className="katha-cover-pages" />
              </button>
            ) : (
              matches.map((book, index) => {
                let offset = index - selected;
                if (offset > matches.length / 2) offset -= matches.length;
                if (offset < -matches.length / 2) offset += matches.length;
                const visible = Math.abs(offset) < 3;
                return (
                  <button
                    key={book.id}
                    className={
                      "katha-book-card kh-card " + (offset === 0 ? "katha-book-card--active" : "")
                    }
                    style={
                      {
                        "--k": Math.abs(offset),
                        transform:
                          "translate(calc(-50% + " +
                          offset * 151 +
                          "px), -50%) rotateY(" +
                          -offset * 13 +
                          "deg) scale(" +
                          Math.max(0.62, 1 - Math.abs(offset) * 0.22) +
                          ")",
                        zIndex: 10 - Math.abs(offset),
                        visibility: visible ? "visible" : "hidden",
                        opacity: visible ? 1 : 0,
                      } as CSSProperties
                    }
                    tabIndex={visible ? 0 : -1}
                    aria-label={(offset === 0 ? "Open " : "Select ") + book.title}
                    onClick={() => (offset === 0 ? onOpen(book) : setSelected(index))}
                    onContextMenu={(e) => {
                      if (offset !== 0) return;
                      e.preventDefault();
                      setOptions(true);
                    }}
                  >
                    <CoverArt book={book} />
                  </button>
                );
              })
            )}
          </div>

          <div className="kh-caption" key={activeBook?.id ?? "empty"}>
            {search.trim() && !matches.length ? (
              <p className="kh-quiet">No match</p>
            ) : activeBook ? (
              <>
                <h1 className="kh-title">{activeBook.title}</h1>
                {activePlace ? (
                  <>
                    <blockquote
                      className="kh-line"
                      lang={/[\u0900-\u097F]/.test(activePlace.sentence) ? "sa" : undefined}
                    >
                      {activePlace.sentence}
                    </blockquote>
                    <div
                      className="kh-meter"
                      role="progressbar"
                      aria-label="Read"
                      aria-valuenow={activePlace.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <span style={{ width: activePlace.percent + "%" }} />
                    </div>
                  </>
                ) : (
                  <div className="kh-meter is-empty" aria-hidden="true">
                    <span />
                  </div>
                )}
              </>
            ) : (
              // An empty shelf shows the first line of the sample, not an explanation.
              <blockquote className="kh-line kh-line--invite">
                {DEMO_TEXT.split(/(?<=[.:])\s/)[0]}
              </blockquote>
            )}
            {matches.length > 1 && (
              <div className="kh-dots" aria-hidden="true">
                {matches.slice(0, 9).map((b, i) => (
                  <span key={b.id} className={i === selected ? "is-on" : ""} />
                ))}
              </div>
            )}
          </div>
        </section>

        <nav className="kh-dock" aria-label="Shelf actions">
          <button
            className="kh-icon"
            aria-label="Previous book"
            disabled={matches.length < 2}
            onClick={() => turn(-1)}
          >
            <ChevronLeft size={20} />
          </button>
          <button className="kh-add" aria-label="Add text" onClick={() => setAdding(true)}>
            <Plus size={26} />
          </button>
          <button
            className="kh-icon"
            aria-label="Next book"
            disabled={matches.length < 2}
            onClick={() => turn(1)}
          >
            <ChevronRight size={20} />
          </button>
          {activeBook && (
            <button
              className="kh-icon kh-more"
              aria-label="Book options"
              aria-expanded={options}
              onClick={() => setOptions(!options)}
            >
              <MoreHorizontal size={18} />
            </button>
          )}
          {options && activeBook && (
            <div className="kh-options" role="menu" aria-label={activeBook.title}>
              <button
                role="menuitem"
                onClick={() => {
                  setOptions(false);
                  setCoverFor(activeBook.id);
                }}
              >
                <ImagePlus size={16} /> Cover
              </button>
              <button
                role="menuitem"
                aria-label={"Remove " + activeBook.title}
                onClick={() => {
                  setOptions(false);
                  onDelete(activeBook.id);
                }}
              >
                <Trash2 size={16} /> Remove
              </button>
            </div>
          )}
        </nav>
      </main>

      {adding && (
        <AddSheet
          onClose={() => setAdding(false)}
          onSave={async (title, text, cover, from) => {
            // Persist first; the gathering only celebrates a save that really happened.
            await onSave(title, text, cover);
            setAdding(false);
            setSearch("");
            setSelected(0);
            placedReturn.current = true;
            if (reduce || !from) {
              setLanded(Date.now());
              return;
            }
            setGathering({
              words: text.trim().split(/\s+/).slice(0, 38),
              title,
              image: coverImageFor({ title, coverImage: cover }),
              from,
            });
          }}
        />
      )}
      {gathering && (
        <GatherIntoBook
          words={gathering.words}
          title={gathering.title}
          image={gathering.image}
          from={gathering.from}
          target={() => {
            const card = stageRef.current?.querySelector<HTMLElement>(".katha-book-card--active");
            const r = card?.getBoundingClientRect();
            return r && r.width > 10 && r.top < window.innerHeight && r.bottom > 0
              ? { x: r.x, y: r.y, width: r.width, height: r.height }
              : null;
          }}
          onDone={() => {
            setGathering(null);
            setLanded(Date.now());
          }}
        />
      )}
      {coverBook && (
        <CoverSheet
          book={coverBook}
          onClose={() => setCoverFor(null)}
          onSave={async (image) => {
            if (!onCover) throw new Error("Cover editing is unavailable.");
            await onCover(coverBook.id, image);
            setCoverFor(null);
          }}
        />
      )}
    </div>
  );
}

function AddSheet({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (
    title: string,
    text: string,
    cover: string | undefined,
    from: Gathering["from"] | null,
  ) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [cover, setCover] = useState<string | undefined>();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const textRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const onTextFile = async (file?: File) => {
    setErr(null);
    if (!file) return;
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf")
      return setErr("PDF import is coming later. Please use a .txt file or paste text.");
    if (!/\.txt$/i.test(file.name) && !file.type.startsWith("text/"))
      return setErr("Only plain .txt files are supported right now.");
    if (file.size > 3_000_000) return setErr("That file is over 3 MB. Try a shorter text.");
    try {
      const content = await file.text();
      if (!content.trim()) return setErr("That file appears to be empty.");
      setText(content);
      if (!title) setTitle(file.name.replace(/\.txt$/i, ""));
    } catch {
      setErr("Could not read that file.");
    }
  };
  const onCoverFile = async (file?: File) => {
    if (!file) return;
    try {
      setErr(null);
      setCover(await prepareCover(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not open this cover.");
    }
  };
  const save = async () => {
    setErr(null);
    if (!text.trim()) return setErr("Add some text first.");
    if (text.length > MAX_TEXT_CHARS)
      return setErr("That text is too long (over 3 million characters). Try a shorter passage.");
    setBusy(true);
    try {
      const r = areaRef.current?.getBoundingClientRect();
      await onSave(
        title.trim() || text.trim().split(/\s+/).slice(0, 5).join(" "),
        text,
        cover,
        r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save on this device.");
      setBusy(false);
    }
  };
  return (
    <div className="katha-modal-backdrop">
      <button className="katha-modal-scrim" onClick={onClose} aria-label="Close" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Add a book"
        className="katha-modal kh-add-sheet"
      >
        <button onClick={onClose} aria-label="Close" className="katha-round kh-sheet-close">
          <X size={19} />
        </button>
        <div className="kh-add-head">
          {/* The cover forms as you type: no need to explain that Katha designs it. */}
          <button
            className="kh-add-cover"
            aria-label={cover ? "Change cover image" : "Add a cover image"}
            onClick={() => coverRef.current?.click()}
          >
            <CoverArt
              book={{
                id: "draft",
                title: title.trim() || "…",
                text: "",
                createdAt: 0,
                progress: 0,
                coverImage: cover,
              }}
            />
          </button>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            aria-label="Book title"
            className="katha-field katha-field--title"
          />
        </div>
        <textarea
          ref={areaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste a passage…"
          aria-label="Text"
          rows={7}
          className="katha-field katha-text-area"
        />
        <input
          type="file"
          accept=".txt,text/plain"
          ref={textRef}
          className="hidden"
          onChange={(e) => void onTextFile(e.target.files?.[0])}
        />
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          ref={coverRef}
          className="hidden"
          onChange={(e) => void onCoverFile(e.target.files?.[0])}
        />
        {err && (
          <p role="alert" className="katha-form-error">
            {err}
          </p>
        )}
        <div className="kh-add-actions">
          <button
            className="kh-icon"
            aria-label="Open .txt file"
            title="Open .txt file"
            onClick={() => textRef.current?.click()}
          >
            <Upload size={18} />
          </button>
          <a
            className="kh-icon"
            href="/design/ocr"
            aria-label="From a printed page (design preview)"
            title="From a printed page (design preview)"
          >
            <Camera size={18} />
          </a>
          <button
            disabled={busy || !text.trim()}
            className="katha-primary-action katha-save-button kh-save"
            onClick={() => void save()}
          >
            {busy ? "…" : "Save"}
          </button>
        </div>
      </section>
    </div>
  );
}

function CoverSheet({
  book,
  onClose,
  onSave,
}: {
  book: Book;
  onClose: () => void;
  onSave: (image?: string) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState(book.coverImage);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await onSave(image);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save cover.");
      setBusy(false);
    }
  };
  return (
    <div className="katha-modal-backdrop">
      <button className="katha-modal-scrim" onClick={onClose} aria-label="Close" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Change book cover"
        className="katha-modal"
      >
        <button className="katha-round kh-sheet-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <div className="katha-cover-sample">
          <CoverArt book={{ ...book, coverImage: image }} />
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          ref={fileRef}
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              setImage(await prepareCover(f));
              setErr(null);
            } catch (ex) {
              setErr(ex instanceof Error ? ex.message : "Invalid cover.");
            }
          }}
        />
        <div className="katha-modal-actions">
          <button className="katha-ghost-button" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={17} /> Photo
          </button>
          <button className="katha-ghost-button" onClick={() => setImage(undefined)}>
            <RotateCcw size={16} /> Original
          </button>
        </div>
        {err && (
          <p role="alert" className="katha-form-error">
            {err}
          </p>
        )}
        <button
          disabled={busy}
          className="katha-primary-action katha-save-button"
          onClick={() => void save()}
        >
          {busy ? "…" : "Save"}
        </button>
      </section>
    </div>
  );
}
