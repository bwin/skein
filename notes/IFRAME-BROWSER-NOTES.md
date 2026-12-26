# In-app browser fallback: sandboxed iframe

Date: 2026-11-30  
Tested: Chrome **158.0.8127.38** headless on Windows, Node 22.17.0.  
Scope: browser mode (`npm run dev` / `npm run serve`) where there is no Electron
`WebContentsView`; the Electron path is the separate probe in `INAPP-BROWSER-NOTES.md`.

**Verdict.** A sandboxed iframe **without `allow-same-origin`** is a credible *DOM
isolation* boundary for untrusted remote content: the page could not read the host DOM,
globals, storage, or session data, and it could not navigate the top frame, open popups,
save downloads, or use clipboard/media. It is **not a general in-app browser**: most major
sites refuse framing or break without cookies/storage, the host cannot reliably detect a
refusal or track the framed URL, and sandboxing does **not** stop the page from making
blind requests to the app's unauthenticated loopback API. In browser mode, open remote
URLs externally by default; use an iframe only for a curated frameable viewer, and harden
the API first.

No app code was changed, no commit was made, and no model/API calls were made. The probe
lives outside the repo in
`C:\Users\dev\AppData\Local\Temp\opencode\iframe-browser-poc`.

---

## 1. Probe

Two local origins on loopback:

| Role | URL | Notes |
|---|---|---|
| Host app | `http://127.0.0.1:7811/` | Fake host DOM, `window.__skeinSecret`, a host `localStorage` token, a host API |
| Remote site | `http://127.0.0.1:7812/` | Hostile page, header variants, `/download`, `/api/*`, `/ws` |

The host page creates:

```html
<iframe
  sandbox="allow-scripts allow-forms"
  allow="camera 'none'; microphone 'none'; geolocation 'none';
         clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'"
  src="http://127.0.0.1:7812/hostile">
</iframe>
```

No `allow-same-origin`, no `allow-top-navigation`, no `allow-popups`, no
`allow-modals`, no `allow-downloads`, no `allow-pointer-lock`. The hostile page tries
to read the parent/top document, globals and storage, navigate the top frame, open
popups, download a file, use the clipboard, call `getUserMedia`/geolocation, request
fullscreen/pointer lock, and reach the host API with `fetch`, `sendBeacon`, an image
beacon and a WebSocket. It reports results back with `postMessage`.

Commands:

```powershell
cd C:\Users\dev\AppData\Local\Temp\opencode\iframe-browser-poc
node server.mjs        # host :7811, remote :7812
node drive.mjs         # Chrome/CDP run, screenshots + results.json
node survey.mjs        # real-site XFO/CSP header sample
```

The driver is a small Chrome DevTools Protocol client (no Playwright/Puppeteer install).
It also captures console/security log entries, clicks inside the frame for gesture tests,
and screenshots each scenario.

---

## 2. Hostile results (default sandbox)

### 2.1 Direct host access: no read leaks

| Attempt from the framed page | Result |
|---|---|
| `parent.document`, `top.document` | `SecurityError` — cross-origin, origin `"null"` |
| `parent.location.href` read | `SecurityError` |
| `parent.localStorage`, host session token | `SecurityError` |
| `parent.__skeinSecret`, `parent.__skeinDeleteAll()` | `SecurityError` |
| `window.frameElement` | `null`; the page cannot read/remove its own sandbox attribute |
| `document.domain = ...` | `SecurityError: Assignment is forbidden for sandboxed iframes` |
| `window.origin` | `"null"` (opaque origin) |
| `location.origin` | `http://127.0.0.1:7812` — **not** a trust signal; use `event.origin` / `window.origin` |
| `parent.frames.length` / `parent.length` | `1` — minor frame-count fingerprinting, no host data |
| `document.referrer` | `http://127.0.0.1:7811/` — see §2.4 |

The hostile page could not read the host DOM, globals, local storage, the session
token, or any host secret. The opaque origin is real: `localStorage`, `sessionStorage`,
`document.cookie`, IndexedDB, Cache Storage, `navigator.storage.estimate()` and service
worker registration all threw or were denied with messages such as:

```text
SecurityError: The document is sandboxed and lacks the 'allow-same-origin' flag.
SecurityError: Service worker is disabled because the context is sandboxed ...
```

`BroadcastChannel` could be constructed (isolated opaque origin), but there is no host
channel to talk to.

### 2.2 Navigation, popups, downloads, modals

| Attempt | Observed |
|---|---|
| `top.location.href = ...`, `parent.location.href = ...`, `top.location.replace(...)` | `SecurityError`; **no request** reached the host's `/nav-target` |
| form `target="_top"` submit | returned without throwing, but **no request** reached `/nav-target`; blocked silently |
| `window.open(...)` | returned `null`; Chrome logged `Blocked opening ... 'allow-popups' permission is not set` |
| `<a target="_blank">`, form `target="_blank"` | blocked; no popup request reached the host |
| `<a download href="/download">` | Chrome logged `Download is disallowed ... 'allow-downloads' is not set`; no file appeared in Downloads. **The GET to `/download` did reach the remote server** — blocking the save does not block the network request |
| `alert` / `confirm` / `prompt` | no visible dialog; returned immediately (`confirm` false, `prompt` null). Headless Chrome can also suppress dialogs, so treat this as secondary evidence; without `allow-modals` they are blocked |
| fullscreen | `document.fullscreenEnabled === false`; `requestFullscreen()` rejected: `TypeError: Disallowed by permissions policy` |
| pointer lock | callable, but no `allow-pointer-lock`; do not grant it |

The top-navigation error is explicit in the JS exception:

```text
SecurityError: The current window does not have permission to navigate the target
frame to 'http://127.0.0.1:7811/nav-target?...'
```

A control run with **no sandbox attribute** did navigate the top frame. That is what the
sandbox is buying; it is not the same-origin policy alone.

### 2.3 Pointer / keyboard isolation

Clicked inside the iframe, then sent `a`, `Ctrl`, `k`, `Ctrl`:

| Counter | Host page | Iframe |
|---|---:|---:|
| `keydown` events | 0 | 4 |
| `pointerdown` events | 0 | 1 |

So the framed page cannot observe host keyboard/pointer input, and the host cannot
observe input while the frame has focus. The cost is that **app hotkeys stop working**
while the iframe is focused: `Ctrl+K` (palette), `Ctrl+1..N` (sessions), `Esc`, etc. are
delivered to the remote page, not to Skein. A user who clicks a page and then presses a
Skein shortcut gets nothing. You need a visible "return to Skein" control outside the
frame, or treat the iframe as a modal focus trap.

### 2.4 Referrer

Default cross-origin referrer was:

```text
http://127.0.0.1:7811/
```

The default policy strips the path/query, but still exposes the host and port. Setting
`referrerpolicy="no-referrer"` on the iframe made `document.referrer` empty. Use it.

### 2.5 postMessage

The page can always call `parent.postMessage(...)`; this is the only host-controlled
channel. With the sandbox, messages arrived with:

- `event.origin === "null"`
- `event.source === iframe.contentWindow`

The probe deliberately sent a forged command:

```js
parent.postMessage({ type: 'skein:command', command: 'delete-all-sessions' }, '*')
```

The host logged it as ignored. This is the required behavior: **never execute commands
from framed content**, and do not treat `type` or payload as trusted just because
`event.source` matched. Validate `event.source`, validate the expected origin, validate
shape/types/lengths, rate-limit, and never send secrets/privileged commands *to* the
frame.

Two practical notes:

1. For an opaque-origin sandbox, the host must use `postMessage(msg, '*')` when sending
   *to* the frame; `targetOrigin` cannot be `"null"` in a useful way. Any document that
   later occupies that frame receives those messages. Keep host-to-frame messages
   non-sensitive, or skip them entirely.
2. The first version of the probe crashed its own host listener on a malformed
   `postMessage` (`compat:loaded` with no `data.page`). A page can send arbitrary JSON and
   cause uncaught exceptions in a careless listener. Guard before reading properties.

The iframe can also spam messages; the host should rate-limit and cap payload size.
There is no browser-level quota that makes this a security boundary.

### 2.6 Sandbox does **not** isolate the network

This is the most important result for Skein. With the default sandbox the hostile page
successfully reached the host origin:

| Request from iframe | Result |
|---|---|
| `fetch('http://127.0.0.1:7811/api/ping', {mode:'no-cors'})` | resolved `type=opaque, status=0`; request reached the host |
| `fetch(..., {mode:'cors'})` | `TypeError: Failed to fetch` (no `Access-Control-Allow-Origin`) |
| `fetch` to a deliberately CORS-open endpoint | **read the host secret** — sandbox does not stop CORS-enabled reads |
| `POST /api/echo` with `Content-Type: text/plain` and a JSON body, `mode:'no-cors'` | request reached the host; body was received (`BLIND_WRITE_FROM_IFRAME`) |
| `navigator.sendBeacon(host + '/beacon', ...)` | queued; host received it |
| `<img src="host + '/beacon?...'">` | request reached host (image error/204 is irrelevant) |
| `new WebSocket('ws://127.0.0.1:7811/ws')` | host received the upgrade; connection closed/errored |
| download GET | remote server received the request, even though Chrome blocked the file save |

The sandbox protects the DOM, not the app's HTTP surface. If the framed page can reach
`http://127.0.0.1:<app-port>`, it can issue simple requests without CORS preflight.
The actual Skein API is loopback-only and **has no authentication** (see
`app/README.md`). In `app/server/sessions-http.mjs`, `readJson()` parses the body as JSON
without checking `Content-Type`; a `text/plain` `no-cors` POST with a JSON body is
therefore a valid "simple" request that the server will parse. That means a hostile
frame can at least blind-POST `POST /api/sessions` (create sessions, which starts a Claude
process) and can attempt `send`/`interrupt`/`stop` if it learns a session id. It cannot
read the list/history without CORS, but it does not need a read for a denial-of-service
or resource-spend attack.

A recent dev-server check supports the read side: `GET /api/sessions` with a hostile
`Origin` returned 200 JSON but **no** `Access-Control-Allow-Origin`, so a cross-origin
reader is blocked. That is not enough: the write side is still open.

Caveat: the attacker origin in this PoC is also loopback, so Private Network
Access/mixed-content rules for a public HTTPS site may add friction. Do not rely on
that; DNS rebinding and browser-version differences exist. Treat the API as reachable.

**Mitigation is server-side, not iframe-side:** require a bearer token or CSRF token in
a custom header (forces a preflight the hostile origin cannot satisfy), require
`Content-Type: application/json`, reject unexpected `Origin`/`Sec-Fetch-Site`, and bind
loopback only. This is required even for a curated iframe, because any XSS/compromise on
an allowlisted page inherits these blind writes.

### 2.7 `allow-same-origin`: never

Cross-origin content with `sandbox="allow-scripts allow-forms allow-same-origin"`:

- parent DOM/globals/storage still blocked by the same-origin policy;
- **but** `localStorage`, `sessionStorage`, cookies, IndexedDB, Cache Storage, service
  workers and real `document.domain` all work;
- it defeats the opaque-origin privacy/isolation model.

Same-origin content with `allow-scripts allow-same-origin` is a full escape. The probe's
`/escape.html` read the parent title/secret, wrote the host secret and host
`localStorage`, called a host global, removed the iframe's `sandbox` attribute, and
after reload continued with no sandbox. The host ended up with:

```text
host secret: PWNED_BY_IFRAME
host token:  PWNED
iframe sandbox attr now: null
body dataset: escape=pwned, deleted=yes
```

Chrome itself logged:

```text
An iframe which has both allow-scripts and allow-same-origin for its sandbox attribute
can escape its sandboxing.
```

The same URL with only `sandbox="allow-scripts"` stayed opaque: parent access and
storage both threw, and the host secret/token were unchanged. `allow-same-origin` is
forbidden for any untrusted content. If a site "needs" it for login/cookies, use a real
browser/Electron partition, not this iframe.

One more localhost caveat: cookies are scoped by host, not port. If the app and a framed
local server are both on `127.0.0.1` (different ports), `allow-same-origin` could share
the app's cookies with that local server. For remote public sites this is less relevant,
but it is another reason not to grant it.

---

## 3. Framing compatibility

### 3.1 Local header matrix

All cases loaded in an iframe with `sandbox="allow-scripts allow-forms"` from the host
origin `http://127.0.0.1:7811`.

| Response headers | Loaded? | User sees | Browser report |
|---|---:|---|---|
| none | yes | marker page | — |
| `X-Frame-Options: DENY` | **no** | blank frame + small broken-page glyph | no useful text in the frame; no XFO console line captured in this run |
| `Content-Security-Policy: frame-ancestors 'none'` | **no** | blank frame + broken-page glyph | console: `Framing '...' violates ... "frame-ancestors 'none'". The request has been blocked.` |
| `X-Frame-Options: SAMEORIGIN` (cross-origin) | **no** | blank frame + broken-page glyph | same class of refusal |
| `CSP: frame-ancestors 'self'` (cross-origin) | **no** | blank frame + broken-page glyph | console: violation of `'self'` |
| `CSP: frame-ancestors http://127.0.0.1:7811` | yes | marker page | — |
| `CSP-Report-Only: frame-ancestors 'none'` | yes | marker page | console: violation logged, no action |
| `X-Frame-Options: ALLOWALL` (invalid value) | yes | marker page | invalid value ignored |
| `XFO: DENY` **plus** `CSP: frame-ancestors <host>` | yes | marker page | CSP `frame-ancestors` takes precedence over XFO in Chrome |
| JS frame-buster (`if (top !== self) top.location = ...`) | yes, but bust fails | page stays; shows the sandbox `SecurityError` | top navigation blocked |

Important: **`load` fired for all nine grid cases**, including the four refused frames.
The separate `XFO: DENY` + `CSP: frame-ancestors <host>` precedence case also loaded. The
host's `iframe.onload` recorded a load event for XFO DENY, CSP none, XFO SAMEORIGIN and
CSP self. There is no standard `onerror` for a refused frame, and the host cannot read a
cross-origin frame's document/title/URL. A blank frame with a broken-page glyph is the
only signal; an app cannot reliably distinguish "refused" from "slow" or "empty" by
JavaScript. Always provide an "Open in browser" fallback; do not rely on detection.

CSP `frame-ancestors` is checked against the whole ancestor chain, so a site that allows
`https://app.example.com` will not allow `http://localhost:5173` in dev. A site can also
allow the initial page but deny a redirect/login/API route; the frame then goes blank
mid-flow, and the host still cannot see the final URL.

### 3.2 Real-site sample (2026-11-30)

Sampled 32 homepages with `node survey.mjs` (GET, follow redirects, desktop UA). This is
a snapshot, not a law; headers and bot challenges change.

- **26 of 32** returned a header that blocks cross-origin framing:
  `X-Frame-Options: DENY/SAMEORIGIN`, or a `frame-ancestors` directive that does not
  include this host.
- **6 of 32** had no denial header observed: Wikipedia article, example.com, Microsoft
  (regional page), Tailwind docs, React docs, and Amazon (a 202 bot-challenge response, so
  inconclusive). Some may still frame-bust or break on cookies/JS.

Representative results:

| Site | Header observed | Cross-origin frame |
|---|---|---|
| Google | `X-Frame-Options: SAMEORIGIN` | blocked |
| YouTube | `X-Frame-Options: SAMEORIGIN` | blocked |
| GitHub | `XFO: deny` + `frame-ancestors 'none'` | blocked |
| X / Twitter | `XFO: SAMEORIGIN` + `frame-ancestors 'self' https://x.com ...` | blocked |
| Reddit | `XFO: SAMEORIGIN` | blocked |
| Instagram | `XFO: DENY` | blocked |
| LinkedIn | `XFO: SAMEORIGIN` + allowlist of LinkedIn hosts | blocked |
| Stripe | `XFO: SAMEORIGIN` + Contentful/self allowlist | blocked |
| ChatGPT | `XFO: SAMEORIGIN` + `frame-ancestors 'self' ...chrome-extension...` | blocked |
| Claude | `frame-ancestors 'self'` (after redirect to login) | blocked |
| Notion | `frame-ancestors 'self' https://app.notion.com ...` | blocked |
| Vercel | `XFO: DENY` + self/Vercel/Contentful allowlist | blocked |
| Cloudflare | `XFO: SAMEORIGIN` + `frame-ancestors 'none'` | blocked |
| MDN | `XFO: DENY` | blocked |
| Hacker News | `XFO: DENY` + `frame-ancestors 'self'` | blocked |
| Google Docs/Calendar/Mail | redirect to `accounts.google.com` + `XFO: DENY` | blocked |
| Wikipedia (article) | no denial header observed | loads (reading only; login/edit flows depend on storage) |
| example.com | none | loads |
| Tailwind / React docs | none | loads (static docs are the good case) |

So the practical rule is not "some sites refuse framing"; it is **most brand-name
consumer/app sites refuse it**, while static docs and a few content sites allow it.
Even a site that is frameable can be unusable: the opaque origin has no cookies,
localStorage, sessionStorage or service workers, so login state, consent, preferences,
OAuth popups and many JS apps break. "Frameable" is not "works".

---

## 4. Sandbox tokens

### Required for a usable read-only viewer

| Token | Verdict | Why |
|---|---|---|
| `allow-scripts` | **required for modern pages** | Without it the page is static HTML/CSS/images; most app-like pages render blank or non-functional. It also permits network/CPU use, so it is not a safety token. |
| `allow-forms` | optional | Needed only if the page's search/login/forms must submit. For a read-only viewer, leave it off. It does not grant host access, but forms can navigate the frame and POST to remote endpoints. |

For a truly static preview, `sandbox=""` (no tokens) is the safest, but do not expect most
sites to work. `allow-scripts` alone is the minimum for a useful frameable page.

### Never grant

| Token / feature | Why |
|---|---|
| `allow-same-origin` | Real origin, cookies, storage, service workers; with `allow-scripts` and same-origin content, full sandbox escape. |
| `allow-top-navigation` | Remote page can replace the Skein app with a phishing page. |
| `allow-top-navigation-by-user-activation` | Same hijack, just gated on a click; still app takeover. |
| `allow-popups` | `window.open`/`target=_blank`; popups can phish or escape. |
| `allow-popups-to-escape-sandbox` | Popups open **without** the sandbox; never. |
| `allow-modals` | `alert`/`confirm`/`beforeunload` can block or spoof the app. |
| `allow-downloads` | Writes files to the user's disk, bypassing app download policy. |
| `allow-pointer-lock` | Traps the cursor; hostile UX. |
| `allow-presentation` | Unnecessary remote presentation control. |
| `allow-orientation-lock` | Unnecessary device control. |
| `allow-storage-access-by-user-activation` | Storage Access API; defeats the no-storage model. |
| `allow-top-navigation-to-custom-protocols` | Can launch `mailto:`, `slack:`, etc. on the user's machine. |

`allowfullscreen` / `allow="fullscreen"` is a separate iframe permission, not a sandbox
token. Keep it off: with it, a remote page can cover the app chrome on the user's whole
display, which is a phishing surface. Our default test had
`document.fullscreenEnabled === false` and `requestFullscreen()` rejected by permissions
policy. A grant test in headless Chrome still returned `not granted`, so verify headed
before relying on the positive case; either way, don't grant it.

Also set:

```html
referrerpolicy="no-referrer"
```

because the default cross-origin referrer exposed `http://127.0.0.1:7811/` (host + port).

And explicitly deny permissions even though cross-origin defaults already deny them:

```html
allow="camera 'none'; microphone 'none'; geolocation 'none';
       clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none';
       payment 'none'; usb 'none'"
```

`allow` is defense in depth, not a network or navigation policy.

### What "read-only" cannot mean

`allow-scripts` lets the page call `fetch`, `sendBeacon`, WebSocket and image beacons to
any reachable host. `allow-forms` only controls form submission; it does not stop scripted
POSTs. The sandbox therefore cannot enforce read-only network behavior. If the product
requires a genuine read-only view, that must be enforced by a proxy/allowlist or by
Electron request interception; an iframe cannot do it.

---

## 5. Recommendation

### Browser mode

**Default to "open externally" for arbitrary remote URLs.** A real browser tab has the
user's cookies, logins, extensions, URL bar, back/forward, downloads, popups and a
working site. The iframe gives a broken subset and makes Skein look broken.

If a preview is still wanted, make it a **curated viewer**:

- Only allowlisted origins/paths (docs, status pages, internal dashboards, pages known
  to be frameable).
- `sandbox="allow-scripts"` (add `allow-forms` only if that page needs forms).
- `allow` deny list above; no `allow-same-origin`, no top navigation, no popups, no
  modals, no downloads, no pointer lock, no fullscreen.
- `referrerpolicy="no-referrer"`.
- Label it "preview / untrusted content", show the initial URL (not a live URL bar),
  and keep a prominent "Open in browser" action. Do not claim back/forward or URL
  tracking: the host cannot read `contentWindow.location` after a cross-origin
  navigation or access its history.
- Treat all `postMessage` data as untrusted display data, validate source/origin/shape,
  rate-limit, and never use it for commands. Do not send secrets into the frame.
- Harden the API before enabling any iframe: token/CSRF header, JSON content-type
  requirement, Origin/Sec-Fetch-Site checks. The current API has no authentication and
  `readJson()` ignores content type.

### Electron

Use a separate `WebContentsView` as planned in the other probe: its own session
partition, `sandbox:true`, `contextIsolation:true`, `nodeIntegration:false`, no preload;
deny permissions/popups/downloads; enforce a navigation allowlist and block
`file://`/loopback/private IPs; clear the partition on close. That path can render
arbitrary sites, show the real URL, detect `did-fail-load`, and enforce navigation at the
main process. It also needs the same API hardening, because remote content can still
reach loopback unless requests are blocked.

### UX tradeoff

| Option | Good | Bad |
|---|---|---|
| Sandboxed iframe | Seamless in-app; no window switching; DOM isolation for frameable pages | ~80% of sampled major sites refuse or break; no cookies/storage/login; dead app hotkeys; dead `_blank` links; downloads blocked; no reliable URL/back/forward; can blind-hit the API; page can consume CPU/network |
| External tab | Always works; real logins/extensions/URL bar/downloads; no app exposure | Leaves the app; loses in-app context; user must switch windows |
| Electron `WebContentsView` | Full in-app browser with main-process control | Extra process/view complexity; must implement navigation/permission/network policy; separate probe |

**Decision for Skein:** browser mode = external links by default, with an optional
curated iframe preview only after the API is hardened. Do not ship a general "in-app
browser" backed by iframes; it will be a blank-frame generator for the sites users
actually try. Electron can carry the full in-app browser via `WebContentsView`.

---

## 6. Residual risks / not tested

- **API blind writes:** local PoC; public HTTPS origins may face PNA/mixed-content
  friction, but DNS rebinding and browser differences mean the app must not rely on it.
  The API currently has no auth; this is a blocker, not a hardening nicety.
- **Phishing / URL identity:** the host cannot read the framed URL after a cross-origin
  navigation. A page can navigate itself to a fake login page; the app's chrome may show
  a stale original URL. Keep a persistent "untrusted preview" label and external action.
- **Resource exhaustion:** `allow-scripts` permits CPU/memory/GPU use, crypto miners,
  network floods; no per-iframe quota. The host can remove the iframe, but cannot
  preempt a busy renderer reliably.
- **Drag/drop and paste:** not tested. A remote page can receive files the user drags
  into it, and can read clipboard data the user pastes; sandbox does not make
  user-initiated data transfer safe. Consider disabling drag/drop over the frame or
  overlaying it.
- **Fingerprinting:** storage is blocked, but canvas/WebGL/audio/font/device-kind
  fingerprinting remains; `enumerateDevices()` still listed device kinds (labels hidden).
- **Modals/fullscreen:** headless Chrome can suppress dialogs and may not grant
  fullscreen even when permitted; re-test in headed Chrome/Firefox/Safari before making
  product claims.
- **Cross-browser:** only Chromium 158 was tested. Firefox/Safari enforce XFO/CSP and
  sandbox similarly, but error UI, storage partitioning, permission policy, downloads
  and fullscreen differ. Test the actual browser matrix before shipping.
- **Iframe CSP attribute / credentialless:** not relied on; browser support is uneven.

---

## 7. Artifacts

PoC (temporary, outside the repo):

```text
C:\Users\dev\AppData\Local\Temp\opencode\iframe-browser-poc\
  server.mjs           host :7811 + remote :7812
  host.html            sandboxed host, message validation, compat grid
  site\hostile.html    attack battery + gesture button
  escape.html          same-origin / allow-same-origin escape test
  drive.mjs            Chrome/CDP driver
  survey.mjs           real-site header sample
  results.json         per-scenario results
  events.jsonl         host/server report log
  shots\01-attack-sandbox.png
  shots\04-escape-same-origin.png
  shots\06-compat.png             9-case framing matrix
  shots\09-input-isolation.png    keyboard/pointer isolation
```

Screenshots worth looking at:

- `shots\06-compat.png` — normal, XFO DENY, CSP none, SAMEORIGIN, CSP self, CSP allows
  host, report-only, invalid ALLOWALL and JS frame-buster in one grid. Refused frames are
  blank with a broken-page glyph; `load` still fired.
- `shots\04-escape-same-origin.png` — host secret/token changed to `PWNED`, sandbox
  attribute removed, host global called.
- `shots\09-input-isolation.png` — 4 keydowns in the iframe, 0 in the host; 1 pointerdown
  in the iframe, 0 in the host.

This probe touched no app files and nothing was committed. Pre-existing worktree changes
were left alone.
