"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { legacySlugsFor } from "@/lib/events/slug-aliases";
import type {
  NetworkingBingo as NetworkingBingoContent,
  NetworkingBingoSquare,
} from "@/lib/events/types";
import styles from "./NetworkingBingo.module.css";

type CellEntry = {
  id: string;
  name: string;
  detail: string;
};

type Props = {
  slug: string;
  bingo: NetworkingBingoContent;
  backHref: string;
};

const CARD_SIZE = 16;
const STORAGE_VERSION = 2;

const STORAGE_PREFIX = "events-manager:networking-bingo:";
const DUPLICATE_NAME_NOTICE =
  "Ese nombre ya está usado en otra casilla; recordá que cada nombre se usa una sola vez";
const DETAIL_NOTICE =
  "Falta el detalle para marcarla completa. El nombre ya quedó guardado.";
const WIN_TITLE = "Cartilla completa — ¡Bingo!";
const WIN_COPY = "Mostrale esta pantalla a un Build Ambassador.";

const listeners = new Set<() => void>();
const memory = new Map<string, CellEntry[]>();
const memoryRaw = new Map<string, string>();

let audioContext: AudioContext | null = null;

function storageKey(slug: string) {
  return `${STORAGE_PREFIX}${slug}`;
}

function cacheId(slug: string, squares: NetworkingBingoSquare[]) {
  return `${slug}:${squares.map((square) => square.id).join("|")}`;
}

function uniqueBank(squares: NetworkingBingoSquare[]) {
  const seen = new Set<string>();
  const bank: NetworkingBingoSquare[] = [];
  for (const square of squares) {
    if (!square.id || seen.has(square.id)) continue;
    seen.add(square.id);
    bank.push(square);
  }
  return bank;
}

function cardSize(squares: NetworkingBingoSquare[]) {
  return Math.min(CARD_SIZE, squares.length);
}

function isUsableBoard(cells: CellEntry[], squares: NetworkingBingoSquare[]) {
  const size = cardSize(squares);
  if (cells.length !== size) return false;
  const known = new Set(squares.map((square) => square.id));
  const seen = new Set<string>();
  for (const cell of cells) {
    if (!known.has(cell.id) || seen.has(cell.id)) return false;
    if (typeof cell.name !== "string" || typeof cell.detail !== "string") return false;
    seen.add(cell.id);
  }
  return true;
}

function dealBoard(squares: NetworkingBingoSquare[]): CellEntry[] {
  const pool = squares.slice();
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const current = pool[index];
    const swap = pool[swapIndex];
    if (!current || !swap) continue;
    pool[index] = swap;
    pool[swapIndex] = current;
  }

  return pool.slice(0, cardSize(squares)).map((square) => ({
    id: square.id,
    name: "",
    detail: "",
  }));
}

function parseStored(raw: string, squares: NetworkingBingoSquare[]): CellEntry[] | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    // El preview anterior guardaba un arreglo pelado. Se descarta y se reparte de nuevo.
    if (Array.isArray(parsed) || !parsed || typeof parsed !== "object") return null;

    const record = parsed as { version?: unknown; cells?: unknown };
    if (record.version !== STORAGE_VERSION || !Array.isArray(record.cells)) return null;

    const cells: CellEntry[] = [];
    for (const item of record.cells) {
      if (!item || typeof item !== "object") return null;
      const cell = item as Record<string, unknown>;
      if (typeof cell.id !== "string") return null;
      cells.push({
        id: cell.id,
        name: typeof cell.name === "string" ? cell.name : "",
        detail: typeof cell.detail === "string" ? cell.detail : "",
      });
    }

    return isUsableBoard(cells, squares) ? cells : null;
  } catch {
    return null;
  }
}

function rememberBoard(
  slug: string,
  squares: NetworkingBingoSquare[],
  cells: CellEntry[],
  notify: boolean,
) {
  const id = cacheId(slug, squares);
  const raw = JSON.stringify({ version: STORAGE_VERSION, cells });

  try {
    window.localStorage.setItem(storageKey(slug), raw);
    memoryRaw.set(id, raw);
  } catch {
    memoryRaw.set(id, memoryRaw.get(id) ?? "");
  }

  memory.set(id, cells);
  if (notify) listeners.forEach((listener) => listener());
  return cells;
}

function readLegacyBoardRaw(slug: string, squares: NetworkingBingoSquare[]): string {
  for (const legacy of legacySlugsFor(slug)) {
    let raw = "";
    try {
      raw = window.localStorage.getItem(storageKey(legacy)) ?? "";
    } catch {
      return "";
    }
    if (parseStored(raw, squares)) return raw;
  }
  return "";
}

function readBoard(slug: string, squares: NetworkingBingoSquare[]): CellEntry[] {
  const bank = uniqueBank(squares);
  const id = cacheId(slug, bank);
  let raw = "";

  try {
    raw = window.localStorage.getItem(storageKey(slug)) ?? "";
  } catch {
    return memory.get(id) ?? rememberBoard(slug, bank, dealBoard(bank), false);
  }

  const migrated = raw ? "" : readLegacyBoardRaw(slug, bank);
  if (migrated) raw = migrated;

  const cached = memory.get(id);
  if (cached && memoryRaw.get(id) === raw && isUsableBoard(cached, bank)) return cached;

  const parsed = parseStored(raw, bank);
  if (parsed) {
    if (migrated) return rememberBoard(slug, bank, parsed, false);
    memory.set(id, parsed);
    memoryRaw.set(id, raw);
    return parsed;
  }

  return rememberBoard(slug, bank, dealBoard(bank), false);
}

function writeBoard(slug: string, squares: NetworkingBingoSquare[], cells: CellEntry[]) {
  rememberBoard(slug, uniqueBank(squares), cells, true);
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);

  const onStorage = (event: StorageEvent) => {
    if (event.key && !event.key.startsWith(STORAGE_PREFIX)) return;
    memory.clear();
    memoryRaw.clear();
    onStoreChange();
  };

  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("es-CR");
}

function cleanField(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function isCellComplete(cell: CellEntry, square: NetworkingBingoSquare | undefined) {
  if (!square || !cleanField(cell.name)) return false;
  if (square.detailLabel && !cleanField(cell.detail)) return false;
  return true;
}

function countComplete(
  cells: CellEntry[],
  squaresById: Map<string, NetworkingBingoSquare>,
) {
  return cells.reduce(
    (total, cell) => total + (isCellComplete(cell, squaresById.get(cell.id)) ? 1 : 0),
    0,
  );
}

function hasDuplicateName(cells: CellEntry[], index: number, name: string) {
  const normalized = normalizeName(name);
  if (!normalized) return false;

  return cells.some((cell, cellIndex) => {
    if (cellIndex === index) return false;
    return normalizeName(cell.name) === normalized;
  });
}

function cellLabel(square: NetworkingBingoSquare, cell: CellEntry, complete: boolean) {
  const name = cleanField(cell.name);
  const detail = cleanField(cell.detail);

  if (complete) {
    return detail
      ? `${square.prompt}. Anotado: ${name}. ${detail}`
      : `${square.prompt}. Anotado: ${name}`;
  }

  if (name) {
    return `${square.prompt}. Nombre anotado: ${name}. Falta el detalle`;
  }

  return square.prompt;
}

function audioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const extended = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? extended.webkitAudioContext ?? null;
}

function playCelebrationSound() {
  // Crear y reanudar el AudioContext en este mismo gesto. Si se mueve a un efecto, iOS no suena.
  try {
    const Context = audioContextConstructor();
    if (!Context) return;

    if (!audioContext || audioContext.state === "closed") {
      audioContext = new Context();
    }

    if (audioContext.state === "suspended") {
      void audioContext.resume().catch(() => undefined);
    }

    const ctx = audioContext;
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.85, now);
    master.connect(ctx.destination);

    const melody = [523.25, 659.25, 783.99, 1046.5];
    melody.forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, now);
      const start = now + index * 0.085;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + 0.46);
    });

    [523.25, 659.25, 783.99].forEach((frequency) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency, now);
      const start = now + 0.34;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + 0.95);
    });
  } catch {
    // Si el navegador bloquea el audio, la cartilla igual queda completa.
  }
}

function focusableElements(container: HTMLElement) {
  return [
    ...container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ];
}

function trapTab(event: KeyboardEvent, container: HTMLElement) {
  if (event.key !== "Tab") return;
  const items = focusableElements(container);
  if (items.length === 0) return;

  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Particle = {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  color: string;
};

function ConfettiCanvas({ play }: { play: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!play) return;
    const canvas = canvasRef.current;
    if (!canvas || prefersReducedMotion()) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const colors = ["#ffffff", "#f3f3f3", "#d8d8d8", "#bdbdbd", "#9e9e9e", "#ececec"];
    let width = 0;
    let height = 0;
    const particles: Particle[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    for (let index = 0; index < 84; index += 1) {
      particles.push({
        x: Math.random() * width,
        y: -24 - Math.random() * height * 0.55,
        w: 4 + Math.random() * 5,
        h: 7 + Math.random() * 9,
        vx: -0.7 + Math.random() * 1.4,
        vy: 1.5 + Math.random() * 2.4,
        rot: Math.random() * Math.PI,
        vr: -0.1 + Math.random() * 0.2,
        color: colors[index % colors.length] ?? "#ffffff",
      });
    }

    const started = performance.now();
    let frame = 0;

    const tick = (time: number) => {
      context.clearRect(0, 0, width, height);

      for (const particle of particles) {
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.012;
        particle.rot += particle.vr;

        if (particle.y > height + 24) {
          particle.y = -20;
          particle.x = Math.random() * width;
          particle.vy = 1.5 + Math.random() * 2.2;
        }

        context.save();
        context.translate(particle.x, particle.y);
        context.rotate(particle.rot);
        context.fillStyle = particle.color;
        context.fillRect(-particle.w / 2, -particle.h / 2, particle.w, particle.h);
        context.restore();
      }

      if (time - started < 4200) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    frame = window.requestAnimationFrame(tick);
    window.addEventListener("resize", resize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [play]);

  return <canvas ref={canvasRef} className={styles.confetti} aria-hidden="true" />;
}

export function NetworkingBingo({ slug, bingo, backHref }: Props) {
  const bank = uniqueBank(bingo.squares);
  const squaresById = new Map(bank.map((square) => [square.id, square]));
  const total = cardSize(bank);
  const titleId = useId();
  const editorTitleId = useId();
  const winTitleId = useId();
  const winCopyId = useId();
  const cells = useSyncExternalStore(
    subscribe,
    () => readBoard(slug, bank),
    () => null,
  );
  const completed = cells ? countComplete(cells, squaresById) : 0;
  const boardComplete = Boolean(cells && total > 0 && completed === total);
  const unusedCount = cells
    ? bank.filter((square) => !cells.some((cell) => cell.id === square.id)).length
    : 0;

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");
  const [nameError, setNameError] = useState("");
  const [detailNotice, setDetailNotice] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [celebrationOpen, setCelebrationOpen] = useState(false);
  const [celebrationKey, setCelebrationKey] = useState(0);

  const editorRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const celebrationRef = useRef<HTMLDivElement>(null);

  const activeCell = editingIndex === null ? null : cells?.[editingIndex] ?? null;
  const square = activeCell ? squaresById.get(activeCell.id) ?? null : null;
  const duplicate =
    editingIndex !== null && cells ? hasDuplicateName(cells, editingIndex, name) : false;

  useEffect(() => {
    if (editingIndex === null && !celebrationOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [editingIndex, celebrationOpen]);

  useEffect(() => {
    if (editingIndex === null) return;
    const dialog = editorRef.current;
    nameInputRef.current?.focus();
    if (!dialog) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setEditingIndex(null);
        setNameError("");
        setDetailNotice("");
        window.requestAnimationFrame(() => {
          document
            .querySelector<HTMLButtonElement>(`[data-bingo-cell="${editingIndex}"]`)
            ?.focus();
        });
        return;
      }
      trapTab(event, dialog);
    };

    dialog.addEventListener("keydown", onKeyDown);
    return () => dialog.removeEventListener("keydown", onKeyDown);
  }, [editingIndex]);

  useEffect(() => {
    if (!celebrationOpen) return;
    const dialog = celebrationRef.current;
    dialog?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setCelebrationOpen(false);
        return;
      }
      if (dialog) trapTab(event, dialog);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [celebrationOpen, celebrationKey]);

  function focusCell(index: number) {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(`[data-bingo-cell="${index}"]`)?.focus();
    });
  }

  function closeEditor(index: number | null) {
    setEditingIndex(null);
    setNameError("");
    setDetailNotice("");
    if (index !== null) focusCell(index);
  }

  function openCell(index: number) {
    if (!cells) return;
    const cell = cells[index];
    if (!cell) return;
    const cellSquare = squaresById.get(cell.id);
    setConfirmClear(false);
    setEditingIndex(index);
    setName(cell.name);
    setDetail(cell.detail);
    setNameError("");
    setDetailNotice(
      cleanField(cell.name) && cellSquare?.detailLabel && !cleanField(cell.detail)
        ? DETAIL_NOTICE
        : "",
    );
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingIndex === null) return;

    if (!cells) return;

    const cleanName = cleanField(name);
    const cleanDetail = cleanField(detail);
    if (!cleanName) {
      setNameError("Escribí el nombre de la persona.");
      setDetailNotice("");
      return;
    }

    const next = cells.map((cell, cellIndex) =>
      cellIndex === editingIndex ? { ...cell, name: cleanName, detail: cleanDetail } : cell,
    );
    const previous = countComplete(cells, squaresById);
    const nextCount = countComplete(next, squaresById);
    const justWon = previous < total && nextCount === total;

    if (justWon) {
      playCelebrationSound();
    }

    writeBoard(slug, bank, next);

    const missingDetail = Boolean(square?.detailLabel) && !cleanDetail;
    if (missingDetail) {
      setName(cleanName);
      setDetail(cleanDetail);
      setNameError("");
      setDetailNotice(DETAIL_NOTICE);
      return;
    }

    if (justWon) {
      setCelebrationOpen(true);
      setCelebrationKey((key) => key + 1);
      setEditingIndex(null);
      setNameError("");
      setDetailNotice("");
      return;
    }

    closeEditor(editingIndex);
  }

  function handleClearCell() {
    if (editingIndex === null || !cells) return;
    const index = editingIndex;
    const next = cells.map((cell, cellIndex) =>
      cellIndex === index ? { ...cell, name: "", detail: "" } : cell,
    );
    writeBoard(slug, bank, next);
    setCelebrationOpen(false);
    setName("");
    setDetail("");
    closeEditor(index);
  }

  function handleSwap() {
    if (editingIndex === null || !cells) return;
    const used = new Set(cells.map((cell) => cell.id));
    const unused = bank.filter((item) => !used.has(item.id));
    if (unused.length === 0) return;

    const replacement = unused[Math.floor(Math.random() * unused.length)];
    if (!replacement) return;

    const next = cells.map((cell, cellIndex) =>
      cellIndex === editingIndex ? { id: replacement.id, name: "", detail: "" } : cell,
    );
    writeBoard(slug, bank, next);
    setName("");
    setDetail("");
    setNameError("");
    setDetailNotice("");
    setCelebrationOpen(false);
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
  }

  function handleConfirmClear() {
    if (!cells) return;
    writeBoard(
      slug,
      bank,
      cells.map((cell) => ({ id: cell.id, name: "", detail: "" })),
    );
    setConfirmClear(false);
    setCelebrationOpen(false);
    setEditingIndex(null);
    setNameError("");
    setDetailNotice("");
  }

  function handleReplay() {
    playCelebrationSound();
    setCelebrationOpen(true);
    setCelebrationKey((key) => key + 1);
  }

  const board = (
    <section
      id="bingo-de-networking"
      className={styles.section}
      data-bingo={cells ? "true" : "loading"}
      data-complete={boardComplete ? "true" : "false"}
      aria-labelledby={titleId}
      aria-busy={cells ? undefined : true}
    >
      <div className={styles.intro}>
        <h2 id={titleId} className={styles.heading}>
          {bingo.title}
        </h2>
        <p className={styles.rule}>{bingo.rule}</p>
      </div>

      <div className={styles.toolbar}>
        <p className={styles.count} aria-live="polite">
          {completed} / {total} completadas
        </p>
        {confirmClear ? (
          <div className={styles.clearGroup}>
            <button type="button" className={styles.confirmClear} onClick={handleConfirmClear}>
              Confirmar limpiar
            </button>
            <button
              type="button"
              className={styles.quietButton}
              onClick={() => setConfirmClear(false)}
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button type="button" className={styles.quietButton} onClick={() => setConfirmClear(true)}>
            Limpiar
          </button>
        )}
      </div>

      {boardComplete ? (
        <div className={styles.winBanner} role="status">
          <p className={styles.winTitle}>{WIN_TITLE}</p>
          <p className={styles.winCopy}>{WIN_COPY}</p>
          <button type="button" className={styles.replay} onClick={handleReplay}>
            Repetir celebración
          </button>
        </div>
      ) : null}

      <div className={styles.grid}>
        {cells
          ? cells.map((cell, index) => {
              const item = squaresById.get(cell.id);
              if (!item) return null;
              const complete = isCellComplete(cell, item);
              const partial = !complete && Boolean(cleanField(cell.name));
              const className = [
                styles.cell,
                complete ? styles.cellFilled : "",
                partial ? styles.cellPartial : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <button
                  key={cell.id}
                  type="button"
                  className={className}
                  data-bingo-cell={index}
                  data-square-id={cell.id}
                  data-complete={complete ? "true" : "false"}
                  aria-label={cellLabel(item, cell, complete)}
                  onClick={() => openCell(index)}
                >
                  <span className={styles.prompt}>{item.prompt}</span>
                  {cleanField(cell.name) ? (
                    <span className={styles.filledName}>{cleanField(cell.name)}</span>
                  ) : null}
                  {complete && cleanField(cell.detail) ? (
                    <span className={styles.filledDetail}>{cleanField(cell.detail)}</span>
                  ) : null}
                  {partial ? <span className={styles.missingDetail}>Falta el detalle</span> : null}
                </button>
              );
            })
          : Array.from({ length: total }, (_, index) => (
              <div key={index} className={`${styles.cell} ${styles.placeholder}`} aria-hidden="true" />
            ))}
      </div>

      {editingIndex !== null && square ? (
        <div
          className={styles.backdrop}
          onMouseDown={() => closeEditor(editingIndex)}
        >
          <div
            ref={editorRef}
            className={styles.editor}
            role="dialog"
            aria-modal="true"
            aria-labelledby={editorTitleId}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className={styles.editorHeader}>
              <p className={styles.editorIndex}>
                Casilla {editingIndex + 1} de {total}
              </p>
              <button
                type="button"
                className={styles.quietButton}
                onClick={() => closeEditor(editingIndex)}
              >
                Cerrar
              </button>
            </div>
            <h3 id={editorTitleId} className={styles.editorTitle} aria-live="polite">
              {square.prompt}
            </h3>
            <form className={styles.form} onSubmit={handleSave}>
              <label className={styles.field}>
                <span>Nombre</span>
                <input
                  ref={nameInputRef}
                  className={styles.input}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (nameError) setNameError("");
                  }}
                  autoComplete="off"
                  autoCapitalize="words"
                  enterKeyHint={square.detailLabel ? "next" : "done"}
                  aria-invalid={nameError ? true : undefined}
                />
              </label>
              {square.detailLabel ? (
                <label className={styles.field}>
                  <span>{square.detailLabel}</span>
                  <input
                    className={styles.input}
                    value={detail}
                    onChange={(event) => {
                      setDetail(event.target.value);
                      if (detailNotice) setDetailNotice("");
                    }}
                    autoComplete="off"
                    enterKeyHint="done"
                  />
                </label>
              ) : null}
              {nameError ? (
                <p className={styles.fieldError} role="alert">
                  {nameError}
                </p>
              ) : null}
              {duplicate ? <p className={styles.duplicate}>{DUPLICATE_NAME_NOTICE}</p> : null}
              {detailNotice ? (
                <p className={styles.detailWarning} role="status">
                  {detailNotice}
                </p>
              ) : null}
              <div className={styles.editorActions}>
                <button type="submit" className={styles.saveButton}>
                  Guardar
                </button>
                <button
                  type="button"
                  className={styles.quietButton}
                  onClick={handleSwap}
                  disabled={unusedCount === 0}
                >
                  Cambiar casilla
                </button>
                <button type="button" className={styles.quietButton} onClick={handleClearCell}>
                  Borrar casilla
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {celebrationOpen ? (
        <div
          key={celebrationKey}
          ref={celebrationRef}
          className={styles.celebration}
          role="dialog"
          aria-modal="true"
          aria-labelledby={winTitleId}
          aria-describedby={winCopyId}
          tabIndex={-1}
        >
          <ConfettiCanvas play />
          <div className={styles.celebrationCard}>
            <p className={styles.celebrationCount}>
              {total} / {total}
            </p>
            <h3 id={winTitleId} className={styles.celebrationTitle}>
              {WIN_TITLE}
            </h3>
            <p id={winCopyId} className={styles.celebrationCopy}>
              {WIN_COPY}
            </p>
            <button
              type="button"
              className={styles.celebrationClose}
              onClick={() => setCelebrationOpen(false)}
            >
              Cerrar
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <Link href={backHref} className={styles.back}>
          ← Volver al evento
        </Link>
        {board}
      </div>
    </div>
  );
}
