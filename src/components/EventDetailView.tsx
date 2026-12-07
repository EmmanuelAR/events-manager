"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import { Button } from "@/components/Button";
import { CreditsClaim } from "@/components/CreditsClaim";
import { EventQr } from "@/components/EventQr";
import { LumaCheckoutButton } from "@/components/LumaCheckoutButton";
import { ShareNote } from "@/components/ShareNote";
import type { Ambassador } from "@/lib/ambassadors/types";
import { formatEventDate, formatEventTimeRange, buildIcs } from "@/lib/events/format";
import type { CommunityEvent, MaterialItem } from "@/lib/events/types";
import { t } from "@/lib/i18n/dictionary";
import styles from "@/app/eventos/[slug]/page.module.css";

type Props = {
  event: CommunityEvent;
  eventUrl: string;
  ambassadors: Ambassador[];
};

const PRESENTATION_EVENT = "events-presentation-change";

function presentationFromLocation() {
  return new URLSearchParams(window.location.search).get("presentacion") === "1";
}

function subscribeToPresentation(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(PRESENTATION_EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(PRESENTATION_EVENT, callback);
  };
}

function setPresentationQuery(active: boolean) {
  const url = new URL(window.location.href);
  if (active) {
    url.searchParams.set("presentacion", "1");
  } else {
    url.searchParams.delete("presentacion");
  }
  window.history.replaceState(null, "", url);
  window.dispatchEvent(new Event(PRESENTATION_EVENT));
}

function bringNodes(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /https?:\/\/[^\s)]+/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const url = match[0];
    nodes.push(
      <a key={`${url}-${match.index}`} href={url} target="_blank" rel="noreferrer">
        {url.replace(/^https?:\/\//, "")}
      </a>,
    );
    last = match.index + url.length;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function grokAccountUrl(materials: MaterialItem[]): string | undefined {
  return materials.find((item) => {
    try {
      return new URL(item.url).hostname.replace(/^www\./, "") === "grok.com";
    } catch {
      return false;
    }
  })?.url;
}

export function EventDetailView({ event, eventUrl, ambassadors }: Props) {
  const presenting = useSyncExternalStore(
    subscribeToPresentation,
    presentationFromLocation,
    () => false,
  );
  const accountUrl = grokAccountUrl(event.materials);
  const sessionMaterials = event.materials.filter((item) =>
    Boolean(item.description?.trim()),
  );
  const wifiPassword = event.wifiPassword?.trim();
  const hasBring = Boolean(event.whatToBring && event.whatToBring.length > 0);
  const showLinks = Boolean(
    event.whatsappUrl ||
      event.communityWhatsappUrl ||
      accountUrl ||
      event.venue.mapsUrl,
  );

  useEffect(() => {
    if (!presenting) return;

    function onKey(keyEvent: KeyboardEvent) {
      if (keyEvent.key !== "Escape") return;
      setPresentationQuery(false);
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presenting]);

  function togglePresentation() {
    const next = !presenting;
    setPresentationQuery(next);
    if (next) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function handleDownloadIcs() {
    const ics = buildIcs(event);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${event.slug}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const placeName = event.venue.shortName
    ? `${event.venue.name} (${event.venue.shortName})`
    : event.venue.name;

  return (
    <article
      className={styles.page}
      data-presentation={presenting ? "true" : undefined}
    >
      <div className={`${styles.shell} ${styles.top}`}>
        <div className={styles.coverCol}>
          <div className={styles.coverWrap}>
            <Image
              src={event.cover}
              alt={event.coverAlt}
              width={640}
              height={640}
              className={styles.cover}
              priority
            />
          </div>
        </div>

        <div className={styles.infoCol}>
          <p className={styles.eyebrow}>
            <span
              className={
                event.status === "past" ? styles.statusBadge : undefined
              }
            >
              {event.status === "upcoming" ? t.upcomingEvent : t.pastEvent}
            </span>
            <span className={styles.communityLine}>{t.ambassadorsEyebrow}</span>
          </p>
          <h1 className={styles.title}>{event.title}</h1>
          {event.subtitle ? (
            <p className={styles.subtitle}>{event.subtitle}</p>
          ) : null}

          <ul className={styles.facts}>
            <li>
              <span className={styles.factLabel}>{t.date}</span>
              <span>
                {formatEventDate(event.startsAt)}
                <br />
                {formatEventTimeRange(event.startsAt, event.endsAt)}
                {event.doorsOpen ? (
                  <>
                    <br />
                    <span className={styles.locationMuted}>
                      {t.doorsOpenLabel} {event.doorsOpen}
                    </span>
                  </>
                ) : null}
              </span>
            </li>
            <li>
              <span className={styles.factLabel}>{t.place}</span>
              <span>
                {placeName}
                <br />
                <span className={styles.locationMuted}>{event.venue.address}</span>
                {event.venue.mapsUrl ? (
                  <>
                    <br />
                    <a
                      className={`${styles.mapsLink} ${styles.stageHide}`}
                      href={event.venue.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t.openMaps}
                    </a>
                  </>
                ) : null}
              </span>
            </li>
          </ul>

          {sessionMaterials.length > 0 || wifiPassword ? (
            <section
              className={`${styles.block} ${styles.sessionMaterials} ${styles.stageHide}`}
              id="material"
              aria-labelledby="material-heading"
            >
              <h2 className={styles.heading} id="material-heading">
                {t.materials}
              </h2>
              <ul className={styles.materials}>
                {sessionMaterials.map((item) => (
                  <li key={item.url}>
                    <a
                      className={styles.materialLink}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span className={styles.materialCopy}>
                        <span className={styles.materialLabel}>{item.label}</span>
                        <span className={styles.materialDesc}>{item.description}</span>
                      </span>
                      <span className={styles.materialGo} aria-hidden="true">
                        →
                      </span>
                    </a>
                  </li>
                ))}
                {wifiPassword ? (
                  <li>
                    <div className={styles.wifiRow}>
                      <span className={styles.materialCopy}>
                        <span className={styles.materialLabel}>{t.wifiPlace}</span>
                        <code className={styles.wifiKey}>
                          {t.wifiKeyPrefix} {wifiPassword}
                        </code>
                      </span>
                    </div>
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          <div className={styles.heroActions}>
            {event.status === "upcoming" && event.lumaUrl ? (
              <div className={styles.stageHide}>
                {event.lumaEventId ? (
                  <LumaCheckoutButton
                    eventId={event.lumaEventId}
                    eventUrl={event.lumaUrl}
                  />
                ) : (
                  <Button href={event.lumaUrl} target="_blank" rel="noreferrer">
                    {t.requestJoin}
                  </Button>
                )}
              </div>
            ) : null}
            <div className={styles.stageHide}>
              <Button type="button" variant="secondary" onClick={handleDownloadIcs}>
                {t.addToCalendar}
              </Button>
            </div>
            <button
              type="button"
              className={styles.stageToggle}
              onClick={togglePresentation}
              aria-pressed={presenting}
            >
              {presenting ? t.exitPresentation : t.presentationMode}
            </button>
          </div>
        </div>

        <div className={styles.qrCol}>
          <EventQr
            url={eventUrl}
            caption={t.scanToEnter}
            alt={t.eventQrAlt}
            prominent={presenting}
          />
        </div>
      </div>

      <div className={`${styles.shell} ${styles.body}`}>
        {event.shareNote && ambassadors.length > 0 ? (
          <div className={`${styles.spanFull} ${styles.shareNoteHost}`}>
            <ShareNote ambassadors={ambassadors} />
          </div>
        ) : null}

        <div
          className={`${styles.split} ${styles.spanFull} ${styles.stageKeep}`}
          data-single={hasBring ? undefined : "true"}
        >
          {hasBring ? (
            <section className={`${styles.block} ${styles.stageHide}`} id="que-traer">
              <h2 className={styles.heading}>{t.whatToBring}</h2>
              <ul className={styles.bringList}>
                {event.whatToBring?.map((item) => (
                  <li key={item}>{bringNodes(item)}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className={`${styles.block} ${styles.stageKeep}`} id="agenda">
            <h2 className={styles.heading}>{t.agenda}</h2>
            <ol className={styles.agenda}>
              {event.agenda.map((item, index) => (
                <li
                  key={`${item.time ?? index}-${item.title}`}
                  className={styles.agendaItem}
                >
                  <span
                    className={styles.agendaTime}
                    data-empty={item.time ? undefined : "true"}
                  >
                    {item.time ?? ""}
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    {item.note ? <p className={styles.noteMuted}>{item.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className={styles.spanFull}>
          <CreditsClaim slug={event.slug} enabled={event.creditsEnabled} />
        </div>

        {event.networkingBingo &&
        event.networkingBingo.squares.length > 0 &&
        !presenting ? (
          <div className={`${styles.spanFull} ${styles.stageHide}`}>
            <section className={styles.block} id="bingo-de-networking" data-bingo-card="true">
              <h2 className={styles.heading}>{event.networkingBingo.title}</h2>
              <p className={styles.sectionLead}>
                {event.networkingBingo.teaser ??
                  "Jugá desde el celular durante el café y networking"}
              </p>
              <div className={styles.actions}>
                <Button href={`/eventos/${event.slug}/bingo`}>
                  Abrir Bingo de Networking
                </Button>
              </div>
            </section>
          </div>
        ) : null}

        {showLinks ? (
          <section className={`${styles.block} ${styles.spanFull}`} id="links">
            <h2 className={styles.heading}>{t.usefulLinks}</h2>
            <div className={styles.actions}>
              {event.whatsappUrl ? (
                <Button
                  href={event.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                >
                  {t.eventWhatsapp}
                </Button>
              ) : null}
              {event.communityWhatsappUrl ? (
                <Button
                  href={event.communityWhatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                >
                  {t.communityWhatsapp}
                </Button>
              ) : null}
              {accountUrl ? (
                <Button
                  href={accountUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                >
                  {t.createGrokAccount}
                </Button>
              ) : null}
              {event.venue.mapsUrl ? (
                <Button
                  href={event.venue.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                >
                  {t.openMaps}
                </Button>
              ) : null}
            </div>
          </section>
        ) : null}

        <div className={`${styles.close} ${styles.spanFull}`}>
          {event.acknowledgment ? (
            <p className={styles.thanks}>{event.acknowledgment}</p>
          ) : null}

          {event.faq && event.faq.length > 0 ? (
            <section className={styles.block} id="faq">
              <h2 className={styles.heading}>{t.faq}</h2>
              <div className={styles.faq}>
                {event.faq.map((item) => (
                  <details key={item.question} className={styles.faqItem}>
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          {event.contactEmail ? (
            <p className={styles.finePrint}>
              {t.contactLabel}{" "}
              <a href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>
            </p>
          ) : null}
        </div>
      </div>

      <p className={`${styles.shell} ${styles.stageDisclaimer}`}>
        {t.footerDisclaimer}
      </p>
    </article>
  );
}
