import { createContext, useContext } from 'react'

export type ThemeMode = 'day' | 'night'

export interface ThemeContextValue {
  theme: ThemeMode
  toggleTheme: () => void
  setTheme: (next: ThemeMode) => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    return {
      theme: 'day',
      toggleTheme: () => {},
      setTheme: () => {},
    }
  }
  return ctx
}
