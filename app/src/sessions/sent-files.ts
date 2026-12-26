// Which files may already be with Claude. Such a file is never deleted from this
// page: a message that arrived needs it. The server deletes what nobody has used
// for 30 days, so keeping one too many costs nothing.

/** Files of a message whose answer is still to come, with the number of sends. */
const going = new Map<string, number>()

/**
 * Files of a message that arrived, or that got no clear answer. It only grows: a
 * later refusal says nothing about the first attempt. Queues and trays store it
 * with the file (`maybeSent`), so it outlives a reload.
 */
const maybeSent = new Set<string>()

export function mayHaveBeenSent(id: string): boolean {
  return maybeSent.has(id) || going.has(id)
}

export function noteMaybeSent(ids: readonly string[]): void {
  for (const id of ids) maybeSent.add(id)
}

/**
 * These files go out now. Call the returned function once with the answer:
 * `refused` is true only when the server clearly did not take the message.
 */
export function filesOnTheirWay(
  ids: readonly string[] = [],
): (refused: boolean) => void {
  for (const id of ids) going.set(id, (going.get(id) ?? 0) + 1)
  return (refused) => {
    for (const id of ids) {
      const left = (going.get(id) ?? 1) - 1
      if (left > 0) going.set(id, left)
      else going.delete(id)
    }
    if (!refused) noteMaybeSent(ids)
  }
}
