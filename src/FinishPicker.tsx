import { finishes } from './finishes'
import type { Finish } from './model'
export function FinishPicker({
  value = 'Maple',
  change,
}: {
  value?: Finish
  change: (choice: Finish) => void
}) {
  return (
    <div className="finishes" role="group" aria-label="Desktop finish">
      <span>{value}</span>
      {(Object.keys(finishes) as Finish[]).map((finish) => (
        <button
          type="button"
          key={finish}
          title={finish}
          aria-label={finish}
          aria-pressed={finish === value}
          onClick={() => change(finish)}
        >
          <span
            style={{
              background:
                'linear-gradient(135deg,' + finishes[finish][0] + ',' + finishes[finish][2] + ')',
            }}
          />
        </button>
      ))}
    </div>
  )
}
