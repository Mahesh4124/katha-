import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Scene } from "@/components/scenes/Scene";
import { ScanJourney } from "@/components/scan/ScanJourney";
import { DEFAULT_PREFS, loadPrefs, type Prefs } from "@/lib/storage";

export const Route = createFileRoute("/design/ocr")({
  head: () => ({
    meta: [{ title: "Katha — page scan design preview" }, { name: "robots", content: "noindex" }],
  }),
  component: ScanPreview,
});

function ScanPreview() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  useEffect(() => setPrefs(loadPrefs()), []);
  return (
    <div data-mode={prefs.mode} className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0">
        <Scene theme={prefs.theme} mode={prefs.mode} intensity={0.4} reduce={prefs.reduceMotion} />
      </div>
      <div className="katha-home-shade pointer-events-none fixed inset-0" />
      <ScanJourney reduceMotion={prefs.reduceMotion} />
    </div>
  );
}
