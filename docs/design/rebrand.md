# Rebrand design brief (source of truth)

The owner delivered a full visual redesign (Dec 2026). Reference PNGs: `design/rebrand/desktop/*.png` (Landing, Chat, Calendario, Análisis de actividad, Perfil y conexiones) and `design/rebrand/mobile/*.png` (1 Bienvenida y conexión, 2 Chat, 3 Chat revisar dictado, 4 Instalar en iPhone, 5 Calendario, 6 Análisis, 7 Perfil). This brief describes the screens in words; when in doubt, follow the PNG.

The logo is the green athlete mark already in the repo: `public/img/logo-user.png` (and `logo-user-dark.png` for dark mode). Designs still show a blue logo: **never use it**. Brand mark = the green logo inside a rounded square (green tile with the white wave) or the logo file directly. PWA icons (`public/img/logo_192.png`, `logo_512.png`, manifest) must use the green mark.

## Visual language

- Palette: light canvas `#E9EFEA` (desktop app background, gap around floating cards), mobile background `#F3F5F1`; surfaces white `#FFFFFF`; sunken/inset `#F0F3F1`; mint accent surface `#E3F1EA`; ink/forest `#12201B`; ink-soft `#5A6B62`; ink-muted `#8A9A92`; line `#E2E8E3`; primary green `#2D6B55` (buttons, links, done sessions), hover `#255B48`; terracotta accent `#C24E2F` with soft surface `#F7E6E0` (landing hero CTA, "No hecho" state, destructive link "Borrar cuenta y revocar accesos"); on-accent white. Dark mode (owner correction, session 3): black background (#000 canvas/mist, #0B0B0B cards, neutral greys for raised/sunken/lines), white text (#FFF ink, #C7C7C7 soft, #8F8F8F muted), green only as accent (#5BBF9E accents, #10241D accent surface). No green-tinted backgrounds.
- Radii: panels/cards 24px; inner tiles/cells 16px; controls/inputs/buttons 12-14px; chips and segmented controls full rounded; session pills inside calendar cells 8px.
- Shadow: one soft scene shadow `0 6px 24px rgb(18 32 27 / 0.10)`; overlays/sheets `0 16px 48px rgb(18 32 27 / 0.18)`.
- Typography: Archivo variable. Huge extrabold page titles on mobile ("Chat", "Diciembre", "Rodaje largo", hero "Tu entrenador cabe en un chat."), bold section headings underlined with a 2px ink rule on desktop ("Tus datos", "Conexiones", "Análisis recientes", "Cuenta"), tabular condensed numbers for metrics (`num` utility).
- No emojis. No gradients, glow or blur. Icons are line icons (react-icons/fi).

## Shell

- Desktop: floating white rail, 84px, radius 24, inset 12px, logo tile on top, three items Chat / Calendario / Perfil (icon over short label; active item on a mint rounded-16 tile), moon/sun theme toggle pinned at the bottom. No top bar. Content is one or more floating white cards on the canvas.
- Mobile: floating white bottom tab bar (full rounded, inset 16px, safe-area padding) with the same three items; active item gets a mint rounded tile with icon + label in ink, inactive items gray. No top logo header inside the app: each screen has its own big title (e.g. "Chat", "Diciembre").
- Account actions (sign out, theme) live on the Perfil screen.

## Screens

### Landing (`/`) — `design/rebrand/desktop/Landing.png`
1. Floating pill header: green logo + "TrainingTrack", centre links "Cómo funciona", "Conexiones", "Preguntas", right "Entrar" + dark pill "Crear cuenta".
2. Hero: left H1 "Tu entrenador cabe en un chat.", paragraph "Conecta Strava o intervals.icu y habla con tus datos. Pide un plan para tu próxima carrera, dicta cómo te has sentido al volver del rodaje y revisa cada sesión con su mapa y su análisis." (adapt the source list to intervals.icu as the AI source and Strava as display-only; do not make Strava the main CTA), buttons: primary "Crear cuenta" (terracotta) + outlined "Ya tengo cuenta", caption "Gratis con límites de uso. Para corredores, ciclistas y triatletas." Right: floating chat preview card (header "Chat" + "Datos de ejemplo", dark user bubble, assistant paragraphs, session card with sparkline, two chips "Mover las series al jueves" / "Ver análisis completo", footer input "Escribe o mantén pulsado para dictar" + round green send button). Below the hero a thin strip of example stats (24,6 km esta semana · 3 sesiones · 312 m de desnivel · 4 h 12 min).
3. Two-column: "Habla como hablarías con tu entrenador" + paragraph ("Escribe o dicta. El audio se convierte en texto antes de enviarse…"); right list of four example questions separated by lines.
4. Two-column (reversed): week plan preview card ("Semana 6 de 14 · Media maratón", 7 day cards Lun..Dom, "42 km planificados") + "Un plan que sabe en qué semana estás".
5. Two-column: "Cada sesión, explicada" + analysis preview card (route line + three stats Ritmo medio 4:38/km · En zona objetivo 81 % · Deriva cardiaca 3,1 %).
6. Dark forest full-width band "Tus datos ya están en algún sitio": two rows — Strava ("Actividades, recorridos, parciales, frecuencia cardiaca, potencia y desnivel. Se sincroniza sola cuando subes algo nuevo. Solo se muestra: nunca se envía a la IA.") and intervals.icu ("Todo lo anterior más carga, forma, wellness (sueño, VFC, peso) y la posibilidad de enviar tus sesiones planificadas al reloj."), footnote "No tenemos conexión directa con Garmin Connect ni con COROS."
7. "Lo que hace el asistente, y lo que no": two lists (Hace: Lee tus actividades antes de opinar / Monta planes con sesiones de una biblioteca, no inventadas / Reajusta la semana cuando se lo pides / Te dice cuándo le falta un dato. No hace: Diagnostica lesiones / Sustituir a tu médico / Publicar nada en tu Strava / Entrenar por ti).
8. "Preguntas" accordion: ¿Cuánto cuesta? / ¿Necesito Strava de pago? / ¿Sirve para ciclismo? / ¿Qué modelo de IA usáis? / ¿Puedo borrar mi cuenta?
9. Dark-green CTA band: "Conecta tu cuenta y pregunta por tu último entreno." + white pill button "Empezar gratis".
10. Footer: "© 2026 TrainingTrack. Compatible con Strava e intervals.icu" + Privacidad · Términos · Contacto.
All copy in es/en i18n.

### Onboarding (`/athlete/welcome`) — mobile 1 + 4
Three steps, progress segments at top, "Paso N de 3", green logo + TrainingTrack top-left.
1. "¿De dónde salen tus entrenos?" + "Conecta una cuenta y traemos tu historial. La otra la puedes añadir más tarde desde tu perfil." Two cards: intervals.icu (selected border on the recommended one; "Actividades, carga, forma, sueño y VFC. Puede enviar tus sesiones al reloj.") and Strava ("Actividades y recorridos."), chevrons; note "¿Grabas con Garmin, COROS, Suunto, Polar o Wahoo? Ambas plataformas reciben las actividades del reloj; conecta la que ya uses."; bottom link "Lo haré después". Tapping a card starts that provider's connect (same flow as Perfil) and returns to step 2.
2. Install step: instructions for iPhone (Safari → Compartir → Añadir a pantalla de inicio) and Android (Chrome → menú → Instalar app) as numbered rows like the iOS sheet; "Continuar" + "Lo haré después".
3. Goal step: goal name, goal date, optional target time → saved on `athletes.goal_name`, `goal_date`, `goal_time_s`; marks `onboarding_completed = true`; buttons "Empezar" / "Lo haré después".
New users land on `/athlete/welcome` after signup/login when `onboarding_completed` is false.

### Install sheet — mobile 4
Bottom sheet over a dimmed screen (grab handle, radius 24): title "Tenla a mano en tu iPhone", subtitle "Instalada se abre a pantalla completa y puede avisarte de la sesión del día.", three numbered rows with ink circles and green icons: 1 "Toca Compartir en Safari", 2 "Elige Añadir a pantalla de inicio", 3 "Ábrela desde el icono nuevo"; buttons "Ahora no" (outlined) and "Entendido" (primary green). Shown once on iOS Safari when not standalone (localStorage dismiss). Android keeps the native `beforeinstallprompt` prompt with the same visual language.

### Chat (`/athlete/chat`) — desktop App · Chat.png, mobile 2 + 3
- Desktop: rail + main floating card + right floating card. Main card header: conversation title (or "Chat") + outlined "Nueva conversación". Right card "Lo que el asistente está leyendo": "Últimos 7 días" big number (e.g. 41,2 km) + "4 carreras · 1 sesión de fuerza"; "Objetivo" (goal name + "21 mar · faltan 14 semanas"); "Zonas de FC" ("Umbral 171 ppm · máx. 189" from athletes.threshold_hr / hr_max); then a paragraph when wellness data is missing + green link "Conectar intervals.icu" (to /athlete/profile).
- Mobile: big title "Chat" + right "Sincronizado hace X" (from connection last_sync_at). Today's session dark-forest card (small "Hoy · martes 15", bold title, subtitle "10 km · 90 s de trote entre series", chevron → /athlete/calendar). Then messages.
- User messages: dark forest bubble, white text, right aligned, radius 16. Assistant: plain paragraphs on the canvas.
- Tool results: activity card (white rounded-16 bordered: mint mini route tile + "Rodaje largo · dom 13" + "18,4 km · 1:38:24"); plan draft card (white bordered rounded-16, header "Borrador · primera semana" left + "40 km · 5 sesiones" right, divider rows day-abbrev + session + right value, footer buttons primary green "Añadir las N semanas al calendario" + outlined "Cambiar algo", caption "Sesiones tomadas de la biblioteca: «…»"); suggestion chips (mint rounded-full) under assistant messages when present.
- Composer: white rounded-full input ("Escribe o dicta" on mobile, "Pregunta por un entreno, pide un cambio en el plan…" on desktop) with circular green mic button; and send arrow button. Desktop keeps a caption under the composer: "El dictado se convierte en texto y puedes editarlo antes de enviarlo."
- Dictation review card (mobile 3): floating white card above the tab bar: header mic icon + "Transcrito · revisa antes de enviar" + timer; editable textarea with dark green border; buttons "Volver a grabar" (outlined) and "Enviar" (primary). Audio never stored.

### Calendar (`/athlete/calendar`) — desktop App · Calendario.png, mobile 5
- Desktop: main floating card with header: prev/next square buttons around "Diciembre 2026" (extrabold), right legend "96 km de 182 planificados" + swatches (filled green "Hecho", outlined green "Planificado", terracotta "No hecho"). Month grid 7 columns, weekday labels outside the cells, each day a bordered rounded-16 cell with day number; sessions inside are small solid green rounded-8 cards (done, white text) or outlined green cards (planned future), terracotta for missed; selected day cell mint background with 2px ink border. Drag a session to another day to reschedule (dnd-kit). Right floating card: "13 de diciembre · hecho" + big session title + divider + two columns "Planificado 18 km / Hecho 18,4 km" + divider + one-paragraph readout (latest analysis summary or session purpose) + full-width primary button "Ver análisis completo" (→ /athlete/activity/:id). Bottom hint "Arrastra una sesión a otro día para moverla."
- Mobile: header "Diciembre" + segmented control Semana/Mes (white inner pill active). Subline "Semana 6 de 14 · 0 de 42 km hechos". Week strip white rounded-24 with day letters L M X J V S D, day numbers and dots; selected day is a dark forest rounded-16 tile. Day detail: "martes 15 · hoy · planificada", big bold title, steps rows (left name, right value, thin dividers), buttons "Enviar al reloj" (primary; pushes the session to the intervals calendar via `intervals-push-plan`) and "Cambiar en el chat" (outlined; opens chat). Hint "Mantén pulsada una sesión para moverla a otro día": long-press (≈500 ms) a session → move mode banner → tap another day in the strip to move it.
- Month view on mobile is the same month grid as desktop (compact).

### Activity analysis (`/athlete/activity/:id`) — desktop App · Análisis de actividad.png, mobile 6
- Top: back link "Volver al calendario"; desktop also right outlined "Preguntar sobre esta sesión" (mobile: floating full-width primary pill at the bottom "Preguntar sobre esta sesión"); both navigate to `/athlete/chat` with the activity as context (`?activity=<id>`). Subtitle "Domingo 13 de diciembre · 8:12 · <device> vía intervals.icu" (when only source known: "vía intervals.icu").
- Metrics strip (6): Distancia, Tiempo, Ritmo, FC media, Desnivel, Cadencia (from the activity row when metrics lack it).
- Route map card (mint background, rounded-20) using the existing Mapbox polyline hook (fallback to a decorative line when there is no token/polyline).
- "Lectura de la sesión" card (mint on desktop, white on mobile): three blocks "Qué pasó" (narrative summary), "Qué significa" (highlights), "Qué cambiaría" (next_step + cautions), footnote "Calculado con ritmo, FC, desnivel y temperatura." or "Basado en ritmo, FC, desnivel y temperatura. Sin datos de sueño."
- "Ritmo y frecuencia cardiaca" chart: two lines (Ritmo ink, FC green) from `activity_streams` (time_s, velocity_mps, heartrate) as inline SVG, with a shaded final zone ("Últimos 5 km: +7 % FC" only when decoupling is flagged) and a legend.
- "Tiempo en zonas de FC": segmented horizontal bar (five green shades, light→dark) with labels "Z1 6%  Z2 52%  Z3 29%  Z4 11%  Z5 2%".
- "Parciales" table: Km | Ritmo (bar + value) | FC | Desnivel (+12 m); show first split, every 5th and the last two; last two rows bold.
- "¿Cómo te sentiste?": RPE buttons 1–10 (rounded-12; selected dark ink with white text), hint "Esfuerzo percibido, de 1 a 10"; saved to `activities.rpe`.
- Strava display-only rows have no analysis: show the notice card instead of narrative (kept from T12) and no RPE.

### Profile (`/athlete/profile`) — desktop App · Perfil y conexiones.png, mobile 7
- Header: green circle avatar with initials, name extrabold, subtitle "Corredora · ciclista ocasional" (from sports).
- Desktop two columns inside one floating card. Left: "Tus datos" (underlined heading): sport chips (selected = dark forest solid rounded-full with white text; unselected outlined), inputs in two columns: Fecha de nacimiento, Peso (kg), FC máxima (ppm), FC en umbral (ppm) (new `athletes.threshold_hr`), Ritmo umbral (min/km), FTP (W); hint "Si dejas un campo vacío, lo estimamos con tus actividades y te avisamos en el chat."; primary "Guardar cambios". Then "Objetivo" (underlined): goal name + "21 mar · objetivo 1:34:59" + green "Cambiar" link (→ onboarding step 3 or a small sheet). Right: "Conexiones" (underlined): Strava row (name, green status "Conectada · N actividades", gray "Última sincronización hace X", outlined "Desconectar" or primary "Conectar"), intervals.icu row (description "Añade carga, wellness y envío de sesiones al reloj.", primary "Conectar" / outlined "Gestionar"), caption "Garmin, COROS, Suunto, Polar y Wahoo llegan a través de Strava o intervals.icu."; "Análisis recientes" (underlined): rows title bold + subtitle gray (summary) + right date; "Cuenta" (underlined): green link "Descargar mis datos", terracotta link "Borrar cuenta y revocar accesos" (opens the confirmation flow), plus "Cerrar sesión" link.
- Mobile: read-only summary rows with thin dividers (Peso 58 kg, FC máxima 189 ppm, FC en umbral 171 ppm, Ritmo umbral 4:28/km, FTP "Estimado: 205 W"); tapping a row (or "Editar") opens the same form in a bottom sheet. Then Objetivo, Análisis recientes, "App" section: "Añadir a pantalla de inicio" row with chevron (opens the install sheet / native prompt), "Aviso con la sesión del día" toggle (green pill; wires notification permission + push subscription when VAPID is configured; otherwise visible with explanatory hint), "Tema" row showing Claro/Oscuro/Automático; Cuenta links as on desktop.

## Data additions (migration + down + pgTAP)
- `athletes.threshold_hr smallint check (threshold_hr between 100 and 220)`, `athletes.goal_name text`, `athletes.goal_date date`, `athletes.goal_time_s integer check (goal_time_s > 0 and goal_time_s < 86400)`.
- `activities.rpe smallint check (rpe between 1 and 10)`.
- Regenerate `src/lib/db-types.ts` if possible (`npx supabase gen types typescript --local`); otherwise update the type by hand.

## Constraints
- Tokens only inside `src/features/**` and `src/shared/**` (ESLint `local/no-raw-color-utilities`). Legacy pages outside `src/features` should be deleted rather than restyled.
- All user-facing strings go through `src/shared/i18n` (`es` and `en`).
- Keep the existing data/behaviour contracts: SSE events of chat, calendar matching rules, analysis outcomes (not_eligible / quota_exceeded / error), profile save/export/delete, intervals push.
- Delete the legacy screens and services that the new design replaces (the route map keeps only `/`, auth, blog, legal, `/athlete/welcome`, `/athlete/chat`, `/athlete/calendar`, `/athlete/activity/:id`, `/athlete/profile`). Legacy athlete paths redirect to those tabs.
