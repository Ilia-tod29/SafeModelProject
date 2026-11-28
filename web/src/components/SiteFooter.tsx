import Link from "next/link";
import { Mark } from "./SiteNav";

export function SiteFooter() {
  return (
    <footer className="relative z-10 border-t border-line bg-ink-950">
      <div className="mx-auto grid max-w-[1480px] gap-10 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr] md:px-8">
        <div>
          <div className="flex items-center gap-3">
            <Mark size={20} />
            <span className="title text-sm tracking-[0.04em]">SMP — SafeModelProject</span>
          </div>
          <p className="prose-smp mt-4 max-w-md text-sm">
            Robustness evaluation for Earth-observation AI. A prototype built at the 12th CASSINI Hackathon,
            challenge #1: cybersecurity for space-based services.
          </p>
        </div>
        <div>
          <p className="label">Product</p>
          <ul className="mt-4 space-y-2 text-sm text-fg-soft">
            <li><Link className="link" href="/dashboard">Dashboard</Link></li>
            <li><Link className="link" href="/report">Assurance report</Link></li>
            <li><Link className="link" href="/connect">Connect your model</Link></li>
          </ul>
        </div>
        <div>
          <p className="label">Data &amp; credits</p>
          <ul className="mt-4 space-y-2 text-sm text-fg-soft">
            <li className="text-fg">Contains modified Copernicus Sentinel data 2026</li>
            <li>Coastlines and borders: Natural Earth, public domain</li>
            <li>Typefaces: Archivo, JetBrains Mono (SIL OFL)</li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
