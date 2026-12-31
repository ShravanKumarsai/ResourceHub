'use client'

import { useState } from 'react'
import { Download, Languages, Keyboard } from 'lucide-react'
import { useInstaller, useReadingSettings } from '@/components/site/reading-settings'
import { preferenceCookie, saveSettings } from '@/lib/pwa/preferences'
import { Button } from '@/components/ui/button'
import { RouteLink as Link } from '@/components/ui/route-link'

export function Options() {
  const initial = useReadingSettings()
  const [options, setOptions] = useState(initial)
  const [message, setMessage] = useState('')
  const [installMessage, setInstallMessage] = useState('')
  const { installed, prompt, reset } = useInstaller()
  const hi = options.hindi
  const labels = [
    [
      'large',
      hi ? 'बड़ा टेक्स्ट' : 'Larger text',
      hi ? 'अक्षर और बटन बड़े करें।' : 'Enlarge text and controls. Browser zoom still works.',
    ],
    [
      'dataSaver',
      hi ? 'कम डेटा' : 'Low data',
      hi
        ? 'फ़ोटो और एनिमेशन छोड़ें।'
        : 'Skip catalogue and decorative photos, link preloading and optional motion.',
    ],
    [
      'quiet',
      hi ? 'कम एनिमेशन' : 'Reduced motion',
      hi ? 'पेज बदलते समय एनिमेशन कम करें।' : 'Minimize animations even if your device allows them.',
    ],
  ] as const

  function save() {
    const value = saveSettings(options)
    try {
      document.cookie =
        preferenceCookie +
        '=' +
        value +
        '; SameSite=Lax; Max-Age=31536000; Path=/' +
        (location.protocol === 'https:' ? '; Secure' : '')
      if (document.cookie.split('; ').includes(preferenceCookie + '=' + value)) {
        location.replace('/preferences?saved=1')
        return
      }
    } catch {
      /* A browser may block preference cookies. */
    }
    setMessage(
      hi
        ? 'ब्राउज़र में सेटिंग सेव नहीं हुई।'
        : 'This browser blocked storage. Enable site cookies to save settings.',
    )
  }

  async function install() {
    if (!prompt) return
    reset()
    try {
      await prompt.prompt()
      const { outcome } = await prompt.userChoice
      setInstallMessage(
        outcome === 'accepted'
          ? hi
            ? 'अनुरोध स्वीकार हुआ।'
            : 'Installation requested.'
          : hi
            ? 'इंस्टॉल नहीं हुआ।'
            : 'Installation dismissed.',
      )
    } catch {
      setInstallMessage(hi ? 'ब्राउज़र मेन्यू से इंस्टॉल करें।' : 'Try installation from your browser menu.')
    }
  }

  return (
    <div lang={hi ? 'hi' : 'en'} className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-3xl font-semibold">
        {hi ? 'सुगम्यता और इंस्टॉलेशन' : 'Accessibility and installation'}
      </h1>
      <p className="text-ink-muted">
        {hi
          ? 'ये सेटिंग इस ब्राउज़र में सभी उपयोगकर्ताओं के लिए हैं।'
          : 'These preferences apply to everyone using this browser.'}
      </p>
      <section className="surface-panel space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Languages aria-hidden size={20} />
          {hi ? 'भाषा और प्रदर्शन' : 'Language and display'}
        </h2>
        <label className="grid gap-1 font-medium">
          {hi ? 'सेटिंग और ऑफ़लाइन सूचनाओं की भाषा' : 'Settings and offline notices'}
          <select
            className="min-h-11 rounded-lg border border-input bg-white px-3"
            value={hi ? 'hi' : 'en'}
            onChange={(e) => setOptions({ ...options, hindi: e.target.value === 'hi' })}
          >
            <option lang="en" value="en">
              English
            </option>
            <option lang="hi" value="hi">
              हिन्दी
            </option>
          </select>
        </label>
        <Link
          href={hi ? '/hi' : '/lite'}
          className="inline-flex min-h-11 items-center font-medium text-link underline"
        >
          {hi
            ? 'हिन्दी में उपकरण खोजें और बुकिंग गाइड पढ़ें'
            : 'Open the English text catalogue and booking guide'}
        </Link>
        {labels.map(([key, title, description]) => (
          <label className="flex cursor-pointer items-start gap-3 border-t border-line py-3" key={key}>
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-link"
              checked={options[key]}
              onChange={(event) => setOptions({ ...options, [key]: event.target.checked })}
            />
            <span>
              <strong>{title}</strong>
              <span className="mt-1 block text-sm text-ink-muted">{description}</span>
            </span>
          </label>
        ))}
        <Button onClick={save}>{hi ? 'सेटिंग सेव करें' : 'Save preferences'}</Button>
        <p role="status">{message}</p>
      </section>
      <section className="surface-panel space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Download aria-hidden size={20} />
          ResourceHub
        </h2>
        {installed ? (
          <p>{hi ? 'इंस्टॉल किया गया' : 'Running as an installed app.'}</p>
        ) : prompt ? (
          <Button onClick={install}>{hi ? 'इंस्टॉल करें' : 'Install ResourceHub'}</Button>
        ) : (
          <p>
            {hi
              ? 'ब्राउज़र मेन्यू में “होम स्क्रीन पर जोड़ें” चुनें। iPhone पर Safari में शेयर चुनें।'
              : 'Choose Install app or Add to Home Screen in your browser menu. On iPhone use Safari’s Share menu.'}
          </p>
        )}
        <p role="status">{installMessage}</p>
        <a className="inline-flex min-h-11 items-center font-medium text-link underline" href="/offline">
          {hi ? 'सहेजी गई बुकिंग देखें' : 'Unlock a saved booking reference'}
        </a>
      </section>
      <section className="surface-panel space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Keyboard aria-hidden size={20} />
          {hi ? 'कीबोर्ड गाइड' : 'Keyboard guide'}
        </h2>
        <p>
          {hi
            ? 'अगले विकल्प के लिए Tab और वापस जाने के लिए Shift + Tab दबाएँ। संवाद बंद करने के लिए Esc दबाएँ।'
            : 'Move forward with Tab and back with Shift + Tab. Use Escape to dismiss a dialog.'}
        </p>
        <p>
          {hi
            ? 'डैशबोर्ड में Ctrl + K या ⌘ + K से खोजें।'
            : 'In a workspace, press Ctrl + K or ⌘ + K to search. Choose with the arrow keys and press Enter.'}
        </p>
      </section>
    </div>
  )
}
