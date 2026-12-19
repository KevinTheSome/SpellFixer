// The page and the speech worker read the same versioned assets without a network request.
let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('spellfixer-speech', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('files')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => { db.close(); database = undefined }
        resolve(db)
      }
    })
    database.catch(() => { database = undefined })
  }
  return database
}

async function access<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode)
    const request = action(tx.objectStore('files'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? request.error)
  })
}

export const speechStore = {
  get: <T>(key: string) => access<T | undefined>('readonly', store => store.get(key)),
  has: (key: string) => access('readonly', store => store.count(key)).then(Boolean),
  keys: () => access('readonly', store => store.getAllKeys()),
  put: (key: string, value: unknown) => access('readwrite', store => store.put(value, key)),
  delete: (key: IDBValidKey) => access('readwrite', store => store.delete(key)),
  clear: () => access('readwrite', store => store.clear()),
}
