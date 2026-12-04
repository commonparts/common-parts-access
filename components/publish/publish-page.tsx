'use client'

import * as React from 'react'
import Image from 'next/image'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { Trash2 } from 'lucide-react'
import { DashboardShell } from '@/components/layout/dashboard-shell'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmationDialog } from '@/components/common/confirmation-dialog'
import { ElsewhereTrack } from '@/components/publish/elsewhere-track'
import { OrientationQuestion } from '@/components/publish/orientation-question'
import { OriginalTrack } from '@/components/publish/original-track'
import { mergeDraftLists, type PublishDraft } from '@/lib/publish/drafts'
import type { PublishTrack } from '@/lib/publish/tracks'

/** Rendered width of a draft thumbnail: the `2xl` spacing token (64px). */
const DRAFT_THUMBNAIL_SIZES = '64px'

type Session =
  | { mode: 'idle' }
  | { mode: 'new'; track: PublishTrack }
  | { mode: 'resume'; track: PublishTrack; draftId: string }

interface PublishPageProps {
  /** Source platforms the server can import a gallery from (#431). */
  imageImportPlatforms: readonly string[]
}

/**
 * The single entry point for publishing a part (issue #303).
 *
 * One orientation question routes a new session onto one of two tracks that
 * share the same five steps. The tracks are not merged behind it: each still
 * talks to its own engine, and the `origin_type` scoping on those endpoints is
 * what keeps either from touching the other's drafts.
 *
 * The landing state is the contributor's open drafts across both tracks,
 * merged client-side because the two list endpoints are scoped and neither can
 * see the other's rows.
 */
export function PublishPage({ imageImportPlatforms }: PublishPageProps) {
  const t = useTranslations('PublishPage')
  const tracks = useTranslations('PublishTracks')
  const format = useFormatter()
  const now = useNow()
  const [session, setSession] = React.useState<Session>({ mode: 'idle' })
  const [drafts, setDrafts] = React.useState<PublishDraft[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = React.useState<PublishDraft | null>(null)
  const [deleting, setDeleting] = React.useState(false)

  const loadDrafts = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [originalRes, elsewhereRes] = await Promise.all([
        fetch('/api/upload/drafts'),
        fetch('/api/curation/drafts'),
      ])
      const originalJson = await originalRes.json().catch(() => ({}))
      const elsewhereJson = await elsewhereRes.json().catch(() => ({}))

      if (!originalRes.ok || !elsewhereRes.ok) {
        setError(originalJson.error || elsewhereJson.error || t('loadFailed'))
        return
      }

      setDrafts(
        mergeDraftLists(
          Array.isArray(originalJson.drafts) ? originalJson.drafts : [],
          Array.isArray(elsewhereJson.drafts) ? elsewhereJson.drafts : [],
        ),
      )
    } catch {
      setError(t('loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [t])

  React.useEffect(() => {
    if (session.mode === 'idle') {
      loadDrafts()
    }
  }, [session.mode, loadDrafts])

  const exitSession = React.useCallback(() => setSession({ mode: 'idle' }), [])

  // Drafts are parts rows, so deletion reuses the owner-gated part delete
  // endpoint, which removes the row and cleans up the stored files. For a
  // draft on the elsewhere track it also frees its source URL for a new one.
  const handleConfirmDelete = async () => {
    const target = pendingDelete
    if (!target) return
    setDeleting(true)
    setError(null)
    try {
      const res = await fetch(`/api/parts/${encodeURIComponent(target.slug)}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        throw new Error(json.error || t('deleteFailed'))
      }
      setDrafts((current) => current.filter((draft) => draft.id !== target.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('deleteFailed'))
    } finally {
      setPendingDelete(null)
      setDeleting(false)
    }
  }

  return (
    <DashboardShell
      title={t('title')}
      description={t('description')}
    >
      {session.mode === 'idle' && (
        <div className="space-y-lg">
          {error && (
            <Alert>
              {error}
            </Alert>
          )}

          <OrientationQuestion onChoose={(track) => setSession({ mode: 'new', track })} />

          <div className="space-y-md">
            <h2 className="font-heading text-heading-sm font-semibold text-text-primary">{t('inProgress')}</h2>

            {loading ? (
              <p className="text-sm text-text-secondary">{t('loading')}</p>
            ) : drafts.length === 0 ? (
              <Card>
                <CardContent className="pt-md">
                  <p className="text-sm text-text-secondary">{t('empty')}</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-sm">
                {drafts.map((draft) => (
                  <Card key={draft.id}>
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2xs space-y-0">
                      <CardTitle className="min-w-0 wrap-break-word text-base">{draft.name}</CardTitle>
                      <div className="flex flex-wrap items-center gap-2xs">
                        <Badge variant="outline">{tracks(`${draft.track}.badge`)}</Badge>
                        {draft.sourcePlatformName && (
                          <Badge>{draft.sourcePlatform === 'other' ? t('otherPlatform') : draft.sourcePlatformName}</Badge>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="flex items-center justify-between gap-sm">
                      <div className="flex min-w-0 items-center gap-sm">
                        {draft.thumbnailUrl && (
                          <div className="relative h-2xl w-2xl shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-subtle">
                            <Image
                              src={draft.thumbnailUrl}
                              alt=""
                              fill
                              sizes={DRAFT_THUMBNAIL_SIZES}
                              className="object-cover"
                            />
                          </div>
                        )}
                        <p className="min-w-0 truncate text-sm text-text-secondary">
                          {draft.updatedAt
                            ? t('lastEdited', { time: format.relativeTime(new Date(draft.updatedAt), now) })
                            : (draft.sourceUrl ?? t('draft'))}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2xs">
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setSession({ mode: 'resume', track: draft.track, draftId: draft.id })
                          }
                        >
                          {t('resume')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('deleteDraft', { name: draft.name })}
                          onClick={() => setPendingDelete(draft)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {session.mode !== 'idle' && session.track === 'original' && (
        <OriginalTrack
          draftId={session.mode === 'resume' ? session.draftId : null}
          onExit={exitSession}
        />
      )}

      {session.mode !== 'idle' && session.track === 'elsewhere' && (
        <ElsewhereTrack
          draftId={session.mode === 'resume' ? session.draftId : null}
          onExit={exitSession}
          imageImportPlatforms={imageImportPlatforms}
        />
      )}

      <ConfirmationDialog
        open={pendingDelete !== null}
        title={t('deleteTitle')}
        description={t('deleteConfirm', { name: pendingDelete?.name ?? '' })}
        confirmLabel={t('delete')}
        loadingLabel={t('deleting')}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) setPendingDelete(null)
        }}
        loading={deleting}
      />
    </DashboardShell>
  )
}
