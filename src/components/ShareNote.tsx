"use client";

import Image from "next/image";
import { shareSocials } from "@/lib/ambassadors/social";
import type { Ambassador } from "@/lib/ambassadors/types";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import styles from "./ShareNote.module.css";

type Props = {
  ambassadors: Ambassador[];
};

export function ShareNote({ ambassadors }: Props) {
  const { t } = useLocale();
  const people = ambassadors
    .map((person) => ({
      ...person,
      socials: shareSocials(person.socials),
    }))
    .filter((person) => person.socials.length > 0);

  if (people.length === 0) return null;

  return (
    <section className={styles.note} aria-labelledby="share-note-title">
      <div className={styles.copy}>
        <p className={styles.eyebrow}>{t.shareNoteEyebrow}</p>
        <h2 id="share-note-title" className={styles.title}>
          {t.shareNoteTitle}
        </h2>
        <p className={styles.body}>{t.shareNoteBody}</p>
        <p className={styles.role}>{t.shareNoteRole}</p>
      </div>

      <ul className={styles.people}>
        {people.map((person) => (
          <li key={person.slug} className={styles.person}>
            {person.photo ? (
              <Image
                src={person.photo}
                alt=""
                width={96}
                height={96}
                className={styles.photo}
              />
            ) : null}
            <div className={styles.personBody}>
              <p className={styles.name}>{person.name}</p>
              <div className={styles.links}>
                {person.socials.map((social) => (
                  <a
                    key={social.url}
                    href={social.url}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.link}
                    aria-label={
                      social.handle
                        ? `${person.name}, ${social.label} ${social.handle}`
                        : `${person.name}, ${social.label}`
                    }
                  >
                    {social.handle
                      ? `${social.label} ${social.handle}`
                      : social.label}
                  </a>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
