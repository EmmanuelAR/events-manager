"use client";

import { useEffect, useSyncExternalStore } from "react";
import Image from "next/image";
import { Button } from "@/components/Button";
import { CreditsClaim } from "@/components/CreditsClaim";
import { EventQr } from "@/components/EventQr";
import { LumaCheckoutButton } from "@/components/LumaCheckoutButton";
import { ShareNote } from "@/components/ShareNote";
import type { Ambassador } from "@/lib/ambassadors/types";
import { formatEventDate, formatEventTimeRange, buildIcs } from "@/lib/events/format";
import type { CommunityEvent } from "@/lib/events/types";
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

export function EventDetailView({ event, eventUrl, ambassadors }: Props) {
  const presenting = useSyncExternalStore(
    subscribeToPresentation,
    presentationFromLocation,
    () => false,
  );

  useEffect(() => {
    if (!presenting) return;

    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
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
            <span>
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
              </span>
            </li>
            <li>
              <span className={styles.factLabel}>{t.place}</span>
              <span>
                {event.venue.name}
                <br />
                <span className={styles.locationMuted}>{event.venue.address}</span>
              </span>
            </li>
          </ul>

          <button
            type="button"
            className={styles.stageToggle}
            onClick={togglePresentation}
            aria-pressed={presenting}
          >
            {presenting ? t.exitPresentation : t.presentationMode}
          </button>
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

        <section className={`${styles.block} ${styles.spanFull}`} id="descripcion">
          <h2 className={styles.heading}>{t.summary}</h2>
          <div className={styles.moduleBody}>
            <p className={styles.summaryText}>{event.summary}</p>
          </div>
        </section>

        {event.lumaUrl ? (
          <section className={`${styles.module} ${styles.spanFull}`}>
            <h2 className={styles.registerTitle}>{t.registration}</h2>
            <div className={styles.moduleBody}>
              <p className={styles.registerCopy}>{t.registrationCopy}</p>
              <div className={styles.actions}>
                {event.lumaEventId ? (
                  <LumaCheckoutButton
                    eventId={event.lumaEventId}
                    eventUrl={event.lumaUrl}
                  />
                ) : (
                  <Button
                    href={event.lumaUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t.requestJoin}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleDownloadIcs}
                >
                  {t.addToCalendar}
                </Button>
              </div>
            </div>
          </section>
        ) : null}

        {event.whoCanAttend ? (
          <section className={styles.block} id="quien-puede-asistir">
            <h2 className={styles.heading}>{t.whoCanAttend}</h2>
            <div className={styles.moduleBody}>
              <p className={styles.sectionText}>{event.whoCanAttend}</p>
            </div>
          </section>
        ) : null}

        {event.whatToBring && event.whatToBring.length > 0 ? (
          <section className={styles.block} id="que-traer">
            <h2 className={styles.heading}>{t.whatToBring}</h2>
            <div className={styles.moduleBody}>
              <ul className={styles.bringList}>
                {event.whatToBring.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        <section
          className={`${styles.block} ${styles.spanFull} ${styles.stageKeep}`}
          id="agenda"
        >
          <h2 className={styles.heading}>{t.agenda}</h2>
          <div className={styles.moduleBody}>
            <ol className={styles.agenda}>
              {event.agenda.map((item, index) => (
                <li
                  key={`${item.time ?? index}-${item.title}`}
                  className={styles.agendaItem}
                >
                  {item.time ? (
                    <span className={styles.agendaTime}>{item.time}</span>
                  ) : (
                    <span className={styles.agendaTime} aria-hidden="true"></span>
                  )}
                  <div>
                    <strong>{item.title}</strong>
                    {item.note ? <p className={styles.noteMuted}>{item.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className={styles.spanFull}>
          <CreditsClaim
            slug={event.slug}
            enabled={event.creditsEnabled}
          />
        </div>

        <section className={styles.block} id="lugar">
          <h2 className={styles.heading}>{t.howToGetThere}</h2>
          <div className={styles.moduleBody}>
            <p>
              <strong>{event.venue.name}</strong>
            </p>
            <p className={styles.locationMuted}>{event.venue.address}</p>
            {event.venue.mapsUrl ? (
              <div className={styles.inlineActions}>
                <Button
                  href={event.venue.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                >
                  {t.openMaps}
                </Button>
              </div>
            ) : null}
          </div>
        </section>

        {event.whatsappUrl || event.communityWhatsappUrl ? (
          <section className={styles.block} id="whatsapp">
            <h2 className={styles.heading}>{t.whatsapp}</h2>
            <div className={styles.moduleBody}>
              <p className={styles.sectionLead}>{t.whatsappLead}</p>
              <div className={styles.whatsappGroups}>
                {event.whatsappUrl ? (
                  <div className={styles.whatsappGroup}>
                    <strong>{t.whatsappEventLabel}</strong>
                    <p className={styles.noteMuted}>{t.whatsappEventHint}</p>
                    <Button
                      href={event.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      variant="secondary"
                    >
                      {t.joinEventGroup}
                    </Button>
                  </div>
                ) : null}
                {event.communityWhatsappUrl ? (
                  <div className={styles.whatsappGroup}>
                    <strong>{t.whatsappCommunityLabel}</strong>
                    <p className={styles.noteMuted}>{t.whatsappCommunityHint}</p>
                    <Button
                      href={event.communityWhatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      variant="secondary"
                    >
                      {t.joinCommunityGroup}
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {event.privacy ? (
          <section className={styles.block} id="privacidad">
            <h2 className={styles.heading}>{t.privacyPhotos}</h2>
            <div className={styles.moduleBody}>
              <p className={styles.sectionText}>{event.privacy}</p>
            </div>
          </section>
        ) : null}

        {event.acknowledgment ? (
          <section className={styles.block} id="importante">
            <h2 className={styles.heading}>{t.acknowledgment}</h2>
            <div className={styles.moduleBody}>
              <p className={styles.sectionText}>{event.acknowledgment}</p>
            </div>
          </section>
        ) : null}

        <section className={styles.block} id="materiales">
          <h2 className={styles.heading}>{t.materials}</h2>
          <div className={styles.moduleBody}>
            {event.materials.length > 0 ? (
              <ul className={styles.materials}>
                {event.materials.map((material) => (
                  <li key={material.url}>
                    <a
                      href={material.url}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.materialLink}
                    >
                      <span>{material.label}</span>
                      <span className={styles.materialKind}>
                        {material.kind === "file" ? t.file : t.link}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.noteMuted}>{t.noMaterials}</p>
            )}
          </div>
        </section>

        {event.faq && event.faq.length > 0 ? (
          <section className={`${styles.block} ${styles.spanFull}`} id="faq">
            <h2 className={styles.heading}>{t.faq}</h2>
            <div className={styles.moduleBody}>
              <div className={styles.faq}>
                {event.faq.map((item) => (
                  <details key={item.question} className={styles.faqItem}>
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        ) : null}
      </div>

      <p className={`${styles.shell} ${styles.stageDisclaimer}`}>
        {t.footerDisclaimer}
      </p>
    </article>
  );
}
