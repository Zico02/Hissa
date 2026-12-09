"use client";
import { useState } from "react";
import { Avatar } from "./ui";

/** Shrinks the photo in the browser to a ~15 KB square before upload: no storage service, light on mobile data. */
export function PhotoInput({ initial, name, label }: { initial?: string | null; name: string; label: string }) {
  const [src, setSrc] = useState(initial ?? "");
  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const size = 256, c = document.createElement("canvas");
      c.width = c.height = size;
      const side = Math.min(img.width, img.height);
      c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      setSrc(c.toDataURL("image/jpeg", 0.8));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  }
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <Avatar name={name} src={src || null} size={64} />
      <span className="btn-ghost btn-sm">{label}</span>
      <input type="file" accept="image/*" className="sr-only" onChange={onFile} />
      <input type="hidden" name="photo" value={src} />
    </label>
  );
}
