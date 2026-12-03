const name = 'mirofish-local-layout-evidence'
const lifetime = 7 * 24 * 60 * 60 * 1000
const byProject = new Map()
const collection = 'project-images'

function dbRequest(mode, work) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('local storage unavailable'))
    const open = indexedDB.open(name, 1)
    open.onupgradeneeded = () => {
      const db = open.result
      if (!db.objectStoreNames.contains(collection)) db.createObjectStore(collection)
    }
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new Error('local storage blocked'))
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(collection, mode)
      let request
      try { request = work(tx.objectStore(collection)) }
      catch (error) { db.close(); reject(error); return }
      tx.oncomplete = () => { db.close(); resolve(request?.result) }
      tx.onerror = () => { db.close(); reject(tx.error) }
      tx.onabort = tx.onerror
    }
  })
}

export function packLayoutEvidence(items, reports) {
  return items.map(({ file, originalFile }, i) => ({
    original: originalFile || file,
    label: (originalFile || file).name,
    preview: file,
    hotspots: (reports[i]?.hotspots || []).filter(point =>
      Number.isFinite(point.x) && Number.isFinite(point.y) &&
      point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100 &&
      ['attention', 'friction'].includes(point.kind)
    ).slice(0, 5).map(({ x, y, kind, label, reason, corrected, width, height, strength }) =>
      ({ x, y, kind, label: String(label || ''), reason: String(reason || ''), width, height, strength, corrected: corrected === true }))
  }))
}

export async function saveLayoutEvidence(projectId, images) {
  if (!projectId || !images?.length) return
  const value = { expires: Date.now() + lifetime, images }
  for (const [id, existing] of byProject) if (existing.expires <= Date.now()) byProject.delete(id)
  byProject.set(projectId, value)
  try {
    await dbRequest('readwrite', store => {
      const cursor = store.openCursor()
      cursor.onsuccess = () => {
        const row = cursor.result
        if (!row) return
        if (row.key !== projectId && row.value.expires <= Date.now()) row.delete()
        row.continue()
      }
      return store.put(value, projectId)
    })
  } catch { /* Browser tab remains usable if IndexedDB is blocked. */ }
}

export async function readLayoutEvidence(projectId) {
  if (!projectId) return []
  let entry = byProject.get(projectId)
  if (!entry) {
    try { entry = await dbRequest('readonly', store => store.get(projectId)) }
    catch { return [] }
  }
  if (entry && entry.expires > Date.now()) return entry.images
  if (entry) await clearLayoutEvidence(projectId)
  return []
}

export async function clearLayoutEvidence(projectId) {
  byProject.delete(projectId)
  try { await dbRequest('readwrite', store => store.delete(projectId)) }
  catch { /* Data in this tab is still cleared. */ }
}
