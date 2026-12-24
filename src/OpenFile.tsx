import { useRef } from 'react'
import { FileUp } from 'lucide-react'

export function OpenFile({ open, disabled }: { open: (file: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        className="outline"
        disabled={disabled}
        title="Open a downloaded desk file"
        onClick={() => input.current?.click()}
      >
        <FileUp />
        Open file
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Desk file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Clear it so the same file can be chosen again after a fix.
          e.target.value = ''
          if (file) open(file)
        }}
      />
    </>
  )
}
