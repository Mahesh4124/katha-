# Lamplight: listening, returning and gathering (December 2026)

Branch `feature/lamplight-voice-return`, based on `main` @ `03c27b0`.

## Direction (written before reading the handoff)

Katha is a _return_ app: "where was I?" should be answered in under a second. Sanskrit is first-class, the reading guide is light rather than a cursor, notes stay attached to words, and the library stays on the device at ₹0. I chose a "Lamplight" direction: a warm, dim reading room in which the light follows the voice, and a shelf that opens on the sentence you stopped at. Alternative considered: a bright "daylight page" with an underline guide. It is cheaper and calmer, but it gives up the absorption the brief asks for, so it remains the existing Day mode.

## What the handoff changed

The baseline already had the worlds, the shelf, the wrapped-line ribbon and annotations, so I kept them and their architecture (separate scene and ribbon loops, a ribbon that only reads `clock.now()`). Three gaps mattered most:

1. Playback was a silent, invented timeline. The brief asks that the light follow real playback.
2. Reopening a book restored the saved word but left the page at the top, and the shelf did not say where you had stopped.
3. Saving a text and arriving in a book had no sense of ceremony.

## What this branch adds

- **Read aloud with the device's own voice** (`src/components/reader/narration.ts`). `Narrator` extends the silent `Clock` and keeps its contract, so the ribbon is untouched. Text is spoken phrase by phrase, split at punctuation, danda, paragraph and script changes, and capped at 14 words. Devanagari phrases use a Sanskrit, Hindi, Marathi or Nepali voice when one is installed. The status line states the real precision: _word_ when the voice reports word boundaries, _phrase_ when it reports only the start and end, and _silent_ when no voice exists for that script (with a plain notice). The controls are Silent guide or Read aloud, play/stop, previous/next phrase, "say this phrase again", and repeat. Speaking is free and offline, and nothing is uploaded.
- **Return to your place.** Books record `lastReadAt` with their progress. The shelf opens with a _Welcome back_ card showing the cover, the exact sentence, how far through you are, and a Resume button. Opening the book scrolls to that sentence, warms it briefly and shows "You left off here · N% read". The ribbon is already lit at the saved word.
- **Choreography.** After a successful save, the first words of the passage drift apart, gather into a single point and form a book, which then glides to its place on the shelf and lands with a warm ring. In the reader, paragraphs surface out of mist in sequence. This uses opacity and blur only, so the ribbon's measured geometry stays exact. Reduced motion skips all of it.
- **Page-scan design preview** at `/design/ocr`, linked from the Add sheet. It walks a sample Gītā page through arrival and straightening, line-by-line reading, uncertain words that wait for your eye, and a correction sheet that shows a magnified crop of the original page with suggestions or free typing. A Text/Page toggle shows the original page. It is labelled _Design preview · sample page · no text recognition runs yet_.

## Verified

- `bun run test`: 29 tests pass, 14 of them new (phrases, voice choice, Narrator sync, repeat and stop, silent Sanskrit fallback, place excerpt, lastRead, prefs).
- `bunx tsc --noEmit`, `bunx eslint src` (0 errors; the 7 warnings were already there), `bunx prettier --check src`, `bun run build`.
- All five repository browser suites pass against the production Worker build (wrangler, 360/390/1280): verify, lifecycle-storage, cinematic-features, book-flight, and accessibility (axe: 0 violations).
- Extra Chromium QA at 360×800 and 390×844: add text → read → seek → back → reload → Resume lands on the saved sentence. Narration was checked with a scripted device voice: the lit word matched the spoken word in 11 of 12 samples, and the other sample fell on a phrase hand-off in the probe itself. Phrase-only and no-Devanagari-voice modes were also checked. No horizontal overflow and no page errors.

## Not verified / still open

- Real Android voices: boundary-event support differs by voice and engine. The UI reports what it sees, but this still needs testing on your phone.
- Background or lock-screen listening: speech stops when the page is hidden, by design for now.
- IAST lines are read by an English voice, which is poor. They need a transliteration-to-Devanagari pass before speaking.
- Real OCR (on-device Tesseract `san` model or similar), PDF import and storing the original page are not built. The preview shows the intended flow only.
- A neural voice and the "explain this passage" feature are not connected.
- `bun audit --prod` fails on `main` too, because new advisories arrived after the last CI run: vite 8.1.6 (critical dev-server RCE, fixed in 8.1.7) and semver 6.3.1. Bumping vite is a separate one-line decision.
