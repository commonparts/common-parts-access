import { NextRequest } from 'next/server'
import { beforeEach, expect, it, vi } from 'vitest'
import { POST } from './route'

const { upload, remove, register } = vi.hoisted(() => ({
  upload: vi.fn(), remove: vi.fn(), register: vi.fn(),
}))

const draftId = '10000000-0000-4000-8000-000000000001'
const userId = '10000000-0000-4000-8000-000000000002'
const imageUrl = 'https://media.printables.com/photo.png'

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({
    auth: { getUser: () => Promise.resolve({ data: { user: { id: userId } } }) },
    storage: { from: () => ({ upload, remove }) },
  }),
}))
vi.mock('@/lib/supabase/queries/curation', () => ({
  getCurationDraft: () => Promise.resolve({
    id: draftId, user_id: userId, status: 'draft', image_file_count: 0,
    images: null, thumbnail_url: null, source_url: 'https://www.printables.com/model/42',
  }),
}))
vi.mock('@/lib/supabase/queries/part-files', () => ({ registerDraftPartFiles: register }))
vi.mock('@/lib/api/translations', () => ({ getApiTranslations: () => (key: string) => key }))
vi.mock('@/lib/curation/source-images', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/curation/source-images')>(),
  resolveSourceGallery: () => ({ listImageUrls: () => Promise.resolve([imageUrl]) }),
  downloadSourceImage: () => Promise.resolve({ ok: true, bytes: new ArrayBuffer(16) }),
}))

function importImages() {
  return POST(new NextRequest(`https://example.test/api/curation/drafts/${draftId}/import-images`), {
    params: Promise.resolve({ id: draftId }),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  upload.mockResolvedValue({ error: null })
  remove.mockResolvedValue({ error: null })
})

it.each([
  { saved: false, error: null, status: 409 },
  { saved: null, error: { code: '23514' }, status: 500 },
])('removes this attempt’s upload after a confirmed rejection ($status)', async ({ saved, error, status }) => {
  register.mockResolvedValue({ saved, error })

  expect((await importImages()).status).toBe(status)
  expect(remove).toHaveBeenCalledExactlyOnceWith([upload.mock.calls[0][0]])
})

it.each(['', '40003'])('preserves the first upload and uses a fresh numbered path on retry (%s)', async (code) => {
  register.mockResolvedValueOnce({ saved: null, error: { code } })
    .mockResolvedValueOnce({ saved: true, images: [], error: null })

  expect((await importImages()).status).toBe(500)
  expect(await (await importImages()).json()).toEqual({ imported: 1, images: [] })

  const [first, retry] = upload.mock.calls.map(([path]) => path)
  expect(first).toMatch(/\/thumbnails\/00-photo-.*\.png$/)
  expect(retry).toMatch(/\/thumbnails\/00-photo-.*\.png$/)
  expect(first).not.toBe(retry)
  expect(remove).not.toHaveBeenCalled()
})
