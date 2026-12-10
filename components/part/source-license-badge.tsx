import { Check, LoaderCircle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import type { SourceLicenseStatus } from '@/lib/curation/source-license'

interface SourceLicenseBadgeProps {
  status: SourceLicenseStatus | 'checking'
  compactLabel?: string
}

export function SourceLicenseBadge({ status, compactLabel }: SourceLicenseBadgeProps): React.JSX.Element {
  const t = useTranslations('SourceLicense')
  const tone = status === 'match' ? 'success'
    : status === 'mismatch' || status === 'unsupported' ? 'warning' : 'neutral'

  return (
    <Badge
      variant={compactLabel ? 'ghost' : 'soft'}
      tone={tone}
      className={compactLabel ? 'whitespace-normal border-0 p-0' : 'whitespace-normal'}
    >
      {status === 'checking' && <LoaderCircle aria-hidden className="motion-safe:animate-spin" />}
      {status === 'match' && <Check aria-hidden />}
      {compactLabel ?? t(status)}
    </Badge>
  )
}
