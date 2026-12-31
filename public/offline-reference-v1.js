// Imported by the booking list and the isolated service-worker fallback.
// Only a single user-selected reference is persisted, encrypted on this device.
const storageKey = 'rh.reference.v1'
const encoder = new TextEncoder()
const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0))
const encode = bytes => btoa(String.fromCharCode(...bytes))

async function derive(phrase, salt) {
  if (!crypto?.subtle || phrase.trim().length < 12 || phrase.length > 256) throw new Error('Check your passphrase.')
  const source = await crypto.subtle.importKey('raw', encoder.encode(phrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    source, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function saveReference(phrase, booking, resource) {
  const { id, date, start, end } = booking
  const bytes = encoder.encode(JSON.stringify({ id, date, start, end, resource: resource.slice(0, 240), saved: Date.now() }))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(phrase, salt)
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
  localStorage.setItem(storageKey, JSON.stringify([encode(salt), encode(iv), encode(new Uint8Array(encrypted))]))
}

export async function unlockReference(phrase) {
  const record = localStorage.getItem(storageKey)
  if (!record || record.length > 8192) throw new Error('No reference saved.')
  const [salt, iv, data] = JSON.parse(record).map(decode)
  const key = await derive(phrase, salt)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
  if (record !== localStorage.getItem(storageKey)) throw new Error('Reference changed.')
  return JSON.parse(new TextDecoder().decode(plain))
}

export function connectReader(container) {
  const form = container.querySelector('form')
  const field = container.querySelector('input')
  const output = container.querySelector('[role=status]')
  const remove = container.querySelector('[data-remove]')
  const close = container.querySelector('[data-lock]')
  let generation = 0
  let timer
  function lock() {
    generation++
    clearTimeout(timer)
    field.value = ''
    output.textContent = ''
  }
  async function open(event) {
    event.preventDefault()
    const phrase = field.value
    lock()
    const current = generation
    output.textContent = 'Unlocking…'
    try {
      const b = await unlockReference(phrase)
      if (current !== generation) return
      output.textContent = [b.resource, b.id, b.date + ' · ' + b.start + '–' + b.end + ' IST',
        'Saved ' + new Date(b.saved).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        'Reference only. Check live status before collection.'].join('\n')
      timer = setTimeout(lock, 60000)
    } catch {
      if (current === generation) output.textContent = 'Could not unlock. Check this browser and passphrase.'
    }
  }
  function erase() {
    if (!window.confirm('Remove the saved booking reference from this browser?')) return
    lock()
    try {
      localStorage.removeItem(storageKey)
      output.textContent = 'Reference removed.'
    } catch {
      output.textContent = 'Clear this site’s data in your browser settings.'
    }
  }
  form.addEventListener('submit', open)
  close.addEventListener('click', lock)
  remove.addEventListener('click', erase)
  document.addEventListener('visibilitychange', lock)
  window.addEventListener('pagehide', lock)
  window.addEventListener('storage', lock)
  return () => {
    lock()
    form.removeEventListener('submit', open)
    close.removeEventListener('click', lock)
    remove.removeEventListener('click', erase)
    document.removeEventListener('visibilitychange', lock)
    window.removeEventListener('pagehide', lock)
    window.removeEventListener('storage', lock)
  }
}

if (typeof document !== 'undefined') {
  const reader = document.querySelector('#offline-fallback')
  if (reader) connectReader(reader)
}
