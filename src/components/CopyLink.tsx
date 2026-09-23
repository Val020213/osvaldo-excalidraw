"use client";

import { useState } from "react";

export default function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <span className="flex items-center gap-2 min-w-0">
      <a href={path} target="_blank" className="truncate text-sm text-blue-600 underline dark:text-blue-400">
        {path}
      </a>
      <button type="button" onClick={copy} className="btn shrink-0">
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
