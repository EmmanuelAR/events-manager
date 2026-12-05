export type EventStatus = "upcoming" | "past";

export type AgendaItem = {
  time?: string;
  title: string;
  note?: string;
};

export type MaterialItem = {
  label: string;
  url: string;
  kind: "file" | "link";
  /** Una línea en Material del evento. Sin esto, el ítem no se lista ahí. */
  description?: string;
};

export type FaqItem = {
  question: string;
  answer: string;
};

export type NetworkingBingoSquare = {
  /** Id estable dentro del banco. La cartilla guarda estos ids. */
  id: string;
  prompt: string;
  /** Si está, la casilla pide este dato además del nombre. Ej. "¿Cuál?" */
  detailLabel?: string;
};

export type NetworkingBingo = {
  title: string;
  rule: string;
  /** Línea corta para la tarjeta en la página del evento. */
  teaser?: string;
  squares: NetworkingBingoSquare[];
};

export type Venue = {
  name: string;
  /** Sigla corta para el hero, por ejemplo CCCN. */
  shortName?: string;
  address: string;
  mapsUrl?: string;
};

export type CommunityEvent = {
  slug: string;
  title: string;
  subtitle?: string;
  status: EventStatus;
  startsAt: string;
  endsAt: string;
  timezone: string;
  venue: Venue;
  cover: string;
  coverAlt: string;
  lumaUrl?: string;
  /** ID Luma (evt-...) para el botón embed de registro */
  lumaEventId?: string;
  /** Grupo de WhatsApp solo de este evento */
  whatsappUrl?: string;
  /** Grupo de WhatsApp de la comunidad en general */
  communityWhatsappUrl?: string;
  /** Hora de entrada, ya formateada. Ej. "12:00 m. d." */
  doorsOpen?: string;
  /** Correo público de consultas. */
  contactEmail?: string;
  /** Clave de Wi-Fi del lugar. Es pública (la red del venue). */
  wifiPassword?: string;
  summary: string;
  /** Quién puede asistir */
  whoCanAttend?: string;
  /** Qué necesitás traer */
  whatToBring?: string[];
  /** Nota de privacidad */
  privacy?: string;
  /** Agradecimientos (sección Importante) */
  acknowledgment?: string;
  agenda: AgendaItem[];
  materials: MaterialItem[];
  faq?: FaqItem[];
  creditsEnabled: boolean;
  /** Invitación a compartir el meetup y etiquetar a los Build Ambassadors */
  shareNote?: boolean;
  /** Cartilla de networking. Si no viene, la sección no se muestra. */
  networkingBingo?: NetworkingBingo;
};

export type CreditsLinks = {
  existing: string;
  new: string;
};
