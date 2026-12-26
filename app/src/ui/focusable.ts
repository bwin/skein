// What can take focus. One definition for the focus trap, Tab handling in
// popovers and the tooltip's search for a focusable parent.

const FOCUSABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/** Elements inside `root` that Tab can reach, in DOM order. */
export function tabbableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      element.getClientRects().length > 0 &&
      !element.closest('[inert]'),
  )
}

/** `element` itself or its nearest focusable ancestor. */
export function nearestFocusable(element: Element): HTMLElement | null {
  return element.closest<HTMLElement>(FOCUSABLE)
}

/** Focus sits nowhere useful: on the body, or on nothing. */
export function focusIsLost(): boolean {
  const active = document.activeElement
  return active === null || active === document.body
}
