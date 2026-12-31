'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { readSettings, type ReaderSettings } from '@/lib/pwa/preferences'

type Installation = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const Reader = createContext(readSettings())
export function useReadingSettings() {
  return useContext(Reader)
}

const Installer = createContext<{
  prompt: Installation | null
  installed: boolean
  reset: () => void
}>({ prompt: null, installed: false, reset: () => {} })

export function useInstaller() {
  return useContext(Installer)
}

// Keep the one-shot event while visitors navigate to Preferences.
export function ReadingSettings({ settings, children }: { settings: ReaderSettings; children: ReactNode }) {
  const [prompt, setPrompt] = useState<Installation | null>(null)
  const [installed, setInstalled] = useState(false)
  useEffect(() => {
    setInstalled(window.matchMedia('(display-mode: standalone)').matches)
    function prepare(event: Event) {
      event.preventDefault()
      setPrompt(event as Installation)
    }
    function finish() {
      setPrompt(null)
      setInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', prepare)
    window.addEventListener('appinstalled', finish)
    return () => {
      window.removeEventListener('beforeinstallprompt', prepare)
      window.removeEventListener('appinstalled', finish)
    }
  }, [])
  return (
    <Reader.Provider value={settings}>
      <Installer.Provider value={{ prompt, installed, reset: () => setPrompt(null) }}>
        {children}
      </Installer.Provider>
    </Reader.Provider>
  )
}

export function OptionalPhoto({ children }: { children: ReactNode }) {
  return useReadingSettings().dataSaver ? null : children
}
