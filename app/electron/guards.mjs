// URL, sender and navigation guards of the Electron shell. Kept free of any
// Electron import so a plain Node test can load them; the values that live in
// the shell (the allowed origin, the main window, the external opener) are
// passed in by the caller at the moment of the check.

export function isAllowedUrl(target, allowedOrigin) {
  if (!allowedOrigin) return false
  try {
    return new URL(target).origin === allowedOrigin
  } catch {
    return false
  }
}

export function isTrustedSender(event, mainWindow, allowedOrigin) {
  if (!mainWindow || mainWindow.isDestroyed()) return false
  if (event.sender !== mainWindow.webContents) return false
  const target = event.senderFrame?.url || event.sender.getURL()
  return isAllowedUrl(target, allowedOrigin)
}

export function guardNavigation(event, target, allowedOrigin, openExternal) {
  if (isAllowedUrl(target, allowedOrigin)) return
  event.preventDefault()
  openExternal(target)
}
