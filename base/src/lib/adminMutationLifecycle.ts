// A panel can unmount while its write still runs. New panels must wait for that
// write and discard reads started against an earlier store revision.
let snapshot = { pending: 0, revision: 0 }
const listeners = new Set<() => void>()

export const adminMutationSnapshot = () => snapshot
export function subscribeAdminMutations(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function beginAdminMutation() {
  snapshot = { pending: snapshot.pending + 1, revision: snapshot.revision + 1 }
  listeners.forEach(listener => listener())
  let finished = false
  return () => {
    if (finished) return
    finished = true
    snapshot = { pending: snapshot.pending - 1, revision: snapshot.revision + 1 }
    listeners.forEach(listener => listener())
  }
}
