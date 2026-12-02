# Eventos Grok Bot & Cursor Costa Rica

Site liviano de eventos de Grok Bot y Cursor para la comunidad en Costa Rica.
Part of the SpaceXSI Community. Contenido en JSON, sin panel admin: los embajadores editan en código.

## Ver en local

```bash
cp .env.example .env.local
npm install
npm run dev
```

Abrí [http://localhost:3000](http://localhost:3000).

En `.env.local` poné el código del día y los 2 links de créditos del evento.
Esos valores **no** van en el JSON público.

## Variables de entorno

- `NEXT_PUBLIC_SITE_URL`: URL pública del sitio (canonical, OG, sitemap). Fallback: `https://eventos-costa-rica.vercel.app`
- `CREDITS_<SLUG>_CODE/LINK_EXISTING/LINK_NEW`: códigos y links de créditos por evento. El slug va en el nombre de la variable (`mi-evento` → `CREDITS_MI_EVENTO_LINK_NEW`).
- `LUMA_GOING_EMAILS`: correos Going de Luma, separados por coma o salto de línea, o un JSON por slug `{"tu-slug":["persona@example.com"]}`. Solo servidor.
- `LUMA_GOING_EMAIL_HASHES`: misma forma, con SHA-256 en hex minúsculas, si no querés guardar correos en claro.
- `data/luma-going.hashes`: archivo opcional de servidor, un hash por línea. Está en `.gitignore` y no se importa en el cliente.
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`: rate limiting persistente (opcional; sin ellos se usa memoria)
- Alternativamente, `KV_REST_API_URL` / `KV_REST_API_TOKEN` si usás Vercel KV

Si no hay lista Going configurada, `POST /api/verify-attendee` no entrega links.

## Confirmar asistentes de Luma

La sección Reclamar créditos pide el correo con el que la persona se registró en Luma. El servidor lo compara con la lista Going y, si coincide, devuelve los links. Esos links no van en el HTML ni en el bundle.

Para armar la variable desde el CSV exportado de Luma:

```bash
node scripts/luma-going.mjs invitados.csv --slug tu-slug
```

El script deja solo `approval_status` approved, normaliza el correo (`trim` + minúsculas), quita duplicados y no usa dependencias. Pegá una sola variable en Vercel. No subas el CSV, los correos ni los hashes al repositorio.

## Agregar un evento

1. Copiá `content/events/grok-bot-meetup-san-jose.json` a un archivo nuevo, p. ej. `mi-evento.json`.
2. Cambiá `slug`, fechas, venue, cover, agenda, materiales, FAQ, etc.
3. El estado `past`/`upcoming` se deriva automáticamente de la fecha del evento.
4. Si el evento tiene créditos, agregá en `.env.local`:

```bash
CREDITS_<SLUG_EN_MAYUSCULAS>_CODE=...
CREDITS_<SLUG_EN_MAYUSCULAS>_LINK_EXISTING=...
CREDITS_<SLUG_EN_MAYUSCULAS>_LINK_NEW=...
```

Ejemplo: slug `grok-bot-meetup-san-jose` → `CREDITS_GROK_BOT_MEETUP_SAN_JOSE_CODE`.

El meetup de San José antes usaba el slug `grok-bot-101`. Si las variables nuevas no están definidas, el servidor lee `CREDITS_GROK_BOT_101_CODE`, `CREDITS_GROK_BOT_101_LINK_EXISTING` y `CREDITS_GROK_BOT_101_LINK_NEW`. Esas son las que están en Vercel. No hace falta renombrarlas ni copiar los valores al repositorio. Las rutas `/eventos/grok-bot-101` y `/eventos/grok-bot-101/bingo` (también con prefijo `/en`) redirigen con 308 a `/eventos/grok-bot-meetup-san-jose` y `/bingo`.

5. Covers recomendados: `/public/assets/imagenes/luma-covers/`.

## Estructura

- `content/events/`: datos de cada evento
- `content/ambassadors/`: datos de cada embajador
- `src/app/`: rutas (home, detalle, API de créditos, sitemap, robots)
- `src/components/`: UI (Header, Footer, Hero, EventList, CreditsClaim, etc.)
- `public/assets/`: logos, fuentes Universal Sans, covers, stickers

## Idioma

El sitio es solo español (Costa Rica, voseo). No hay selector de idioma.
`/en/...` y `?lang=en` redirigen a la misma ruta en español.
No agregues un bloque `en` en los JSON.

## Branding y copy

- Decí **Grok Bot**, **Cursor**, **SpaceXSI Community**
- Título de rol: **Build Ambassador in the SpaceXSI Community**
- Mantené **Build Ambassadors in the SpaceXSI Community** y **part of the SpaceXSI Community**
- No uses SpaceX, SpaceXAI, ni "oficial"
- Footer: evento comunitario independiente, sin fines de lucro

## Scripts

- `npm run dev`: desarrollo
- `npm run build`: build de producción
- `npm run start`: servir build
