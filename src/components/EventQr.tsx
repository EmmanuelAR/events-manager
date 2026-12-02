"use client";

import { useMemo } from "react";
import QRCode from "qrcode";
import styles from "./EventQr.module.css";

const QUIET_ZONE = 4;

type Props = {
  url: string;
  caption: string;
  alt: string;
  prominent?: boolean;
};

function qrMatrixPath(url: string): { d: string; size: number } {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const modules = qr.modules.size;
  let d = "";

  for (let row = 0; row < modules; row += 1) {
    for (let col = 0; col < modules; col += 1) {
      if (qr.modules.get(row, col)) {
        const x = col + QUIET_ZONE;
        const y = row + QUIET_ZONE;
        d += `M${x} ${y}h1v1h-1z`;
      }
    }
  }

  return { d, size: modules + QUIET_ZONE * 2 };
}

function splitPublicUrl(url: string): { host: string; path: string } | null {
  try {
    const parsed = new URL(url);
    return {
      host: parsed.host,
      path: `${parsed.pathname}${parsed.search}`,
    };
  } catch {
    return null;
  }
}

export function EventQr({ url, caption, alt, prominent = false }: Props) {
  const matrix = useMemo(() => qrMatrixPath(url), [url]);
  const parts = splitPublicUrl(url);

  return (
    <figure
      className={styles.figure}
      data-prominent={prominent ? "true" : undefined}
    >
      <div className={styles.frame}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${matrix.size} ${matrix.size}`}
          role="img"
          aria-label={alt}
          shapeRendering="crispEdges"
        >
          <rect width={matrix.size} height={matrix.size} fill="#ffffff" />
          <path d={matrix.d} fill="#000000" />
        </svg>
      </div>
      <figcaption className={styles.captionBlock}>
        <p className={styles.caption}>{caption}</p>
        {parts ? (
          <p className={styles.url}>
            {parts.host}
            <wbr />
            {parts.path}
          </p>
        ) : (
          <p className={styles.url}>{url}</p>
        )}
      </figcaption>
    </figure>
  );
}
