import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#141819' : '#faf9f5')
  }, [dark])

  function toggle() {
    setDark(!dark)
    try {
      localStorage.setItem('patch-theme', dark ? 'light' : 'dark')
    } catch {
      // The document keeps its theme for the rest of this visit.
    }
  }

  return (
    <button
      type="button"
      className="icon theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={toggle}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  )
}
