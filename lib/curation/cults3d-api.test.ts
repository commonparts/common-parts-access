import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPrefillFromSourceUrl } from './prefill'
import { enabledImageImportPlatforms, resolveSourceGallery } from './source-images'
import { getLicenseBySpdxId } from '@/lib/supabase/queries/licenses'

vi.mock('@/lib/supabase/queries/platforms', () => ({
  getActiveSourcePlatforms: async () => [{ slug: 'cults3d', base_url: 'https://cults3d.com' }],
}))

vi.mock('@/lib/supabase/queries/licenses', () => ({
  getLicenseBySpdxId: vi.fn(),
}))

const SOURCE_URL = 'https://www.cults3d.com/fr/mod%C3%A8le-3d/maison/poignee-de-porte?ref=test'

describe('Cults3D curation', () => {
  beforeEach(() => {
    vi.stubEnv('CULTS3D_USERNAME', 'curator')
    vi.stubEnv('CULTS3D_API_KEY', 'secret')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('prefills the creator and instructions and looks up the declared SPDX license', async () => {
    const fetchMock = vi.fn(async () => Response.json({
      data: { creation: {
        creator: { nick: 'Designer', shortUrl: 'https://cults3d.com/@Designer' },
        description: '<p>Print one copy.</p>',
        license: { spdxId: 'CC-BY-4.0' },
      } },
    }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await getPrefillFromSourceUrl(SOURCE_URL)).toMatchObject({
      sourcePlatform: 'cults3d',
      originalAuthor: 'Designer',
      originalAuthorUrl: 'https://cults3d.com/@Designer',
      instructions: 'Print one copy.',
      description: null,
    })
    expect(getLicenseBySpdxId).toHaveBeenCalledWith('CC-BY-4.0')
    expect(fetchMock).toHaveBeenCalledWith('https://cults3d.com/graphql', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Basic Y3VyYXRvcjpzZWNyZXQ=' }),
      body: expect.stringContaining('"variables":{"slug":"poignee-de-porte"}'),
      redirect: 'error',
    }))
  })

  it('only reports absence after a successful response with no license', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({
        data: { creation: { creator: { nick: 'Designer' }, license: null } },
        errors: [{ path: ['creation', 'license'] }],
      }))
      .mockResolvedValueOnce(Response.json({ data: { creation: { license: null } } })))

    expect(await getPrefillFromSourceUrl(SOURCE_URL)).not.toHaveProperty('sourceLicense')
    const partial = await getPrefillFromSourceUrl(SOURCE_URL)
    expect(partial).not.toHaveProperty('sourceLicense')
    expect(partial.originalAuthor).toBe('Designer')
    expect(await getPrefillFromSourceUrl(SOURCE_URL)).toHaveProperty('sourceLicense', null)
  })

  it('leaves the license unverified when the registry lookup fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      data: { creation: { license: { spdxId: 'CC-BY-4.0' } } },
    })))
    vi.mocked(getLicenseBySpdxId).mockRejectedValueOnce(new Error('Registry unavailable'))
    expect(await getPrefillFromSourceUrl(SOURCE_URL)).not.toHaveProperty('sourceLicense')
  })

  it('only detects the platform when a credential is missing', async () => {
    vi.stubEnv('CULTS3D_API_KEY', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect(await getPrefillFromSourceUrl(SOURCE_URL)).toMatchObject({
      sourcePlatform: 'cults3d',
      originalAuthor: null,
    })
    expect(enabledImageImportPlatforms()).not.toContain('cults3d')
    expect(resolveSourceGallery(SOURCE_URL)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lists only Cults HTTPS images in gallery order and downloads without API credentials', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      data: { creation: { illustrations: [
        { position: 2, imageUrl: 'https://images.cults3d.com/side.jpg' },
        { position: 0, imageUrl: 'https://example.com/other.png' },
        { position: 1, imageUrl: 'https://fbi.cults3d.com/uploaders/123/illustration-file/456/front.png' },
        { position: 3, imageUrl: 'http://fbi.cults3d.com/back.png' },
        { position: 4, imageUrl: 'https://fbi.cults3d.com.example.com/back.png' },
        { position: 5, imageUrl: 'https://files.cults3d.com/top.png' },
      ] } },
    })))
    expect(enabledImageImportPlatforms()).toContain('cults3d')
    const gallery = resolveSourceGallery('https://cults3d.com/en/3d-model/home/door-handle')
    expect(gallery?.downloadHeaders).toEqual({})
    expect(await gallery?.listImageUrls()).toEqual([
      'https://fbi.cults3d.com/uploaders/123/illustration-file/456/front.png',
      'https://images.cults3d.com/side.jpg',
      'https://files.cults3d.com/top.png',
    ])
    expect(resolveSourceGallery(SOURCE_URL.replace('www.cults3d.com', 'example.com'))).toBeNull()
    expect(resolveSourceGallery(SOURCE_URL.replace('poignee-de-porte', '%FF'))).toBeNull()
  })
})
