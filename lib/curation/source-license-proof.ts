import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { serverEnv } from '@/lib/env'
import { compareSourceLicense, type SourceLicense } from './source-license'

export function signSourceLicense(userId: string, url: string, source: SourceLicense): string | null {
  const key = serverEnv('SUPABASE_SECRET_KEY')
  return key ? createHmac('sha256', key)
    .update(JSON.stringify(['source-license', userId, url, source]))
    .digest('hex') : null
}

/** Accepts only a server observation bound to this curator and source URL. */
export function verifiedSourceLicense(
  userId: string, url: string, proof: { source: SourceLicense; signature: string },
): SourceLicense | undefined {
  const expected = signSourceLicense(userId, url, proof.source)
  if (!expected || expected.length !== proof.signature.length) return undefined
  return timingSafeEqual(Buffer.from(expected), Buffer.from(proof.signature)) ? proof.source : undefined
}

export function sourceLicenseComparison(url: string, selected: string, source: SourceLicense) {
  return { url, selected, source, status: compareSourceLicense(source, selected) }
}
