/**
 * What stays in the prompt once `sent` was accepted. The field stays editable
 * while a send is in flight, so only the text that went out is removed. A
 * prompt that was rewritten meanwhile is kept whole: nothing typed is lost.
 */
export function textAfterSend(current: string, sent: string): string {
  if (!current.startsWith(sent)) return current
  return current.slice(sent.length).trimStart()
}
