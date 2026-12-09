"use client";
import { useState } from "react";
import { WaIcon } from "./ui";

export function ShareLink({ url, shareText, labels }: { url: string; shareText: string; labels: { copy: string; copied: string; share: string } }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the link is visible and selectable */
    }
  }
  return (
    <div>
      <p dir="ltr" className="select-all break-all rounded-xl bg-cream px-3 py-2 text-start font-mono text-sm">{url.replace(/^https?:\/\//, "")}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className="btn-ghost btn-sm">{copied ? labels.copied : labels.copy}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`} target="_blank" rel="noreferrer" className="btn-wa btn-sm"><WaIcon /> {labels.share}</a>
      </div>
    </div>
  );
}
