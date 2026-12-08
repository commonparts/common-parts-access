'use client'

import * as React from 'react'
import { ArrowLeft, LogOut, Save } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface StepNavProps {
  /** Left action: the previous step, or leaving the session on the first one. */
  onBack: () => void
  backLabel?: string
  /**
   * Saves and leaves. Omitted on the first step of a new part, where there is
   * no draft yet and so nothing to come back to.
   */
  onSaveAndExit?: () => void
  saveAndExitLabel?: string
  onContinue: () => void
  continueLabel?: string
  continueDisabled?: boolean
  saving: boolean
  className?: string
}

/**
 * The footer of every publish step, identical on both tracks (issue #302).
 * Extracted because both tools repeated it once per step, which is how the
 * two flows drifted into different disabled conditions for the same button.
 */
export function StepNav({
  onBack,
  backLabel,
  onSaveAndExit,
  saveAndExitLabel,
  onContinue,
  continueLabel,
  continueDisabled = false,
  saving,
  className,
}: StepNavProps) {
  const t = useTranslations('StepNav')
  const BackIcon = backLabel ? LogOut : ArrowLeft

  return (
    <div className={cn('flex justify-between gap-2xs sm:gap-sm', className)}>
      <Button variant="outline" className="shrink-0 max-sm:w-xl max-sm:px-0 max-sm:[&_svg]:size-sm" onClick={onBack} disabled={saving}>
        <BackIcon aria-hidden="true" className="sm:hidden" />
        <span className="sr-only sm:not-sr-only">{backLabel ?? t('back')}</span>
      </Button>
      <div className="flex gap-2xs sm:gap-sm">
        {onSaveAndExit && (
          <Button
            variant="ghost"
            className="shrink-0 max-sm:w-xl max-sm:px-0 max-sm:[&_svg]:size-sm"
            onClick={onSaveAndExit}
            disabled={saving}
          >
            <Save aria-hidden="true" className="sm:hidden" />
            <span className="sr-only sm:not-sr-only">{saveAndExitLabel ?? t('saveAndExit')}</span>
          </Button>
        )}
        <Button className="max-sm:px-2xs" onClick={onContinue} disabled={saving || continueDisabled}>
          {saving ? t('saving') : (
            <>
              <span className="sm:hidden">{t('continue')}</span>
              <span className="hidden sm:inline">{continueLabel ?? t('continue')}</span>
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
