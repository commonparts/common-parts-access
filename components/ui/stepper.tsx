import type { HTMLAttributes, ReactElement } from 'react'
import { Badge } from '@/components/ui/badge'

interface StepperProps extends HTMLAttributes<HTMLElement> {
  /** Ordered step labels; the array length defines the number of steps. */
  labels: readonly string[]
  /** Zero-based index of the active step. */
  current: number
  /** Names the navigation for assistive technology, e.g. "Upload steps". */
  ariaLabel: string
}

/**
 * Progress indicator for the guided draft flows (curation, upload): the active
 * step carries the accent tone, completed ones read as neutral soft badges and
 * the rest as outlines. On small screens only the active label is visible.
 * Display only — navigation happens through each step's own controls, which
 * persist the draft before moving.
 */
export function Stepper({ labels, current, ariaLabel, className, ...props }: StepperProps): ReactElement {
  return (
    <nav aria-label={ariaLabel} className={className} {...props}>
      <ol role="list" className="flex flex-wrap items-center gap-2xs md:gap-sm">
        {labels.map((label, index) => (
          <li
            key={label}
            className="flex items-center gap-sm"
            aria-current={index === current ? 'step' : undefined}
          >
            {index > 0 && <span aria-hidden="true" className="hidden text-text-disabled md:inline">→</span>}
            <Badge
              variant={index > current ? 'outline' : 'soft'}
              tone={index === current ? 'accent' : 'neutral'}
              size="md"
              className="max-md:px-2xs"
            >
              <span>
                {index + 1}
                <span className={index === current ? undefined : 'sr-only md:not-sr-only'}>. {label}</span>
              </span>
            </Badge>
          </li>
        ))}
      </ol>
    </nav>
  )
}
