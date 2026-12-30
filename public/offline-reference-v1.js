const storageKey = 'rh:reference:v1'
const encoder = new TextEncoder()

async function keyFor(passphrase, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function saveReference(passphrase, booking, equipment) {
  if (passphrase.trim().length < 12) throw new Error('Use at least 12 characters.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const { id, date, start, end } = booking
  const message = encoder.encode(JSON.stringify({ equipment, id, date, start, end }))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(passphrase, salt), message)
  localStorage.setItem(storageKey, JSON.stringify({ salt: [...salt], iv: [...iv], data: [...new Uint8Array(data)] }))
}

export async function unlockReference(passphrase) {
  const { salt, iv, data } = JSON.parse(localStorage.getItem(storageKey))
  const key = await keyFor(passphrase, new Uint8Array(salt))
  const decoded = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, key, new Uint8Array(data))
  const r = JSON.parse(new TextDecoder().decode(decoded))
  return [r.equipment, r.id, r.date, r.start + '–' + r.end + ' IST'].join(' · ')
}
export function removeReference() {
  localStorage.removeItem(storageKey)
}

const form = typeof document === 'undefined' ? null : document.querySelector('#offline-fallback')
if (form) {
  const status = form.querySelector('[role=status]')
  let version = 0
  function lock() {
    version++
    form.reset()
    status.textContent = ''
  }
  form.onsubmit = async event => {
    event.preventDefault()
    const current = ++version
    const passphrase = form.elements.secret.value
    form.reset()
    try {
      const result = await unlockReference(passphrase)
      if (current === version) status.textContent = result
    } catch {
      if (current === version) status.textContent = 'Check the passphrase or save a booking first.'
    }
  }
  form.querySelector('button[type=button]').onclick = lock
  document.addEventListener('visibilitychange', () => { if (document.hidden) lock() })
  window.addEventListener('pagehide', lock)
}
