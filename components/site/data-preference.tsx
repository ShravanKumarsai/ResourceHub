'use client'

import { createContext, useContext, type ReactNode } from 'react'

const LowData = createContext(false)
export function DataPreference({ value, children }: { value: boolean; children: ReactNode }) {
  return <LowData.Provider value={value}>{children}</LowData.Provider>
}
export function useLowData() { return useContext(LowData) }
