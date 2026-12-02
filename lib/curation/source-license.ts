import { z } from 'zod'
import { uuid } from '@/lib/schemas/common'

export const sourceLicenseSchema = z.union([uuid, z.literal('unsupported'), z.null()])
export type SourceLicense = z.infer<typeof sourceLicenseSchema>
export type SourceLicenseStatus = 'match' | 'mismatch' | 'missing' | 'unsupported'

export const storedSourceLicenseSchema = z.object({
  url: z.string(),
  selected: uuid,
  source: sourceLicenseSchema,
  status: z.enum(['match', 'mismatch', 'missing']),
})

export function compareSourceLicense(source: SourceLicense, selected: string): SourceLicenseStatus | null {
  if (source === null) return 'missing'
  if (!selected) return source === 'unsupported' ? 'unsupported' : null
  return source === selected ? 'match' : 'mismatch'
}
