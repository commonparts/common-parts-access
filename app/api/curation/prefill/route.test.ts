import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'
import { signSourceLicense } from '@/lib/curation/source-license-proof'
import { getPrefillFromSourceUrl } from '@/lib/curation/prefill'
import { GET } from './route'

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'curator' } } }) } }),
}))
vi.mock('@/lib/curation/prefill', () => ({ getPrefillFromSourceUrl: vi.fn() }))
vi.mock('@/lib/env', () => ({ serverEnv: () => 'test-key' }))

const sourceUrl = 'https://www.printables.com/model/123'
const request = new NextRequest(`https://example.com/api/curation/prefill?${new URLSearchParams({ url: sourceUrl })}`)

describe('GET /api/curation/prefill', () => {
  it('does not sign an unavailable observation', async () => {
    vi.mocked(getPrefillFromSourceUrl).mockResolvedValue({
      sourcePlatform: 'printables', licenseId: null, originalAuthor: null, originalAuthorUrl: null,
      description: null, instructions: null, material: null, layerHeight: null,
      estimatedPrintTime: null, estimatedMaterialUsage: null,
    })
    const response = await GET(request)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ signature: null })
  })

  it('signs an explicit absence returned by the source', async () => {
    vi.mocked(getPrefillFromSourceUrl).mockResolvedValue({
      sourcePlatform: 'printables', licenseId: null, originalAuthor: null, originalAuthorUrl: null,
      description: null, instructions: null, material: null, layerHeight: null,
      estimatedPrintTime: null, estimatedMaterialUsage: null, sourceLicense: null,
    })
    const response = await GET(request)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      prefill: { sourceLicense: null },
      signature: signSourceLicense('curator', sourceUrl, null),
    })
  })
})
