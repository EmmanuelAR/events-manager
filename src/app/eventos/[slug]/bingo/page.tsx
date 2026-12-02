import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { NetworkingBingo } from "@/components/NetworkingBingo";
import { getAllEvents, getEventBySlug } from "@/lib/events/load";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://eventos-costa-rica.vercel.app";

type PageProps = {
  params: Promise<{ slug: string }>;
};

function hasBingo(event: Awaited<ReturnType<typeof getEventBySlug>>) {
  return Boolean(event?.networkingBingo && event.networkingBingo.squares.length > 0);
}

export async function generateStaticParams() {
  const events = await getAllEvents();
  return events
    .filter((event) => event.networkingBingo && event.networkingBingo.squares.length > 0)
    .map((event) => ({ slug: event.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!hasBingo(event) || !event?.networkingBingo) {
    return { title: "Bingo de Networking" };
  }

  const title = `${event.networkingBingo.title} — ${event.title}`;
  const description = event.networkingBingo.teaser ?? event.networkingBingo.rule;
  const url = `${SITE_URL}/eventos/${slug}/bingo`;

  return {
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "es_CR",
      url,
      siteName: "Eventos Grok Bot & Cursor Costa Rica",
      images: [
        {
          url: event.cover,
          width: 640,
          height: 640,
          alt: event.coverAlt,
        },
      ],
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: [event.cover],
    },
    alternates: {
      canonical: url,
    },
  };
}

export default async function EventBingoPage({ params }: PageProps) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!hasBingo(event) || !event?.networkingBingo) {
    notFound();
  }

  return (
    <NetworkingBingo
      slug={event.slug}
      bingo={event.networkingBingo}
      backHref={`/eventos/${event.slug}`}
    />
  );
}
