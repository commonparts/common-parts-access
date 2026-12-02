import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { signSourceLicense } from '@/lib/curation/source-license-proof'
import { getPrefillFromSourceUrl } from '@/lib/curation/prefill'
import { parseSearchParams } from '@/lib/api/parse'
import { sourceUrlQuerySchema } from '@/lib/schemas/curation'
import { getApiTranslations } from '@/lib/api/translations'

// GET /api/curation/prefill?url=… — best-effort pre-fill of the curation
// source step (platform, author, declared license) from a source URL.
// Extraction runs server-side only; a failed extraction returns null fields,
// never an error — the tool must never block on it (Flow P3 §4.4).
export async function GET(request: NextRequest) {
  const t = await getApiTranslations(request)
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: t('signInRequired') }, { status: 401 })
    }

    const query = await parseSearchParams(request, sourceUrlQuerySchema)
    if (!query.ok) return query.response
    const { url } = query.data

    const prefill = await getPrefillFromSourceUrl(url)
    const signature = prefill.sourceLicense === undefined
      ? null
      : signSourceLicense(user.id, url, prefill.sourceLicense)
    return NextResponse.json({ prefill, signature })
  } catch (error) {
    console.error('Curation prefill failed', error)
    return NextResponse.json({ error: t('serverError') }, { status: 500 })
  }
}
