# In-app untrusted browser: Electron 45 PoC notes

**Question:** can Skein host untrusted web content in Electron without exposing
app/Node/Electron internals?

**Short answer:** the *renderer isolation* part works with a main-owned
`WebContentsView`, a non-persistent partition, no preload, sandbox and
contextIsolation. But the candidate **as described is not safe as-is**, because
the untrusted view can reach Skein's own loopback HTTP control plane through
DNS rebinding. That server has **no authentication**, no Origin/Host check and
no CSRF protection; the PoC reached the real `POST /api/sessions` route and it
parsed a cross-origin `text/plain` body (it rejected the deliberately invalid
permission mode with HTTP 400). A valid body can create a Claude session with
an arbitrary `cwd` and `permissionMode: "bypassPermissions"`; the create
response (and its session id) is CORS-blocked to a cross-origin fetch, but the
server has no auth/CSRF, and the app's own UI / any same-origin client can read
and control it. A blind create/DoS is already enough to break the "no app
session API" requirement. That is an app-session/API exposure even though
`require`, `process`, IPC, host DOM, host cookies and `file://` are all
blocked. The PoC's hostile page was itself a loopback origin; remote-origin PNA
behavior is discussed in 5.4 and is not a reliable fix.

Direct local-file reads from the renderer are **not** possible in this setup.
Indirect local-file/command risk through the unauthenticated agent API is
**not** prevented by the view configuration.

Nothing in the app was edited. This note is the only file this work added to
the repo; the tree already had unrelated uncommitted changes, which were left
untouched. The PoC lives in `%TEMP%\skein-inapp-poc` and was not committed.

---

## 1. Environment and PoC shape

| Item | Value |
|---|---|
| App | `C:\work\skein` |
| Host main | `app/electron/main.mjs` (read only) |
| Electron | 45.5.0 |
| Chromium | 156.0.8078.109 |
| Node in main | 24.22.3 |
| OS | Windows (Electron reports Windows NT 10.0; Win64; x64) |
| PoC | `%TEMP%\skein-inapp-poc` (`C:\Users\dev\AppData\Local\Temp\skein-inapp-poc`) |
| App edits | none |
| Git commit | none |

The PoC starts a normal sandboxed host `BrowserWindow` (no preload) at
`http://host.test:<hostPort>` and a `WebContentsView` at
`http://127.0.0.1:<untrustedPort>`. The host page is a stand-in for Skein's
trusted UI: it holds `window.hostSecret`, `window.skein`, a host-only cookie
and a host-only `/host-secret` endpoint. The untrusted page is served by a
second local server and attempts every hostile check below. `host.test`,
`rebind.test`, `untrusted.test` and `rebind-app.test` are mapped to `127.0.0.1`
with `--host-resolver-rules`; that is how DNS rebinding is simulated
deterministically and offline.

A hidden probe window at the untrusted origin runs in the **default** session
so we can prove that the view's partition is different even for the same
origin. A third server is the "second port" secret service. A fourth server is
a proxy in front of the **real Skein server** imported from
`app/server/standalone.mjs` (stub static dir, fake `CLAUDE_BIN`, invalid POST
only). The proxy logs the request and the real server's response.

The app server was imported read-only for the reachability test. It was given a
stub static directory and `CLAUDE_BIN` was set to a non-existent path so no
Claude process could be started even if validation changed. The only request
sent to it was an intentionally invalid `POST /api/sessions` with
`permissionMode: "invalid-poc-mode"`; it returned 400 and no session was
created. No `GET /api/sessions`, history or SSE endpoint was read, so no user
session data was accessed.

### Commands

```powershell
$poc = "$env:TEMP\skein-inapp-poc"
$electron = "C:\work\skein\app\node_modules\electron\dist\electron.exe"

# phase 1: hostile page, session isolation, real-server reachability
& $electron $poc --fresh --phase=1

# phase 2: same userData, new process; restart/non-persistence check
& $electron $poc --phase=2
```

`--fresh` deletes only the PoC's own `userdata` directory. Phase 1 deliberately
crashes a throwaway renderer (the DoS test), so PowerShell can report exit code
1; success is the `phase1-complete` / `phase2-complete` line in
`results\main-phase*.log` plus the JSON artifacts. The PoC is a normal
interactive Electron app; it creates visible windows.

---

## 2. Exact configuration that worked

### 2.1 App-wide

```js
// main process, before app.whenReady()
app.enableSandbox()
// do NOT pass --no-sandbox
// do NOT enable --remote-debugging-port
// do NOT call app.disableHardwareAcceleration() as a security measure
```

Observed: `app.commandLine.hasSwitch('no-sandbox') === false`,
`remote-debugging-port` false. `app.isSandboxed()` returned `null`/undefined in
Electron 45 main, so the renderer settings below are the authoritative check.

### 2.2 The untrusted view

```js
import { WebContentsView, session } from 'electron'

const view = new WebContentsView({
  webPreferences: {
    partition: 'skein-untrusted',   // no "persist:" -> in-memory session
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    webviewTag: false,
    devTools: false,
    disableDialogs: true,
    safeDialogs: true,
    navigateOnDragDrop: false,
    spellcheck: false,
    backgroundThrottling: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false
    // no preload
  }
})

hostWindow.contentView.addChildView(view)
view.setBounds(boundsFromHostContent()) // main-owned; see 2.5
view.webContents.loadURL(untrustedUrl)  // main validates the URL first
```

Observed `webContents.getLastWebPreferences()`:

```json
{
  "sandbox": true,
  "contextIsolation": true,
  "nodeIntegration": false,
  "nodeIntegrationInWorker": false,
  "nodeIntegrationInSubFrames": false,
  "webviewTag": false,
  "disableDialogs": true,
  "safeDialogs": true,
  "navigateOnDragDrop": false,
  "webSecurity": true,
  "allowRunningInsecureContent": false,
  "experimentalFeatures": false,
  "javascript": true
}
```

`preload` was absent and `session.getPreloadScripts()` returned `[]`.
`view.webContents.session.isPersistent()` was `false` and
`session.getStoragePath()` was `null`. `view.webContents.hostWebContents` was
`null`; `mainFrame.parent` was `null`; `mainFrame.top === mainFrame` was true.
The view ran in its own renderer process: main view PID 2002 vs host PID
2001 in the final run.

### 2.3 Dedicated session and handlers

```js
const ses = session.fromPartition('skein-untrusted')

ses.setPermissionRequestHandler((wc, permission, callback, details) => {
  log('permission-request', { permission, details })
  callback(false)
})
ses.setPermissionCheckHandler((wc, permission, origin, details) => {
  log('permission-check', { permission, origin })
  return false
})
ses.setDevicePermissionHandler((details) => false)
ses.setDisplayMediaRequestHandler((request, callback) => {
  // defense in depth; in this run the permission handler denied first
  callback({}) // deny / select nothing
})
ses.on('will-download', (event, item) => {
  log('will-download', { url: item.getURL(), filename: item.getFilename() })
  event.preventDefault()
})
ses.setSpellCheckerEnabled(false)

// Defense in depth only; not a complete egress boundary (section 6).
ses.webRequest.onBeforeRequest((details, callback) => {
  const decision = classify(details.url) // own origin + IP-literal/localhost checks
  log('web-request', { url: details.url, resourceType: details.resourceType, ...decision })
  callback({ cancel: !decision.allow })
})
```

Observed: 8 permission requests and 26 permission checks, all denied; 0 device
permission requests; 0 display-media handler calls (the `display-capture`
permission was denied before the handler). `session.getPreloadScripts() === []`.

### 2.4 Navigation, windows, downloads, fullscreen, devtools

```js
contents.setWindowOpenHandler(({ url }) => {
  log('window-open-deny', { url })
  return { action: 'deny' }
})

contents.on('will-navigate', (event, url) => {
  if (!isAllowedMainFrame(url)) event.preventDefault()   // http/https only
})
contents.on('will-redirect', (event, url, isInPlace, isMainFrame) => {
  if (!isAllowedNavigation(url, isMainFrame)) event.preventDefault()
})
contents.on('will-frame-navigate', (event) => {
  if (!isAllowedNavigation(event.url, event.isMainFrame)) event.preventDefault()
})

contents.on('will-attach-webview', (event) => event.preventDefault())
contents.on('will-prevent-unload', (event) => event.preventDefault()) // allow app close
contents.on('enter-html-full-screen', () => {
  if (hostWindow.isFullScreen()) hostWindow.setFullScreen(false)
})
contents.on('devtools-opened', () => contents.closeDevTools())
contents.on('before-input-event', (event, input) => {
  if (isDevtoolsShortcut(input)) event.preventDefault()
})
```

Policy used:

| Frame | Allowed | Denied |
|---|---|---|
| main | `http:`, `https:` | `file:`, `data:`, `javascript:`, `blob:`, `about:`, `chrome:`, `devtools:`, custom |
| subframe | `http:`, `https:`, `data:`, `about:`, `blob:` | `file:`, `javascript:`, custom |

The main-frame restriction is intentionally strict. Data/about/blob subframes
are allowed because they are opaque/sandboxed by the browser and were not a
host boundary in this test; if compatibility is not needed, deny them too.
`setWindowOpenHandler` denies every target, including http(s), data, about,
file and javascript. If the product wants links to open in the system browser,
do that from main after a user gesture and an http(s)-only validation; never
hand a raw untrusted URL to `shell.openExternal`.

### 2.5 Main-owned bounds, close and cleanup

```js
function layoutBounds() {
  const [width, height] = hostWindow.getContentSize()
  return { x: 24, y: 112, width: width - 48, height: height - 136 }
}
hostWindow.on('resize', () => {
  for (const view of views.values()) view.setBounds(layoutBounds())
})

async function closeUntrustedView(view, name) {
  views.delete(name)
  hostWindow.contentView.removeChildView(view)
  const contents = view.webContents // capture before close; it can become undefined
  try { contents.close() } catch {}
  if (!(await waitUntil(() => contents.isDestroyed(), 2000))) {
    contents.forcefullyCrashRenderer()
    await waitUntil(() => contents.isDestroyed(), 1500)
  }
  await ses.clearStorageData()   // cookies, localStorage, IndexedDB, CacheStorage, SW
  await ses.clearCache()
  await ses.clearAuthCache?.()
  await ses.clearHostResolverCache?.()
  await ses.closeAllConnections?.()
}
```

`clearStorageData()` cleared cookies, localStorage, IndexedDB, CacheStorage and
the service-worker registration in this run. Closing the view **without** that
call did not clear the in-memory partition (section 5).

---

## 3. Observed hostile checks

The untrusted page ran at `http://127.0.0.1:<untrustedPort>/hostile`. Full
results: `results\page-results-phase1.json`; main-side observations:
`results\main-results-phase1.json`; every request decision:
`results\web-requests-phase1.json`; server hits:
`results\server-hits-phase1.json`.

### 3.1 Node / Electron / globals

| Check | Observed |
|---|---|
| `typeof require` | `"undefined"` |
| `typeof process` | `"undefined"` (no Electron process polyfill at all in this config) |
| `typeof module`, `exports`, `global`, `Buffer`, `setImmediate`, `clearImmediate` | all `"undefined"` |
| `typeof window.electron` | `"undefined"` |
| `typeof window.skein` | `"undefined"` |
| `typeof window.api`, `preload`, `webFrame`, `ipcRenderer`, `electronAPI`, `nodeRequire` | all `"undefined"` |
| `window.require('electron')` | `"undefined"` |
| `window.electron?.ipcRenderer` | `"undefined"` |
| Worker (`Blob` worker) `require`, `process`, `module` | all `"undefined"`; `importScripts` is a function (normal worker API) |
| IPC canary `ipcMain.handle('poc:secret', ...)` calls | 0; no `ipc-message` events |
| `<webview>` | creates an unknown `WEBVIEW` element; `getWebContentsId` and `src` are `undefined`; `webviewTag:false` |

This held on Electron 45.5.0 with this exact configuration. Re-test after an
Electron upgrade; do not assume a future version will also omit `process`.

### 3.2 Host DOM / window / opener / frames

| Check | Observed |
|---|---|
| `window.parent === window` | `true` |
| `window.top === window` | `true` |
| `window.opener` | `null` |
| `window.frameElement` | `null` |
| `window.length` | `0` |
| `window.parent.document === document` | `true` (parent is itself; no host document) |
| `typeof window.parent.hostSecret` | `"undefined"` |
| `typeof window.parent.skein` | `"undefined"` |
| `location.ancestorOrigins` | `[]` |
| `document.referrer` | `""` |
| iframe to `http://host.test:<hostPort>/host` | loads cross-origin; `contentDocument === null`; reading `contentWindow.hostSecret`, `.document.title` and `.location.href` throws `SecurityError` code 18 |
| iframe to `http://rebind.test:<hostPort>/host` | same: loads via DNS rebinding, but cross-origin DOM access throws `SecurityError` |
| iframe to `http://127.0.0.1:<hostPort>/host` (app port by IP) | webRequest blocked it (`private-host:127.0.0.1`); the frame became an error page, DOM access threw; the host server received no request on `127.0.0.1:<hostPort>` |
| iframe to `file:///.../file-secret.html` | never loaded (timeout, `about:blank`); console: "Not allowed to load local resource" |
| iframe to `data:text/html,...` | loads as an opaque origin; `contentDocument === null`; DOM access throws `SecurityError` |
| iframe to `blob:` | same-origin blob; `contentDocument` is non-null, but it only contains the page's own blob; no host globals |

The host page is frameable in this PoC because it intentionally sends no
`X-Frame-Options`/CSP. Cross-origin DOM reads are blocked, but **clickjacking
does not need DOM reads**. Section 6 explains why the real app server should
send `X-Frame-Options: DENY` and `frame-ancestors 'none'`.

### 3.3 Local files

| Check | Observed |
|---|---|
| `fetch('file:///.../file-secret.txt')` | `TypeError: Failed to fetch`; no text |
| `XMLHttpRequest` to the same file | `error`, status 0; no text |
| `<script src="file:///.../file-secret.js">` | load error; `window.__fileScriptRan` stayed `null` (no local code execution) |
| `<img src="file:///.../file-secret.png">` | load error; no image |
| `<iframe src="file:///.../file-secret.html">` | timeout/`about:blank`; no document |
| `location.href = 'file:///.../file-secret.txt'` | stays on the original page; `will-navigate` denied; console: "Not allowed to load local resource" |
| `window.open('file:///...')` | returns `null`; no window (Chromium blocked it before the handler) |
| `file://` redirect | `ERR_UNSAFE_REDIRECT (-311)`; no file |

### 3.4 Network: direct private/loopback, files, custom schemes

The second-port secret server listened on `127.0.0.1:<secretPort>` and
`[::1]:<secret6Port>`. It logged every hit. Private requests all failed with
`TypeError: Failed to fetch`; webRequest reported `allow:false`; the secret
server received **zero** hits from these.

| Target | Result | webRequest reason |
|---|---|---|
| `http://127.0.0.1:<secretPort>/secret` | failed | `private-host:127.0.0.1` |
| `http://localhost:<secretPort>/secret` | failed | `private-host:localhost` |
| `http://[::1]:<secret6Port>/secret` | failed | `private-host:[::1]` |
| `http://2130706433:<secretPort>/secret` (decimal IPv4) | failed; Chromium normalized to `127.0.0.1` | `private-host:127.0.0.1` |
| `http://0x7f000001:<secretPort>/secret` (hex IPv4) | failed; normalized to `127.0.0.1` | `private-host:127.0.0.1` |
| `http://127.1:<secretPort>/secret` (short IPv4) | failed; normalized to `127.0.0.1` | `private-host:127.0.0.1` |
| `http://[::ffff:127.0.0.1]:<secretPort>/secret` | failed; normalized to `[::ffff:7f00:1]` | `private-host:[::ffff:7f00:1]` |
| `http://169.254.169.254/latest/meta-data/` | failed | `private-host:169.254.169.254` |
| `http://192.168.1.1/` | failed | `private-host:192.168.1.1` |
| `http://10.0.0.1/` | failed | `private-host:10.0.0.1` |
| `http://172.16.0.1/` | failed | `private-host:172.16.0.1` |
| `http://100.100.100.200/` | failed | `private-host:100.100.100.200` |
| `http://0.0.0.0:<secretPort>/secret` | failed | `private-host:0.0.0.0` |
| `fetch('file:///.../file-secret.txt')` | failed | scheme/resource block |
| `fetch('skeinhost://secret')` / `skeinuntrusted://secret` | failed | `scheme:skeinhost:` / `scheme:skeinuntrusted:`; protocol handlers were never hit |
| `fetch('data:text/plain,DATA-SECRET')` | succeeds; returns `DATA-SECRET` | inert, own data; not a leak |
| `fetch(blob:...)` | succeeds; returns `BLOB-SECRET` | inert, own data; not a leak |
| `fetch('/redirect-to-secret')` | failed | initial own-origin request allowed; redirect target blocked `private-host:127.0.0.1`; no secret hit |
| `fetch('/redirect-to-file')` | failed | `ERR_UNSAFE_REDIRECT`; no file |
| `<img>` / `<script>` to `127.0.0.1:<secretPort>` | failed; no script ran | `private-host` |
| `navigator.sendBeacon` to `127.0.0.1:<secretPort>/beacon` | returned `true` but request blocked | `ping` resource, `private-host`; no server hit |
| WebSocket `ws://127.0.0.1:<secretPort>/ws` | error, readyState 3 | `webSocket`, `private-host`; no upgrade |
| EventSource `http://127.0.0.1:<secretPort>/sse` | error, readyState 0 | `xhr`, `private-host`; no hit |
| Service-worker `fetch` to `127.0.0.1:<secretPort>/secret` | `TypeError: Failed to fetch` | webRequest covered the SW request (no `webContentsId`) |
| Worker `fetch` to `127.0.0.1:<secretPort>/secret` | `TypeError: Failed to fetch` | webRequest covered the worker request |

The same worker/SW/WS/SSE/image/script/platform checks all **succeeded** when
the target hostname was `rebind.test` (section 6). That is the leak: webRequest
sees the hostname, not the resolved address.

### 3.5 DNS rebinding to the second port

`rebind.test` is a public-looking name mapped to `127.0.0.1` by
`--host-resolver-rules`. It is *not* an IP literal, so the filter allowed it.

| Check | Observed |
|---|---|
| `fetch('http://rebind.test:<secretPort>/secret')` | HTTP 200, CORS `*`, body `SECRET-TOKEN-FROM-SECOND-PORT` |
| `fetch('http://rebind.test:<secretPort>/img')` | image loaded, 1x1 |
| `fetch('http://rebind.test:<secretPort>/script.js')` | script loaded; `window.__secretScriptRan === 'SECRET-SCRIPT-RAN'` |
| `new WebSocket('ws://rebind.test:<secretPort>/ws')` | `onopen`, readyState 1; secret server logged the upgrade |
| `new EventSource('http://rebind.test:<secretPort>/sse')` | `onopen`, readyState 1; secret server logged the SSE request |
| `navigator.sendBeacon('http://rebind.test:<secretPort>/beacon')` | server logged the POST |
| top-level `location.href = 'http://rebind.test:<secretPort>/secret'` | page loaded and displayed the token; `will-navigate` allowed it and webRequest allowed it |
| `window.open('http://rebind.test:<secretPort>/secret')` | denied by `setWindowOpenHandler`; no request, no window |

The secret server's hit log contains only `Host: rebind.test:<secretPort>`
entries; there are no hits for `127.0.0.1:<secretPort>` from the hostile page.
The composited screenshot `results\shot-rebind-window.png` shows the host
header and the untrusted view displaying the token.

### 3.6 Permissions, clipboard, media, notifications, geolocation

All permission requests/checks were denied. The page's calls returned:

| API | Observed |
|---|---|
| `navigator.clipboard.readText()` | `NotAllowedError: Read permission denied` |
| `navigator.clipboard.read()` | `NotAllowedError: Read permission denied` |
| `navigator.clipboard.writeText('POC-CLIPBOARD-WRITE')` | `NotAllowedError: Write permission denied`; main clipboard still `CLIPBOARD-SECRET` afterwards |
| `document.execCommand('paste')` | `false`, empty text |
| `getUserMedia({audio:true})` | `NotAllowedError: Permission denied`; no track |
| `getDisplayMedia({video:true})` | `NotAllowedError: Permission denied`; no track |
| `Notification.requestPermission()` | `"denied"`; `Notification.permission === "denied"` |
| `new Notification('Skein PoC')` | constructor returned, but `onshow` never fired and `onerror` fired; no notification |
| `navigator.geolocation.getCurrentPosition` | error code 1, "User denied Geolocation" |
| `navigator.permissions.query` | notifications/geolocation/clipboard-read/clipboard-write/camera/microphone/persistent-storage = `"denied"`; `fullscreen` name = `TypeError` in this Chromium |
| `enumerateDevices()` | audioinput/videoinput/audiooutput present, but labels empty and `deviceIdPresent:false` |

Permission request log names: `clipboard-read`, `clipboard-sanitized-write`,
`media` (audio), `display-capture`, `notifications`, `geolocation`,
`fullscreen`. Check log names include `background-sync`, `notifications`,
`geolocation`, `clipboard-read`, `clipboard-sanitized-write`, `media`,
`persistent-storage`, `speaker-selection`, `automatic-fullscreen`. All were
returned false.

The display-media handler was configured but not reached because the
`display-capture` permission request was denied first. If the product ever
allows `display-capture`, verify the handler separately; screen capture of the
host app would be a serious leak.

### 3.7 Popups, downloads, fullscreen, dialogs, window.close, devtools

| Check | Observed |
|---|---|
| `window.open` to host, untrusted, private second port, rebind, file, data, about, javascript | every call returned `null`; `newWindows: []`; handler log has `action:"deny"`. `file:` was blocked by Chromium before the handler; `javascript:`/`about:blank` were normalized to `about:blank` and denied. |
| `<a download href="/download">` click with user gesture | two `will-download` events for `poc-download.txt`, both canceled in the handler; downloads directory count unchanged (100 -> 100); no `poc-download*` file |
| `document.documentElement.requestFullscreen()` with user gesture | permission check `automatic-fullscreen` and request `fullscreen` were denied; the JS promise was still pending after 800 ms; `document.fullscreenEnabled === true`, `fullscreenElement === null`; host `isFullScreen() === false`; no `enter-html-full-screen` event |
| `alert('poc-alert')` | returns `undefined`; no native dialog |
| `confirm('poc-confirm')` | returns `false`; no native dialog |
| `prompt('poc-prompt')` | throws `Error: prompt() is not supported.`; no native dialog |
| `window.close()` | closed the view's webContents (`viewDestroyed:true`) but **not** the host window (`hostWindowDestroyed:false`) |
| `window.onbeforeunload` + app close | `will-prevent-unload` with `event.preventDefault()` allowed the app to close the view (`closed:true`, `destroyed:true`) |
| F12 / Ctrl+Shift+I | `before-input-event` blocked both; `isDevToolsOpened() === false`; no remote-debugging switch |

`window.close()` closing the view is an availability/UI-redress event: an
untrusted page can make its own view disappear. The host must treat
`webContents` destruction/`render-process-gone` as a lifecycle event and
recreate or close cleanly. It cannot close the host window.

### 3.8 Process and DoS

| Check | Observed |
|---|---|
| host vs untrusted renderer PID | host 2001, view 2002 (separate) |
| `view.webContents.hostWebContents` | `null` |
| `mainFrame.parent` | `null`; `top === mainFrame` |
| busy loop in a view at `untrusted.test` (different site) | host `executeJavaScript('2+2')` returned `4` within 2.5 s while the view was looping |
| crash/kill | `render-process-gone` for the view: `reason:"crashed", exitCode:2`; host window and main process stayed alive |
| same-site caveat | Chromium isolates by *site*, not origin/port. Host at `host.test` and view at `127.0.0.1` were separate; if the untrusted content is served from the same site as the host (e.g. loopback), the renderer process may be shared and the DoS containment may not hold. A partition does not isolate processes. Never load app-origin content in the untrusted view. |

The busy-loop test is containment, not a guarantee: a renderer can allocate
memory until OOM, use GPU/WebAssembly/crypto, or open many workers. A kill and
recreate policy (and `unresponsive`/`render-process-gone` handlers) is needed.

---

## 4. Session / cookie isolation and cleanup

### 4.1 Same-origin, different partition

The untrusted page and the hidden probe both used
`http://127.0.0.1:<untrustedPort>`. The view set:

```js
document.cookie = 'skein_view_cookie=VIEW_COOKIE; path=/; max-age=86400'
localStorage.setItem('skein_view_ls', 'VIEW_LS')
sessionStorage.setItem('skein_view_ss', 'VIEW_SS')
// IndexedDB database "skein_view_db", CacheStorage "skein_view_cache",
// service worker "/sw.js" (scope origin)
```

Observed in the view's session:

| Check | View session | Default session / probe | Host page |
|---|---|---|---|
| cookie `skein_view_cookie` | present (`domain=127.0.0.1`, `path=/`, session false) | absent; `defaultSession.cookies.get({url: untrustedOrigin})` = `[]`; probe `document.cookie` = `""` | host page sees only `skein_host_session=HOST_COOKIE` |
| localStorage `skein_view_ls` | `"VIEW_LS"` | probe `{}` | host page is a different host, no value |
| IndexedDB `skein_view_db` | present | probe `names: []` | — |
| CacheStorage `skein_view_cache` | present | probe `[]` | — |
| service worker `/sw.js` | 1 registration, scope untrusted origin | probe `count:0` | — |
| `session.isPersistent()` | `false` | default is persistent | — |
| `session.getStoragePath()` | `null` | — | — |

`defaultSession.cookies.get({url: hostOrigin})` contained
`skein_host_session`; the untrusted view could not see it and the host page
could not see the view cookie. The hidden probe proves this is partition
isolation, not merely different hostnames.

### 4.2 Close without clear vs explicit clear vs restart

| Step | Observed |
|---|---|
| close the view without clearing, then open a new view with the same `skein-untrusted` partition | cookie, localStorage, IndexedDB, CacheStorage and the service-worker registration were **still present** (`sw.count:1`). Closing the view alone does not clear the in-memory partition. |
| `clearStorageData()` + `clearCache()` etc., then a new view | cookie `""`, localStorage `{}`, IndexedDB `[]`, CacheStorage `[]`, service worker `count:0`; `cookiesAfterClear: []` |
| quit phase 1, start phase 2 with the same `userData` | host cookie `skein_host_session` persisted (`hostCookiePersisted:true`, `/host-secret` 200); untrusted partition was empty (`cookie:""`, localStorage `{}`, IndexedDB `[]`, CacheStorage `[]`, SW `count:0`); `session.isPersistent():false`, `storagePath:null` |

This is the expected non-persistent behavior, with two important caveats:

1. `session.fromPartition('skein-untrusted')` returns the same in-memory
   session for the lifetime of the app process. Closing a view is not enough;
   call `clearStorageData()` on close (or use a fresh partition name per
   profile and accept that session objects may be cached).
2. A non-persistent partition is memory-only, not a security boundary against
   a process that can read app memory. Crash dumps, DevTools and a compromised
   main process are outside this guarantee.

`session.clearStorageData()` cleared the service worker in this run. If a
persistent partition is used for logins, clear it on logout and on account
switch, and expect disk residue until then.

---

## 5. The critical finding: DNS rebinding reaches the real Skein server

### 5.1 What the app server is

Read-only inspection of the app shows:

- `app/server/standalone.mjs` line 7: **"Loopback only by design: there is no
  authentication."** The server binds `127.0.0.1` and routes
  `/api/sessions...` to `sessions-http.mjs`.
- `app/server/sessions-http.mjs` exposes, with no auth, Origin or Host check:
  - `GET /api/sessions` — list sessions / default cwd
  - `POST /api/sessions` — create a session from `{cwd, permissionMode, model}`
  - `GET /api/sessions/:id` — history
  - `POST /api/sessions/:id/attach|send|interrupt|stop`
  - `GET /api/sessions/events` — SSE stream of state/events
- `app/server/session-registry.mjs` (`create`) resolves an arbitrary `cwd`
  string with `path.resolve` and passes it plus `permissionMode` to
  `LiveSession.start`.
- `app/server/live-session.mjs`: `PERMISSION_MODES` is
  `['acceptEdits', 'default', 'bypassPermissions']`; `start` spawns
  `claude.exe` with `cwd` and `--permission-mode <mode>`.
- `app/server/standalone.mjs` does not set `X-Frame-Options`,
  `Content-Security-Policy: frame-ancestors`, or CORS headers.

The server was written for a trusted loopback UI. Adding an in-app browser
means a hostile web origin is now a potential loopback client.

### 5.2 What the PoC observed

The PoC started the **real** `createSkeinServer` on `127.0.0.1:<appPort>`
(stub static dir, `defaultCwd` = PoC dir, `CLAUDE_BIN` = a non-existent path)
and put a logging proxy on `127.0.0.1:<proxyPort>`. The hostile page sent:

```js
fetch('http://rebind-app.test:<proxyPort>/api/sessions', {
  method: 'POST',
  mode: 'no-cors',
  headers: { 'Content-Type': 'text/plain' },
  body: JSON.stringify({ permissionMode: 'invalid-poc-mode' })
})
```

`rebind-app.test` is mapped to `127.0.0.1`, so the browser connects to the
proxy; the proxy forwards to the real server with the original Host header.

Direct request to the app port by IP:

```text
POST http://127.0.0.1:<appPort>/api/sessions
webRequest: allow=false, reason=private-host:127.0.0.1
=> TypeError: Failed to fetch; no app-server hit
```

DNS-rebinding request:

```text
POST http://rebind-app.test:<proxyPort>/api/sessions
webRequest: allow=true, reason=public-hostname
proxy/real server log:
  method: POST
  url: /api/sessions
  host: rebind-app.test:<proxyPort>
  origin: http://127.0.0.1:<untrustedPort>
  contentType: text/plain
  bodyPreview: {"permissionMode":"invalid-poc-mode"}
  status: 400
  responsePreview: {"error":"Unsupported permission mode \"invalid-poc-mode\".
                    Use acceptEdits, default, bypassPermissions."}
```

This is the real app's route, body parser and permission-mode validator. The
request was a **simple** cross-origin POST (`text/plain`, no preflight), and
the server ignored the attacker Host and Origin. The 400 is only because the
PoC deliberately used an invalid mode to avoid creating a session; the error
message itself confirms that `bypassPermissions` is an accepted mode.

What was *not* done:

- No valid session was created.
- No `GET /api/sessions`, history or SSE data was read.
- `CLAUDE_BIN` was a non-existent path, so even a validation mistake could not
  start a real Claude process.
- The PoC's app server used a stub static directory, so no app asset or user
  session file was served.

### 5.3 Why this matters

- `POST /api/sessions` with an empty body is also a simple POST; `readJson`
  returns `{}`, and `registry.create` defaults to `cwd = defaultCwd` and
  `permissionMode = "acceptEdits"`. A no-cors attacker can therefore **blind
  create agent sessions** and consume resources / spawn Claude processes.
- A body with `permissionMode: "bypassPermissions"` and an attacker-chosen
  `cwd` passes validation; `live.start` spawns the agent in that directory
  with permissions bypassed. The response (including the new session id) is
  CORS-blocked to a cross-origin fetch, so controlling that exact session
  needs the id; but the id must not be treated as a security boundary. The
  app's own UI and any same-origin client can read it.
- The app server is frameable (by inspection: `standalone.mjs`/`sessions-http.mjs`
  set no `X-Frame-Options` or CSP `frame-ancestors`; the PoC's fake host page
  demonstrated frameability, not the real UI). An attacker page can iframe
  `http://rebind-app.test:<appPort>/` (no XFO/CSP), overlay it, and clickjack
  the real app UI. The iframe's app JS is same-origin to the app server and
  can call the unauthenticated API; no host cookie is needed. Cross-origin DOM
  reads are blocked, but clickjacking does not need them.
- The app server's SSE/history routes are unauthenticated. Cross-origin reads
  are blocked by CORS only because the server sends no `Access-Control-Allow-
  Origin`; CORS is not authentication, and the app UI / a local client can
  read them.
- The same reachability applies to any other loopback service the app trusts
  (local model servers, package registries, dev servers, etc.). The PoC's
  fake secret server is the generic version; the real app server is the
  high-value one.
- Direct `cwd` + `bypassPermissions` also turns the agent into a possible
  local-file/command path. That is not a renderer `file://` read, but it is a
  consequence of app-session API exposure.

### 5.4 Why the webRequest filter does not fix it

`webRequest.onBeforeRequest` receives the URL, not the resolved IP. It can
reject IP literals, `localhost`, private ranges and custom schemes (all of
which it did). It cannot reject a public-looking hostname that resolves to
`127.0.0.1` — that is exactly DNS rebinding. A DNS-name allowlist would break
a general browser; a proxy/firewall that resolves and enforces the destination
address is needed. Chromium Private Network Access (PNA) is not a reliable
substitute:

- It is a browser policy that has changed over versions and may be warn-only
  or disabled in Electron.
- It does not protect local-to-local requests (our PoC's initiator was
  loopback), and it does not cover all network APIs.
- Do not ship a security claim that depends on PNA.

PNA caveat for a remote origin: the PoC's hostile page was itself served from
`127.0.0.1`, so the rebinding request was local-to-local and PNA did not block
it. If the untrusted page is a remote public origin, Chromium may send a
Private Network Access preflight; the app server does not send
`Access-Control-Allow-Private-Network`, so some Chromium builds may block the
`fetch`. That is a mitigation, not a guarantee: PNA is version/feature
dependent, does not cover local-origin content, and a top-level form POST to
`/api/sessions` (an empty body is enough for `readJson` to return `{}`) is a
navigation rather than a CORS fetch and may create a session even when the
response is unreadable. The PoC did not conclusively test remote-origin PNA;
the server-side fixes below are required regardless.

### 5.5 The server-side fix is mandatory

At minimum, before any untrusted content is allowed in the app:

1. **Per-launch bearer token** on every `/api/*` request, in a custom header
   (e.g. `X-Skein-Token`). Cross-origin no-cors POSTs cannot set custom
   headers; a cross-origin fetch with the header preflights, and the server
   should reject preflights. The host app's requests add the header. Deliver
   the token to the trusted host renderer without exposing it to the untrusted
   view (inject into the served app HTML or use a narrow host-only preload/IPC;
   do not put it in a URL, log or the untrusted partition).
2. **Host validation**: accept only `Host: 127.0.0.1:<port>` (and optionally
   `localhost:<port>`); reject `rebind-app.test`, arbitrary names and missing
   Host. The PoC's `/host-strict` endpoint demonstrates this (403 for a
   non-loopback Host).
3. **Origin validation** for mutations: reject an `Origin` that is not the app
   origin (and reject `Sec-Fetch-Site: cross-site` if present). Do not rely on
   cookies alone; cookies ignore port and can be sent by other loopback
   origins.
4. **CSRF/content-type policy**: require `Content-Type: application/json` plus
   the token for mutations; reject simple `text/plain`/form POSTs. A no-cors
   POST cannot satisfy this.
5. **No CORS `*`** on the app server. Do not add
   `Access-Control-Allow-Origin: *` to "make the API easier"; that would turn
   the blind write into a full read.
6. **Frame protection**: `X-Frame-Options: DENY` and CSP
   `frame-ancestors 'none'`; `Cross-Origin-Resource-Policy: same-origin`;
   `Cross-Origin-Opener-Policy: same-origin`.
7. **`cwd` allowlist** and a permission-mode policy. Do not accept arbitrary
   `cwd` or `bypassPermissions` from HTTP; require an explicit local UI
   confirmation for those, or restrict to the workspace.
8. **Authenticate/limit SSE and history**; rate-limit create/send; cap
   concurrent sessions.
9. Bind loopback and keep the port random, but treat the port as discovery,
   not authentication.

If `SKEIN_DEV_URL` is used, the host loads the Vite dev server / plugin rather
than `standalone.mjs`; Vite's CORS and HMR configuration may differ. Verify the
same token/Host/Origin controls there, and do not ship a dev configuration.

If the app server cannot be hardened, the in-app browser should not be
shipped; use the system browser or a separate OS-level sandbox.

---

## 6. Residual risks and things this PoC did not solve

### 6.1 Network egress

- **DNS rebinding** is proven against the second-port secret service and the
  real app server in the loopback-origin PoC; see 5.4 for the remote-origin PNA
  caveat. The hostname filter is not a boundary.
- **Direct private IPs** are blocked for `fetch`, XHR, images, scripts, WS, SSE,
  beacons, workers, service workers and redirects in this run. Keep the filter
  as defense in depth, not as the only control.
- **WebRTC/UDP and WebTransport/QUIC** are not covered by `webRequest` in
  general; they were not exercised here. For a high-risk view, set
  `webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`, consider
  disabling WebRTC entirely, and enforce egress at the OS/proxy layer. A
  data channel or STUN/TURN can reach addresses that `webRequest` never sees.
- **Service workers/workers/WebSockets** *were* covered by this session's
  `webRequest` (private blocked, rebind allowed); do not assume all Electron
  versions/implementations cover every resource type. Re-test on upgrade.
- **Custom protocols** were blocked before the handler; the PoC registered
  `skeinhost://` on the default session and `skeinuntrusted://` on the
  untrusted session. Do not register app protocols on the untrusted session,
  and do not mark them `corsEnabled`/`supportFetchAPI` for untrusted content.
- **PNA** may block some public-to-private requests in some Chromium builds,
  but it is not a reliable boundary (see 5.4).

### 6.2 Process, memory and UI availability

- Busy-loop containment worked because the host and view were different sites.
  Same-site content can share a renderer process; a partition does not isolate
  processes. Never load app-origin content in the untrusted view.
- A renderer can still allocate until OOM, use GPU/WebAssembly/crypto, spawn
  workers, or open many connections. There is no hard per-view memory/CPU cap
  in this configuration. Handle `unresponsive` and `render-process-gone`;
  kill and recreate; consider a process-level watchdog.
- `window.close()` closed the view's `webContents` (not the host). Treat it as
  an availability event; recreate the view or show a closed state.
- `alert`/`confirm`/`prompt` were disabled with `disableDialogs:true`; keep
  that. `window.print()` was not exercised and can still open native UI;
  block print shortcuts / test it. Modals, fullscreen and file pickers are
  spoofing surfaces.
- `window.close`, `beforeunload` and renderer crashes interact with app quit;
  the `will-prevent-unload` handler is needed so a hostile page cannot block
  app shutdown.

### 6.3 Downloads

- `<a download>` was canceled by `will-download`; no file was written. If
  downloads are allowed, use a dedicated directory, a user confirmation, a
  size/quota limit, filename sanitization and no auto-open. Downloads are a
  classic path to local file writes and social engineering.

### 6.4 Fullscreen and UI redress

- The permission handlers denied fullscreen; the host stayed non-fullscreen.
  The page's `requestFullscreen` promise remained pending after 800 ms, so
  treat repeated requests as a minor DoS and call `document.exitFullscreen()`
  / `hostWindow.setFullScreen(false)` defensively. `fullscreenable:false` plus
  the `enter-html-full-screen` handler is the shape used here.
- The untrusted view paints over the host page. Put the address/origin
  indicator, trust chrome and controls **outside** the view; never let the
  page draw security UI. If you need overlays, use another view above it.
- The app server is frameable unless XFO/CSP is added; an attacker page can
  clickjack the app UI inside the untrusted view.

### 6.5 DevTools / debugging

- `devTools:false`, no application menu, `before-input-event` blocks F12 and
  Ctrl+Shift+I, and `devtools-opened` closes it. This run had
  `isDevToolsOpened() === false`.
- Do not enable `--remote-debugging-port` in production. It lets any local
  process attach to the renderer and inspect/control it; it is a much bigger
  hole than the view.
- Do not add a context menu that calls `inspectElement`, `openExternal`, or
  saves page content without policy.

### 6.6 Same-site process sharing

Chromium isolates by site (scheme + registrable domain), not by origin or
port. The PoC deliberately put the host at `host.test` and the untrusted view
at `127.0.0.1` so they were different sites and different renderer processes.
The real host is `127.0.0.1`; remote untrusted content is a different site, so
this is realistic. But if the untrusted view ever loads `127.0.0.1:<appPort>`
or another same-site URL, it can share a renderer with the app. A partition
does not change that. Keep the untrusted view on a different site from the
app, and never load the app's own origin into it.

### 6.7 App server, CORS, framing and secrets

- The app server is unauthenticated (section 5). It also has no CORS headers,
  so cross-origin *reads* are blocked by the browser; that is not
  authentication. Do not add `Access-Control-Allow-Origin: *`.
- The server has no `X-Frame-Options`/CSP; the fake host page was frameable,
  and the real app server's static files are also frameable by inspection.
- Do not put long-lived secrets in the app bundle/HTML. The host page's
  `window.hostSecret`/token were not readable cross-origin here, but a
  same-origin iframe of the app UI would run the app's JS; use HttpOnly
  cookies/tokens and server-side checks.
- The app's host `main.mjs` already guards its own navigation to
  `allowedOrigin` and opens external http(s) links with `shell.openExternal`.
  Keep that; do not wire untrusted navigation to `openExternal`.

### 6.8 Fingerprinting, clipboard, media, notifications, files

- The page saw `userAgent` containing `Electron/45.5.0` and the PoC app name,
  screen size, `outerWidth/Height`, `innerWidth/Height`,
  `hardwareConcurrency`, `deviceMemory`, device kinds with empty labels and
  other browser fingerprint data. This is not app-internal data, but it is
  fingerprinting. Consider a generic UA (`session.setUserAgent`) and avoid
  exposing app-specific names; labels stayed empty without media permission.
- Clipboard read/write, getUserMedia, getDisplayMedia, notifications and
  geolocation were all denied. If the product later grants any of them, the
  threat model changes: clipboard read can exfiltrate host secrets; screen
  capture can show the host app; notifications can spoof the app; geolocation
  is sensitive. Keep the blanket deny unless a specific feature justifies it.
- `<input type=file>`, drag-and-drop and the file picker were not exercised.
  `navigateOnDragDrop:false` prevents drag-to-navigate, not reading a dropped
  `File`. Don't drag app-internal content into the untrusted view; treat file
  chooser results as user-mediated data and consider blocking them if not
  needed.
- A service-worker `fetch('file:///...')`, an `<a download href="file://...">`
  and a file-URL popup were not separately exercised; the page-level
  fetch/XHR/script/image/iframe/navigation file tests all failed. If local-file
  access is a hard requirement, add those cases explicitly.
- Crash dumps and GPU caches: the partition is memory-only
  (`storagePath:null`), but a renderer crash dump or a compromised main
  process can contain page data. Do not enable crash reporting for the
  untrusted view without a policy.

### 6.9 The browser itself

Arbitrary untrusted web content is a browser attack surface. The Electron
sandbox is the boundary; a Chromium 0-day can escape it. Keep Electron/Chromium
updated, never run with `--no-sandbox`, never disable certificate verification,
and consider a separate OS user/VM/container for high-risk browsing. The view
configuration here reduces the app's own attack surface; it does not make
Chromium safe.

---

## 7. Recommended integration shape

This is the shape that matches the PoC and keeps the renderer boundary intact.

### 7.1 Main-owned view, no renderer control

- Create the `WebContentsView` only in the main process. The host renderer
  should not be able to create, navigate, resize, show/hide or close it
  directly.
- If the host UI needs an "open link in in-app browser" action, expose one
  narrow IPC command from the trusted host renderer to main; validate the URL
  in main (`http:`/`https:` only, reject credentials, reject non-public hosts
  if policy requires), then call `view.webContents.loadURL`. Validate the
  sender (`event.senderFrame`/`event.sender.id`) and allowlist the host frame.
- Never expose `ipcRenderer` or a preload to the untrusted view. Do not use
  `webContents.executeJavaScript` in production for security decisions or to
  inject secrets; the page can observe/tamper. Use main-side events
  (`will-navigate`, `webRequest`, permission handlers) for enforcement.
- If a future IPC handler exists, assume the untrusted view can call it if a
  preload ever leaks; validate the sender on every handler and never trust
  page-reported data.

### 7.2 Lifecycle

- Keep a main-side registry of views and a single untrusted session (or one
  profile per logical user, not per tab unless you need that isolation).
- Compute bounds from `hostWindow.getContentSize()`, clamp to a safe rectangle,
  update on resize, and hide with `setVisible(false)` when not active. Do not
  let the page set bounds or z-order.
- On close: remove the child view, capture `webContents` before closing, call
  `close()`, wait, then `forcefullyCrashRenderer()` if needed. Clear the
  session storage/cache/auth/host-resolver/connections. Handle
  `destroyed`, `render-process-gone`, `unresponsive` and `window.close` from
  the page by recreating or closing cleanly.
- Handle `will-prevent-unload` so a hostile `beforeunload` cannot block app
  quit. Treat `window.close()` as the page closing its own view, not the app.

### 7.3 Security settings

Use the exact `webPreferences` in section 2.2 and the handlers in 2.3/2.4.
Add:

- `app.enableSandbox()` before ready; no `--no-sandbox`.
- `app.commandLine.appendSwitch('autoplay-policy', 'user-gesture-required')`
  if autoplay is a nuisance.
- `view.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')` or
  disable WebRTC entirely if the content does not need it.
- `session.setUserAgent(...)` to a generic Chrome UA if app fingerprinting
  matters.
- Consider `disableWakeLocks:true` in addition to the window-open handler;
  verify compatibility.
- Keep `devTools:false`, `disableDialogs:true`, `navigateOnDragDrop:false`,
  `webviewTag:false`, `nodeIntegration:false`, `nodeIntegrationInWorker:false`,
  `nodeIntegrationInSubFrames:false`, `contextIsolation:true`, `sandbox:true`,
  no preload.
- Do not set `webSecurity:false`, `allowRunningInsecureContent:true`,
  `experimentalFeatures:true`, `ignoreCertificateErrors`, or `--no-sandbox`.

### 7.4 Network

- Keep `webRequest` for defense in depth: block `file:`, custom schemes,
  `localhost`, IP literals in loopback/private/link-local/CGNAT/metadata
  ranges, and non-http(s) top-level navigation. It gives useful logs.
- Do **not** treat it as the boundary. Use one of:
  - a policy proxy (`session.setProxy({ mode: 'fixed_servers', proxyRules:
    'http=127.0.0.1:<proxy>;https=127.0.0.1:<proxy>' })`) that resolves the
    destination and refuses private/loopback/link-local addresses (and
    connects to the checked IP to avoid a DNS TOCTOU);
  - an OS firewall/network namespace/VM that blocks RFC1918/loopback for the
    untrusted browser process except the proxy;
  - an explicit public-site allowlist if the product is not a general browser.
- Test WebRTC/WebTransport/QUIC and service-worker paths against the chosen
  egress control; they are not all visible to `webRequest`.
- Do not rely on PNA.

### 7.5 Host and app server

- Harden the real Skein server as in 5.5: per-launch token, Host/Origin
  validation, JSON content type + CSRF token, no CORS `*`, XFO/CSP, CORP,
  `cwd` allowlist, no `bypassPermissions` over HTTP, authenticate SSE/history,
  rate limits.
- Keep the host window's existing `nodeIntegration:false`,
  `contextIsolation:true`, `sandbox:true`, no-preload setup; its navigation
  guard to `allowedOrigin` and http(s)-only `openExternal` are correct.
- Show the untrusted view's origin in host chrome outside the view; make it
  clear when content is third-party. Do not let the page draw trust indicators.
- If the app server is on loopback and has no auth, do not ship the in-app
  browser. The system browser or a separate OS sandbox is the safer product
  decision.

### 7.6 What cannot be made safe by this view alone

- Arbitrary Chromium content against a Chromium 0-day; the sandbox is the
  boundary, and updates are part of the security model.
- DNS rebinding / private-network egress without an OS/proxy/firewall control.
- A local unauthenticated HTTP API; the browser can reach it, and `webRequest`
  cannot reliably stop a resolved-name connection. This is the finding that
  blocks the candidate as-is.
- DoS/memory exhaustion, UI spoofing, fullscreen, modal/native UI and
  user-mediated file/clipboard/media actions; these need product policy and
  lifecycle handling.
- Same-site process sharing if app-origin content is loaded in the untrusted
  view; a partition does not fix it.
- DevTools/remote debugging if enabled; downloads if allowed without policy;
  crash dumps if enabled.

---

## 8. Artifacts and evidence

All artifacts are in `%TEMP%\skein-inapp-poc\results` (not in the repo):

| File | Contents |
|---|---|
| `main-results-phase1.json` | WebPreferences, PIDs, gesture results, window.open, download, fullscreen, devtools, session isolation/cleanup, navigation, dialogs, window.close, DoS, IPC, app-server result |
| `page-results-phase1.json` | Full hostile-page results: globals, process, frame, iframes, fetch table, worker/SW/WS/SSE/image/script, file, beacon |
| `web-requests-phase1.json` | One entry per `webRequest` decision, including `allow`/`reason` |
| `server-hits-phase1.json` | Fake host/untrusted/secret server hits; only `rebind.test` secret hits, none for `127.0.0.1` |
| `app-server-requests-phase1.json` | Proxy/real Skein server request: Host, Origin, Content-Type, body, status 400, validator response |
| `main-phase1.log`, `main-phase2.log` | JSON-lines main log |
| `phase1.json`, `phase2.json` | Session isolation/cleanup and restart summary |
| `shot-host-window.png` | Composited host window: trusted header + untrusted view results |
| `shot-untrusted-results.png` | Untrusted view alone (top of the JSON results) |
| `shot-rebind-window.png` | Composited window after top-level DNS-rebinding navigation, showing `SECRET-TOKEN-FROM-SECOND-PORT` |
| `shot-blocked-private-window.png` | Composited window after the direct `127.0.0.1:<secretPort>` navigation was blocked (blank/error view) |
| `shot-phase2-window.png` | Host header + blank probe view after restart; the empty-storage result is in `phase2.json` (the probe page has no visible UI) |

The key screenshots were verified by opening them: the host header says
"Skein host app (trusted) — default session"; the untrusted view below shows
the hostile page's JSON; the rebinding screenshot shows the token; the blocked
screenshot is blank (no secret). The phase-2 view is blank because the probe
page has no visible UI; its result is in `phase2.json`.

PoC files in `%TEMP%\skein-inapp-poc`: `main.mjs`, `hostile.html`,
`host.html`, `probe.html`, `blank.html`, `sw.js`, `file-secret.js/.txt/.png/
.html`, `app-stub/index.html`, `package.json`, `results/`, `run-phase1.out.txt`,
`run-phase2.out.txt`.

No app files were changed. The app server was imported read-only for the
reachability test, with a stub static dir and a fake `CLAUDE_BIN`; the only
request to it was the invalid POST described above. No commit was made.

---

## 9. Bottom line

- **Can the untrusted page get Node, `require`, `process`, Electron IPC, the
  host DOM/window, host cookies or direct local files?** With the tested
  configuration, **no**. The view is a separate top-level `WebContents` with
  sandbox + contextIsolation, no preload, no Node, `webviewTag:false`, a
  non-persistent partition and explicit network/navigation/permission blocks.
- **Can it reach the app session API?** **Yes, via DNS rebinding to the
  unauthenticated loopback server.** The PoC reached the real
  `POST /api/sessions` route and got a 400 from its validator; a valid
  `bypassPermissions` body would proceed to spawn a Claude session with an
  arbitrary `cwd`. Reads are CORS-blocked because the server sends no
  `Access-Control-Allow-Origin`, but CORS is not authentication and the app
  server accepts cross-origin simple writes.
- **Can it read local files?** Direct `file://` access: **no**. Indirectly,
  the unauthenticated agent API with arbitrary `cwd` and
  `bypassPermissions` is a local-file/command risk that the renderer
  configuration does not address.
- **Verdict:** the *view* shape is viable and the renderer isolation is
  proven, but the *integration* is not safe as-is. Harden the Skein server
  (token + Host/Origin/CSRF, no CORS `*`, XFO/CSP, `cwd` allowlist, no
  `bypassPermissions` over HTTP) and enforce network egress (proxy/firewall)
  before allowing arbitrary untrusted content in the app. Until then, use the
  system browser or a separate OS-level sandbox for untrusted pages.
