import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getLicenseBySpdxId } from '@/lib/supabase/queries/licenses'
import { getPrefillFromSourceUrl } from './prefill'

vi.mock('@/lib/supabase/queries/platforms', () => ({
  getActiveSourcePlatforms: async () => [
    { slug: 'printables', base_url: 'https://www.printables.com' },
    { slug: 'cults3d', base_url: 'https://cults3d.com' },
  ],
}))

vi.mock('@/lib/supabase/queries/licenses', () => ({ getLicenseBySpdxId: vi.fn() }))

const licenseId = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  vi.stubEnv('CULTS3D_USERNAME', 'curator')
  vi.stubEnv('CULTS3D_API_KEY', 'secret')
  vi.mocked(getLicenseBySpdxId).mockResolvedValue({
    id: licenseId, spdx_id: 'CC-BY-4.0', allows_commercial: true, allows_redistribution: true,
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe.each([
  { root: 'print', url: 'https://www.printables.com/model/123', unrelated: 'summary', field: 'abbreviation', value: 'CC-BY' },
  { root: 'creation', url: 'https://cults3d.com/en/3d-model/home/hinge', unrelated: 'description', field: 'spdxId', value: 'CC-BY-4.0' },
])('$root source license with GraphQL errors', ({ root, url, unrelated, field, value }) => {
  it('retains a valid license when another field fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      data: { [root]: { license: { [field]: value } } },
      errors: [{ path: [root, unrelated] }],
    })))

    expect(await getPrefillFromSourceUrl(url)).toMatchObject({ licenseId, sourceLicense: licenseId })
    expect(getLicenseBySpdxId).toHaveBeenCalledWith('CC-BY-4.0')
  })

  it.each(['license', 'parent', 'unknown'])('omits verification for a %s error', async (location) => {
    const path = location === 'license' ? [root, 'license', field] : location === 'parent' ? [root] : undefined
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      data: { [root]: { license: { [field]: value } } },
      errors: [{ path: [root, unrelated] }, { path }],
    })))

    const result = await getPrefillFromSourceUrl(url)
    expect(result.licenseId).toBeNull()
    expect(result).not.toHaveProperty('sourceLicense')
    expect(getLicenseBySpdxId).not.toHaveBeenCalled()
  })
})
