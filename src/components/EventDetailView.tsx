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
import type { MaterialItem } from "@/lib/events/types";
import { localizeEvent, type CommunityEventRecord } from "@/lib/i18n/localizeEvent";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import styles from "@/app/eventos/[slug]/page.module.css";

type Props = {
  event: CommunityEventRecord;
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
  const { locale, t } = useLocale();
  const localized = localizeEvent(event, locale);
  const presenting = useSyncExternalStore(
    subscribeToPresentation,
    presentationFromLocation,
    () => false,
  );
  const accountUrl = grokAccountUrl(localized.materials);
  const hasBring = Boolean(localized.whatToBring && localized.whatToBring.length > 0);
  const showLinks = Boolean(
    localized.whatsappUrl ||
      localized.communityWhatsappUrl ||
      accountUrl ||
      localized.venue.mapsUrl,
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
    const ics = buildIcs(localized);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${localized.slug}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const placeName = localized.venue.shortName
    ? `${localized.venue.name} (${localized.venue.shortName})`
    : localized.venue.name;

  return (
    <article
      className={styles.page}
      data-presentation={presenting ? "true" : undefined}
    >
      <div className={`${styles.shell} ${styles.top}`}>
        <div className={styles.coverCol}>
          <div className={styles.coverWrap}>
            <Image
              src={localized.cover}
              alt={localized.coverAlt}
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
              {localized.status === "upcoming" ? t.upcomingEvent : t.pastEvent}
            </span>
            <span className={styles.communityLine}>{t.ambassadorsEyebrow}</span>
          </p>
          <h1 className={styles.title}>{localized.title}</h1>
          {localized.subtitle ? (
            <p className={styles.subtitle}>{localized.subtitle}</p>
          ) : null}

          <ul className={styles.facts}>
            <li>
              <span className={styles.factLabel}>{t.date}</span>
              <span>
                {formatEventDate(localized.startsAt, locale)}
                <br />
                {formatEventTimeRange(
                  localized.startsAt,
                  localized.endsAt,
                  locale,
                )}
                {localized.doorsOpen ? (
                  <>
                    <br />
                    <span className={styles.locationMuted}>
                      {t.doorsOpenLabel} {localized.doorsOpen}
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
                <span className={styles.locationMuted}>
                  {localized.venue.address}
                </span>
                {localized.venue.mapsUrl ? (
                  <>
                    <br />
                    <a
                      className={`${styles.mapsLink} ${styles.stageHide}`}
                      href={localized.venue.mapsUrl}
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

          <div className={styles.heroActions}>
            {localized.lumaUrl ? (
              <div className={styles.stageHide}>
                {localized.lumaEventId ? (
                  <LumaCheckoutButton
                    eventId={localized.lumaEventId}
                    eventUrl={localized.lumaUrl}
                  />
                ) : (
                  <Button
                    href={localized.lumaUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t.requestJoin}
                  </Button>
                )}
              </div>
            ) : null}
            <div className={styles.stageHide}>
              <Button
                type="button"
                variant="secondary"
                onClick={handleDownloadIcs}
              >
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
        {localized.shareNote && ambassadors.length > 0 ? (
          <div className={`${styles.spanFull} ${styles.shareNoteHost}`}>
            <ShareNote ambassadors={ambassadors} />
          </div>
        ) : null}

        <div
          className={`${styles.split} ${styles.spanFull} ${styles.stageKeep}`}
          data-single={hasBring ? undefined : "true"}
        >
          {hasBring ? (
            <section
              className={`${styles.block} ${styles.stageHide}`}
              id="que-traer"
            >
              <h2 className={styles.heading}>{t.whatToBring}</h2>
              <ul className={styles.bringList}>
                {localized.whatToBring?.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section
            className={`${styles.block} ${styles.stageKeep}`}
            id="agenda"
          >
            <h2 className={styles.heading}>{t.agenda}</h2>
            <ol className={styles.agenda}>
              {localized.agenda.map((item, index) => (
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
                    {item.note ? (
                      <p className={styles.noteMuted}>{item.note}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className={styles.spanFull}>
          <CreditsClaim
            slug={localized.slug}
            enabled={localized.creditsEnabled}
          />
        </div>

        {showLinks ? (
          <section className={`${styles.block} ${styles.spanFull}`} id="links">
            <h2 className={styles.heading}>{t.usefulLinks}</h2>
            <div className={styles.actions}>
              {localized.whatsappUrl ? (
                <Button
                  href={localized.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  variant="secondary"
                >
                  {t.eventWhatsapp}
                </Button>
              ) : null}
              {localized.communityWhatsappUrl ? (
                <Button
                  href={localized.communityWhatsappUrl}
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
              {localized.venue.mapsUrl ? (
                <Button
                  href={localized.venue.mapsUrl}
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
          {localized.acknowledgment ? (
            <p className={styles.thanks}>{localized.acknowledgment}</p>
          ) : null}

          {localized.faq && localized.faq.length > 0 ? (
            <section className={styles.block} id="faq">
              <h2 className={styles.heading}>{t.faq}</h2>
              <div className={styles.faq}>
                {localized.faq.map((item) => (
                  <details key={item.question} className={styles.faqItem}>
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          {localized.contactEmail ? (
            <p className={styles.finePrint}>
              {t.contactLabel}{" "}
              <a href={`mailto:${localized.contactEmail}`}>
                {localized.contactEmail}
              </a>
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
