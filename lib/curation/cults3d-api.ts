import 'server-only'

import { serverEnv } from '@/lib/env'

export const CULTS3D_BASE_URL = 'https://cults3d.com'
const REQUEST_TIMEOUT_MS = 5000

/** Both credentials are required for server-side access to the Cults API. */
export function isCults3dConfigured(): boolean {
  return Boolean(serverEnv('CULTS3D_USERNAME') && serverEnv('CULTS3D_API_KEY'))
}

/** Looks up a creation by slug. Missing credentials and upstream failures leave the form manual. */
export async function queryCults3dCreation<T>(
  slug: string,
  fields: string,
  onGraphqlErrors?: (errors: readonly unknown[]) => void,
): Promise<T | null> {
  const username = serverEnv('CULTS3D_USERNAME')
  const apiKey = serverEnv('CULTS3D_API_KEY')
  if (!username || !apiKey) return null

  try {
    const credentials = Buffer.from(`${username}:${apiKey}`, 'utf8').toString('base64')
    const response = await fetch(`${CULTS3D_BASE_URL}/graphql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: `query($slug: String!) { creation(slug: $slug) { ${fields} } }`,
        variables: { slug },
      }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) {
      console.error(`Cults3D API: HTTP ${response.status}`)
      return null
    }

    // Only the requested creation is used. GraphQL can return partial data alongside errors.
    const body = (await response.json()) as { data?: { creation?: T | null }; errors?: unknown[] } | null
    if (body?.errors?.length) {
      console.error('Cults3D API: GraphQL errors')
      onGraphqlErrors?.(body.errors)
    }
    return body?.data?.creation ?? null
  } catch {
    console.error('Cults3D API: request failed')
    return null
  }
}
