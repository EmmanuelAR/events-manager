"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import QRCode from "qrcode";
import { t } from "@/lib/i18n/dictionary";
import {
  backClearsLinks,
  claimNavReducer,
  creditLinkKind,
  initialClaimNav,
  type ClaimNavAction,
} from "@/lib/events/credits-claim-flow";
import { Button } from "./Button";
import styles from "./CreditsClaim.module.css";

type Props = {
  slug: string;
  enabled: boolean;
};

type Links = { existing: string; new: string };

const UNIFY_URL = "https://cursor.com/unify";
const GROK_BOT_URL = "https://x.ai/bot";
const WIDE_QUERY = "(min-width: 720px)";

function useMinWidth(query: string) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
}

function AttemptError({
  error,
  retryAfter,
}: {
  error: string;
  retryAfter: number | null;
}) {
  if (!error) return null;

  return (
    <p className={styles.error} role="alert">
      {error}
      {retryAfter !== null && retryAfter > 0 ? (
        <span className={styles.retryTimer}>
          {" "}
          ({Math.ceil(retryAfter / 60)} min)
        </span>
      ) : null}
    </p>
  );
}

function UnifyLink() {
  return (
    <a
      className={styles.inlineLink}
      href={UNIFY_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      {t.unifyHostLabel}
    </a>
  );
}

function ChoiceButton({
  title,
  description,
  onClick,
}: {
  title: string;
  description?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.choiceCard} onClick={onClick}>
      <span className={styles.cardTitle}>{title}</span>
      {description ? <span className={styles.cardDesc}>{description}</span> : null}
    </button>
  );
}

function Troubleshooting() {
  return (
    <aside className={styles.troubleshoot} aria-label={t.troubleshootTitle}>
      <p className={styles.troubleshootTitle}>{t.troubleshootTitle}</p>
      <ul className={styles.troubleshootList}>
        <li>{t.troubleshootPersonal}</li>
        <li>{t.troubleshootBrowser}</li>
        <li>
          {t.troubleshootDownload}{" "}
          <a
            className={styles.inlineLink}
            href={GROK_BOT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            x.ai/bot
          </a>
          .
        </li>
        <li>{t.troubleshootUpgrade}</li>
        <li>{t.troubleshootZero}</li>
        <li>{t.troubleshootCard}</li>
      </ul>
    </aside>
  );
}

export function CreditsClaim({ slug, enabled }: Props) {
  const [flow, dispatch] = useReducer(claimNavReducer, initialClaimNav);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [links, setLinks] = useState<Links | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [retryAfter, setRetryAfter] = useState<number | null>(null);

  const copyTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const liveRegionRef = useRef<HTMLDivElement>(null);
  const isWide = useMinWidth(WIDE_QUERY);
  const qrVisible = showQr || isWide;
  const blocked = retryAfter !== null && retryAfter > 0;

  const step = flow.step;
  const audience = flow.path;
  const activeLink =
    links && audience ? links[creditLinkKind(audience)] : "";

  useEffect(() => {
    if (!activeLink || !qrVisible) {
      return;
    }

    let cancelled = false;

    QRCode.toDataURL(activeLink, {
      width: 280,
      margin: 1,
      color: { dark: "#0A0A0A", light: "#FAFAFA" },
    }).then((dataUrl) => {
      if (!cancelled) {
        setQrDataUrl(dataUrl);
      }
    });

    return () => {
      cancelled = true;
      setQrDataUrl("");
    };
  }, [activeLink, qrVisible]);

  useEffect(() => {
    if (retryAfter === null || retryAfter <= 0) return;

    const interval = setInterval(() => {
      setRetryAfter((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
    }, 1000);

    return () => clearInterval(interval);
  }, [retryAfter]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const clearRedeem = useCallback(() => {
    setLinks(null);
    setShowQr(false);
    setQrDataUrl("");
    setCopied(false);
    dispatch({ type: "reset-unlock" });
  }, []);

  const choose = useCallback(
    (type: ClaimNavAction["type"]) => {
      if (!links) return;
      setError("");
      setShowQr(false);
      setQrDataUrl("");
      setCopied(false);
      dispatch({ type });
    },
    [links],
  );

  const switchToNew = useCallback(() => {
    if (!links || audience !== "paid") return;
    setError("");
    setShowQr(false);
    setQrDataUrl("");
    setCopied(false);
    dispatch({ type: "switch-to-new" });
  }, [audience, links]);

  const handleCopy = useCallback(async () => {
    if (!activeLink) return;

    try {
      await navigator.clipboard.writeText(activeLink);
      setCopied(true);
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // El navegador no dejó copiar. El link sigue visible para copiarlo a mano.
    }
  }, [activeLink]);

  if (!enabled) {
    return null;
  }

  function applyRateLimit(response: Response) {
    const retryHeader = response.headers.get("Retry-After");
    const seconds = retryHeader ? parseInt(retryHeader, 10) : 600;
    setRetryAfter(Number.isFinite(seconds) ? seconds : 600);
    setError(t.tooManyAttempts);
  }

  async function onVerify(event: React.FormEvent) {
    event.preventDefault();
    if (blocked) return;

    setError("");
    setLoading(true);
    clearRedeem();

    try {
      const response = await fetch("/api/verify-attendee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, email }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (response.status === 429) {
        applyRateLimit(response);
        return;
      }

      if (response.status === 503) {
        setError(t.creditsUnavailable);
        return;
      }

      if (!response.ok || data.ok !== true) {
        setError(data.error ?? t.validateError);
        return;
      }

      dispatch({ type: "verified-email" });
    } catch {
      setError(t.validateError);
    } finally {
      setLoading(false);
    }
  }

  async function onUnlock(event: React.FormEvent) {
    event.preventDefault();
    if (blocked) return;

    setError("");
    setLoading(true);
    clearRedeem();

    try {
      const response = await fetch("/api/credits/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, email, code }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        links?: Partial<Links>;
      };

      if (response.status === 429) {
        applyRateLimit(response);
        return;
      }

      if (response.status === 503) {
        setError(t.creditsUnavailable);
        return;
      }

      if (
        !response.ok ||
        data.ok !== true ||
        !data.links?.existing ||
        !data.links.new
      ) {
        setError(data.error ?? t.factorsRejected);
        return;
      }

      setLinks({ existing: data.links.existing, new: data.links.new });
      dispatch({ type: "unlocked" });
    } catch {
      setError(t.validateError);
    } finally {
      setLoading(false);
    }
  }

  function goBack() {
    setError("");
    if (backClearsLinks(flow)) {
      setLinks(null);
      setShowQr(false);
      setQrDataUrl("");
      setCopied(false);
    } else if (step === 4) {
      setShowQr(false);
      setQrDataUrl("");
      setCopied(false);
    }
    dispatch({ type: "back" });
  }

  const totalSteps = 4;

  return (
    <section className={styles.section} id="creditos" aria-labelledby="credits-heading">
      <header className={styles.header}>
        <h2 id="credits-heading" className={styles.heading}>
          {t.claimCredits}
        </h2>
        <p className={styles.lead}>{t.claimCreditsLead}</p>
      </header>

      <div
        className={styles.progress}
        role="progressbar"
        aria-valuenow={step}
        aria-valuemin={1}
        aria-valuemax={totalSteps}
      >
        <div className={styles.progressTrack}>
          <div
            className={styles.progressFill}
            style={{ width: `${(step / totalSteps) * 100}%` }}
          />
        </div>
        <p className={styles.progressLabel}>
          {t.creditsStep} {step} {t.creditsStepOf} {totalSteps}
        </p>
      </div>

      {step === 1 && (
        <form className={styles.stepContent} onSubmit={onVerify} aria-busy={loading}>
          <label className={styles.label} htmlFor="luma-email">
            {t.lumaEmail}
          </label>
          <p className={styles.hint}>{t.lumaEmailHint}</p>
          <input
            id="luma-email"
            name="email"
            className={styles.input}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t.lumaEmailPlaceholder}
            required
            aria-invalid={error ? true : undefined}
            disabled={loading || blocked}
          />
          <AttemptError error={error} retryAfter={retryAfter} />
          <Button type="submit" disabled={loading || !email.trim() || blocked}>
            {loading ? t.verifying : t.verify}
          </Button>
        </form>
      )}

      {step === 2 && (
        <form className={styles.stepContent} onSubmit={onUnlock} aria-busy={loading}>
          <p className={styles.hint}>{t.emailConfirmed}</p>
          <label className={styles.label} htmlFor="credits-code">
            {t.eventCode}
          </label>
          <p className={styles.hint}>{t.eventCodeHint}</p>
          <input
            id="credits-code"
            name="code"
            className={styles.input}
            type="password"
            autoComplete="off"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder={t.codePlaceholder}
            required
            aria-invalid={error ? true : undefined}
            disabled={loading || blocked}
          />
          <AttemptError error={error} retryAfter={retryAfter} />
          <Button type="submit" disabled={loading || !code.trim() || blocked}>
            {loading ? t.validating : t.continueCode}
          </Button>
          <Button type="button" variant="ghost" onClick={goBack}>
            {t.backToEmail}
          </Button>
        </form>
      )}

      {step === 3 && links && flow.choiceScreen === "main" && (
        <div className={styles.stepContent}>
          <p className={styles.choiceTitle} id="credits-choice-title">
            {t.chooseAccountType}
          </p>
          <div className={styles.cardGrid} role="group" aria-labelledby="credits-choice-title">
            <ChoiceButton
              title={t.accountNewTitle}
              description={t.accountNewDesc}
              onClick={() => choose("choose-new")}
            />
            <ChoiceButton
              title={t.accountFreeTitle}
              description={t.accountFreeDesc}
              onClick={() => choose("choose-free")}
            />
            <ChoiceButton
              title={t.accountPaidTitle}
              description={t.accountPaidDesc}
              onClick={() => choose("choose-paid")}
            />
          </div>
          <Button type="button" variant="ghost" onClick={goBack}>
            {t.backToCode}
          </Button>
        </div>
      )}

      {step === 3 && links && flow.choiceScreen === "free-date" && (
        <div className={styles.stepContent}>
          <p className={styles.choiceTitle} id="credits-date-title">
            {t.freeDateTitle}
          </p>
          <div className={styles.cardGridTwo} role="group" aria-labelledby="credits-date-title">
            <ChoiceButton
              title={t.freeDateNoTitle}
              onClick={() => choose("free-no")}
            />
            <ChoiceButton
              title={t.freeDateYesTitle}
              onClick={() => choose("free-yes")}
            />
          </div>
          <Button type="button" variant="ghost" onClick={goBack}>
            {t.backToOptions}
          </Button>
        </div>
      )}

      {step === 4 && audience && links && (
        <div className={styles.stepContent}>
          {audience === "new" ? (
            <div className={styles.instructions}>
              <h3 className={styles.instructionsTitle}>{t.newUserTitle}</h3>
              <p className={styles.value}>{t.newUserValue}</p>
              <p className={styles.requirement}>{t.newUserReq}</p>
              <ol className={styles.steps}>
                <li>{t.newUserStep1}</li>
                <li>{t.newUserStep2}</li>
                <li>{t.newUserStep3}</li>
              </ol>
              <p className={styles.note}>{t.newUserNote}</p>
            </div>
          ) : null}

          {audience === "free-unsure" ? (
            <div className={styles.instructions}>
              <h3 className={styles.instructionsTitle}>{t.newUserTitle}</h3>
              <p className={styles.value}>{t.newUserValue}</p>
              <p className={styles.requirement}>{t.freeUnsureLead}</p>
            </div>
          ) : null}

          {audience === "free-before" ? (
            <div className={styles.instructions}>
              <h3 className={styles.instructionsTitle}>{t.beforeClaimTitle}</h3>
              <p className={styles.value}>{t.newUserValue}</p>
              <ol className={styles.steps}>
                <li>
                  {t.unifyStepLead} <UnifyLink />.
                </li>
                <li>
                  {t.claimFreeMonthStep}
                  <span className={styles.stepHint}>{t.claimFreeMonthHint}</span>
                </li>
              </ol>
            </div>
          ) : null}

          {audience === "paid" ? (
            <div className={styles.instructions}>
              <h3 className={styles.instructionsTitle}>{t.existingUserTitle}</h3>
              <p className={styles.value}>{t.existingUserValue}</p>
              <p className={styles.requirement}>{t.existingUserNote}</p>
              <p className={styles.requirement}>{t.existingUserLead}</p>
            </div>
          ) : null}

          {audience === "free-unsure" ? (
            <p className={styles.discreetNote}>
              {t.unifyIfAsked} <UnifyLink />.
            </p>
          ) : null}

          {audience === "paid" ? (
            <div className={styles.discreetActions}>
              <p className={styles.discreetNote}>{t.paidLateNote}</p>
              <button type="button" className={styles.switchLink} onClick={switchToNew}>
                {t.switchToNewLink}
              </button>
            </div>
          ) : null}

          <div className={styles.linkActions}>
            <Button
              href={activeLink}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.primaryAction}
            >
              {audience === "paid" ? t.goToLink : t.claimFreeMonthStep}
            </Button>
            <Button type="button" variant="secondary" onClick={handleCopy}>
              {copied ? t.linkCopied : t.copyLink}
            </Button>
          </div>

          <div
            ref={liveRegionRef}
            aria-live="polite"
            aria-atomic="true"
            className={styles.srOnly}
          >
            {copied ? t.linkCopied : ""}
          </div>

          <div className={styles.qrSection}>
            <button
              type="button"
              className={styles.qrToggle}
              onClick={() => setShowQr(!showQr)}
              aria-expanded={showQr}
            >
              {showQr ? t.hideQr : t.showQr}
            </button>

            {qrVisible && (
              <div className={styles.qrContainer}>
                {qrDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrl}
                    alt={t.qrAlt}
                    className={styles.qr}
                    width={200}
                    height={200}
                  />
                ) : (
                  <p className={styles.muted}>{t.generatingQr}</p>
                )}
              </div>
            )}
          </div>

          <Troubleshooting />

          <Button type="button" variant="ghost" onClick={goBack}>
            {audience === "free-unsure" || audience === "free-before"
              ? t.backToDate
              : t.backToChoice}
          </Button>
        </div>
      )}

      {step === 4 && (
        <footer className={styles.footer}>
          <p>{t.creditsFooterLimited}</p>
          <p>{t.creditsFooterTerms}</p>
          <p>{t.creditsFooterPrivacy}</p>
        </footer>
      )}
    </section>
  );
}
