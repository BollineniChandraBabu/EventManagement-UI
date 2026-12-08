# AGENTS.md

Repository notes for automated agents working on the EventManagement UI (Angular 17).

## Commands

- Install: `npm install`
- Dev server: `npx ng serve --host 0.0.0.0 --port 12000 --allowed-hosts all`
- Build: `npx ng build`
- Backend API base URL: `src/environments/environment.ts` (`environment.apiUrl`)

## Theming

- Themes are driven by a `data-theme` attribute on `<html>`; `src/themes.css` maps each theme code
  to design tokens. `src/styles.css` holds the `:root` tokens (the `default` look).
- `ThemeService` (`src/app/core/services/theme.service.ts`) loads the catalog and the signed-in
  user's preference, and falls back to a built-in catalog if the API is unavailable.
- Theme codes must stay in sync with the backend `UITheme` enum (see the backend repo).
- The mobile slide-down menu uses `--nav-panel-bg` / `--nav-panel-blur`, not `--nav-bg`. Themes
  whose `--nav-bg` is translucent (glassmorphism, liquid-glass, spatial-ui) must override
  `--nav-panel-bg` with a near-opaque colour, otherwise page content shows through behind the nav
  icons and they become unreadable.
- Active/hover nav icons paint `--nav-accent-fg` on a solid `--nav-accent` chip. Pick the glyph
  colour that contrasts with each theme's `--nav-accent` (dark glyphs for light accents such as
  maximalism/brutalism/claymorphism/bento-grid, white glyphs for the darker accents such as
  minimalism/glassmorphism/neomorphism).

## Media uploads

- Wish/event/festival uploads accept any supported media, not only images: image (PNG, JPEG, GIF,
  WebP, BMP, 5 MB), video (50 MB), audio (10 MB) and PDF (20 MB). The rules live in
  `src/app/core/utils/media.ts` and mirror the backend `MediaValidation`. Profile pictures stay
  image-only.
- Validate on the client first (`mediaError`; `imageError` where only an image is accepted, such as
  the profile picture) so a bad file is explained before it is sent, and use `MEDIA_ACCEPT` (or
  `IMAGE_ACCEPT`) for the file input's `accept` attribute and `MEDIA_HINT`/`IMAGE_HINT` for the help
  text. `accept` lists the exact accepted MIME types, so an unsupported `image/*` subtype such as
  SVG is never offered.
- A stored file's kind is worked out from its URL/extension with `previewKindFor`; use
  `MediaPreviewKind` to pick the right `<img>`/`<video>`/`<audio>`/`<iframe>` (or an icon when there
  is no inline preview). Chat attachments may be any file, so they fall back to a download chip.

## Circles (family & friends)

- A circle is a mutual, accepted link between two users. `CircleService`
  (`src/app/core/services/circle.service.ts`) talks to `/api/circles`: `GET` returns `circles`,
  `incomingRequests` and `outgoingRequests`; `POST /requests` sends a request (sending to someone
  who already asked accepts instead); `POST /requests/accept|reject` and `DELETE` act on a
  `circleId`. The UI is `features/circles`.
- Chat can be restricted to accepted circle members by the backend (`app.chat.circles-only`,
  default off). The chat widget enforces this on the client too: `CircleService.list()` feeds
  `circleUserIds`, and only accepted members appear in the new-chat picker and the conversation
  list. A conversation with anyone outside the circle stays read-only, and each member row/thread
  header offers "remove from circle" (same `DELETE /api/circles`). For server-side enforcement the
  backend flag must be on (`APP_CHAT_CIRCLES_ONLY=true`).

## Concurrent login

- `User.concurrentLoginAllowed` (default `true`) gates single-session sign-in. Admins set it in the
  user editor; a user sets their own on the account page (`PATCH /api/users/me/concurrent-login`,
  admin/self: `PATCH /api/users/{id}/concurrent-login`). When false, a new sign-in revokes the
  user's earlier refresh tokens and mints a fresh session id.
- A request from a superseded session is rejected by the backend with 401 and a body message
  beginning `CONCURRENT_LOGIN`. `auth.interceptor.ts` detects that marker (`isConcurrentLoginError`)
  before attempting a token refresh — refreshing would only fail again — and calls
  `AuthService.flagConcurrentLogin`. That drops the stored tokens and sets
  `AuthService.concurrentLoginNotice`, which raises `ConcurrentLoginOverlayComponent`, a full-screen
  notice whose only action is to sign out and sign in again. The user is deliberately not navigated
  away, so the reason is not missed.
- Everything that can sign the user out automatically must leave that notice alone. Clearing the
  tokens flips `authenticated()` to false, the layout swaps and the route component is rebuilt, so
  token-less requests start failing; the interceptor ignores those once `concurrentLoginNotice` is
  set, and `AuthService.autoLogout` (the token-lifetime timeout and the pre-expiry refresh) is a
  no-op while a notice is showing. Otherwise `logout()` runs, wipes the notice and bounces the user
  to `/login` with no explanation — the bug this notice exists to prevent. `logout()` stays the
  notice's own action and the explicit sign-out from the account page.

## Calendar and festival wishes

- Festivals are stored **per year** now. The calendar sends the viewed year (`monthYearsToLoad` →
  `api.calendar(month, year)`, cache keyed by `year-month`), and the backend fetches that year on
  demand. For a year-scoped response the backend marks the festival `recurring=false`, so the grid
  shows that year's own dates. `occursOn` in `features/calendar/calendar.utils.ts` matches a
  recurring festival by month/day in **any** year, and `nextOccurrenceOf` rolls it (and
  birthdays/anniversaries) forward to the current or next year.
- Only a non-recurring anniversary (or a year-scoped festival) is tied to its exact date (`occursOn`
  and `nextOccurrenceOf`).
- The festival picker in Festival Wishes uses `festivalTimingNext`/`festivalOccurrence`
  (`features/festival-wish-mappings/festival-mappings.utils.ts`), so a festival stored for an earlier
  year still reads as upcoming. There is no "show past festivals" toggle any more; festivals are
  never permanently past.
- Clicking a festival in the calendar opens `FestivalWishesPanelComponent`
  (`features/calendar/festival-wishes-panel.component.ts`), embedded in the event dialog. Admins see
  everyone linked to that festival and can link, edit (note/wishes link/media), toggle or remove
  them; other users see their own wish via `GET /api/festival-wish-mappings/me`. The panel looks
  mappings up by the festival id that the calendar response carries in `id`.
- Calendar extras: whole-year jump buttons, a persisted view/filter preference
  (`localStorage` keys `fw_calendar_view`, `fw_calendar_kinds`), and per-day `.ics` download,
  "Add to Google Calendar" and "copy day summary" in the day sheet / event dialog.

## Shared filters and report exports

- `MultiSelectFilterComponent` renders its panel in a CDK overlay attached to the document body,
  positioned from the trigger. Keeping it out of the table is required: a `.card` has a
  `backdrop-filter` and a hover `transform`, either of which becomes the containing block for a
  fixed-position child, clipping the panel and making it jump while opening. Use
  `[iconOnly]="true"` (not a bare `iconOnly` attribute) for the funnel-only table-header variant;
  `align="start"` keeps a left-edge column's panel on screen.
- Admin report exports (login locations, failed logins) go through `ExportService`: it starts a
  backend job, polls it, and downloads the finished CSV. After 30 seconds it stops polling, shows a
  notice, and the backend emails the report (`emailOnDelay: true`). The browser never builds the
  CSV from page data. The backend serves `POST /api/reports/export`,
  `GET /api/reports/export/{jobId}` and `GET /api/reports/export/{jobId}/download`.
- Email-status screens share one component. Every route scopes the generic `GET /api/emails/status`
  with an `emailTypes` query parameter; the old type-specific paths ignored status/recipient
  filters. Recipient filtering uses repeated `recipients` parameters. There is intentionally no
  email-type filter in the UI: it fetched unrelated emails. `GET /api/email/filter-values` returns
  the recipient suggestions for that page's `emailTypes` scope; if that call fails, the UI falls
  back to the recipients in loaded rows. Recipients are trimmed and deduplicated
  case-insensitively before they reach the dropdown.

## Filter dropdowns

- `MultiSelectFilterComponent` renders its panel in a document-level CDK overlay so a table card
  cannot clip it. `@angular/cdk/overlay-prebuilt.css` must stay in the `angular.json` styles list;
  without it the overlay container is not `position: fixed`, so the panel renders at the end of the
  page and appears to open off-screen.
- The panel chooses the side of the trigger with more room and falls back to the opposite side, so
  header icons near either viewport edge stay visible on mobile. Keep the panel animation
  opacity-only; animating a transform makes the measured overlay jump while it opens.

## Offline handling

- `ConnectivityService` decides whether the backend is reachable. It starts from `navigator.onLine`,
  follows the `online`/`offline` events, and also probes the API host on a heartbeat. The heartbeat
  is required: the browser does not fire `offline` when the link is up but the uplink is dead, and an
  idle app makes no request that could fail. `navigator.onLine` alone never detects that case.
- The probe is a `no-cors` `HEAD` to the API origin, so any HTTP response (even 403) counts as
  reachable. A same-origin probe would wrongly report "online" when the backend is down, and would
  always succeed on a local dev server. A single failed heartbeat is treated as a blip; two in a row
  mark the app offline.
- The HTTP interceptor calls `reportRequestFailure()` on a status `0` response to a backend URL. It
  does not mark offline directly, because status `0` is ambiguous: it also covers a CORS rejection.
  The probe disambiguates. Non-backend URLs (e.g. `ipapi.co`) are ignored so a blocked third-party
  request never shows the offline screen.
- `OfflineOverlayComponent` renders a full-screen notice, then a short "You're back online" state
  that auto-dismisses so the user stays on the same route. It owns no polling; the service does.
- To test offline locally, note that the backend CORS allow-list does not include
  `localhost:12000`/`127.0.0.1:12000` (it does include `localhost:4200`), so API calls fail with
  status 0 there. That is a CORS rejection, not a connectivity loss, and must not show the overlay.

## Web performance (Lighthouse)

- The app is a standalone Angular 17 SPA; `firebase.json` sets long-lived immutable cache headers
  for hashed assets and a short TTL for HTML/text/XML, so a redeploy still busts the entry document.
- `IdlePreloadingStrategy` (`src/app/core/strategies/idle-preloading.strategy.ts`) replaces
  `PreloadAllModules`. Eager preloading competes with the initial route's chunk for bandwidth on
  slow connections and roughly doubles LCP; the idle strategy warms the other routes afterwards.
  Set `data: { preload: false }` on a route to opt it out.
- Third-party scripts are kept off the critical path: `mdb.umd.min.js` is `defer`red, Font Awesome
  CSS loads via `rel="preload"`+`onload` (with a `<noscript>` fallback), and CanvasJS is injected on
  first chart render (`canvasjs-line-chart.component.ts`) instead of in `index.html`. A page with no
  chart never downloads it.
- The login card reserves the Google SSO button's height (`.google-sso-slot`) because the button is
  injected after the SSO client id resolves; without it the vertically-centred card grows and the
  form shifts (CLS).
- The location guard blocks the login route on `ipapi.co`, so `index.html` preconnects to it.
- The backend has no `/api/notifications/published` endpoint (404). The app only calls it and opens
  the notification WebSocket while authenticated, so guests don't log console errors.

## Gotchas

- **Signal writes inside `effect()` throw NG0600.** Angular 17 does not allow writing signals in an
  effect unless `allowSignalWrites` is set. Loading data from an effect typically writes signals
  (and HTTP triggers the loading interceptor, which also writes a signal). Defer the work with
  `queueMicrotask(...)` inside the effect instead of enabling `allowSignalWrites` globally.
- The location guard restricts access to India/AP/Telangana. When testing locally from another
  region, temporarily bypass it and restore it before committing.
