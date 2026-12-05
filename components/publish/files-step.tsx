'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FileUploader } from '@/components/ui/file-uploader'
import { Label } from '@/components/ui/label'
import { RegisteredImages } from '@/components/publish/registered-images'
import type { PartUploadFormState } from '@/hooks/use-part-upload-form-state'
import { FILE_TYPES } from '@/constants/app'
import { isValidHttpUrl } from '@/lib/utils/validation'

interface FilesStepProps {
  form: PartUploadFormState
  idPrefix: string
  /**
   * True when the files stay at the source. The part-file drop zone is then
   * hidden entirely rather than shown disabled — a control that cannot be used
   * is not an explanation of why.
   */
  referenced?: boolean
  /** Where the files actually live, for a referenced part. */
  sourceUrl?: string | null
  modelFileCount: number
  /** Registered image URLs in canonical order. */
  imageUrls: string[]
  uploading: boolean
  /**
   * False while the session is still resolving the owner id the storage path
   * needs — uploading before that silently does nothing.
   */
  uploadReady?: boolean
  onUpload: () => void
  /**
   * Source-gallery import running in the background. The photo field and the
   * upload button are disabled meanwhile: the import overwrites the part's
   * image list from a snapshot taken before it ran, so a photo uploaded
   * concurrently would drop out of it (#357).
   */
  importingImages?: boolean
  /** Inline judgements owned by this step. */
  judgements?: React.ReactNode
  /** One line under the upload button, explaining what happens on upload. */
  helpText?: string
}

/**
 * The Files step, shared by both tracks (issue #302). Files register as soon
 * as they upload, so leaving the session never loses them.
 *
 * A referenced part has no part-file drop zone at all: the files are at the
 * source and uploading them here would contradict the reason it is referenced.
 * Photos are still welcome either way.
 */
export function FilesStep({
  form,
  idPrefix,
  referenced = false,
  sourceUrl,
  modelFileCount,
  imageUrls,
  uploading,
  uploadReady = true,
  onUpload,
  importingImages = false,
  judgements,
  helpText,
}: FilesStepProps) {
  const t = useTranslations('FilesStep')
  const photoUpload = useTranslations('PhotoUpload')
  const { formData } = form
  const nothingSelected = formData.files.length === 0 && formData.thumbnails.length === 0
  const modelFilesId = `${idPrefix}-model-files`
  const photosId = `${idPrefix}-photos`
  const photoOptimizationId = `${photosId}-optimization`

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{t('title')}</CardTitle>
        <div className="flex gap-2xs">
          {!referenced && (
            <Badge variant={modelFileCount > 0 ? 'soft' : 'outline'}>
              {t('modelFileCount', { count: modelFileCount })}
            </Badge>
          )}
          <Badge variant={imageUrls.length > 0 ? 'soft' : 'outline'}>
            {t('imageCount', { count: imageUrls.length })}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-md">
        <div className="grid grid-cols-1 gap-md md:grid-cols-2">
          {referenced ? (
            <div className="space-y-2xs">
              <Label>{t('referencedLabel')}</Label>
              <p className="rounded-md border border-border-subtle bg-bg-subtle p-sm text-sm text-text-secondary">
                {t.rich('referenced', {
                  source: (chunks) =>
                    sourceUrl && isValidHttpUrl(sourceUrl) ? (
                      <a
                        href={sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-text-primary underline"
                      >
                        {chunks}
                      </a>
                    ) : (
                      chunks
                    ),
                })}
              </p>
            </div>
          ) : (
            <div className="space-y-2xs">
              <Label htmlFor={modelFilesId}>{t('modelFiles')}</Label>
              <FileUploader
                id={modelFilesId}
                accept={FILE_TYPES.MODEL_FILES.join(',')}
                multiple
                onFilesSelect={(files) => form.setValue('files', files)}
              />
              {formData.files.length > 0 && (
                <p className="text-sm text-text-secondary">
                  {t('selected', { names: formData.files.map((f) => f.name).join(', ') })}
                </p>
              )}
            </div>
          )}

          <div className="space-y-2xs">
            <Label htmlFor={photosId}>{t('photos')}</Label>
            {importingImages && <p className="text-sm text-text-secondary">{t('importing')}</p>}
            <FileUploader
              id={photosId}
              aria-describedby={photoOptimizationId}
              accept={FILE_TYPES.IMAGE_FILES.join(',')}
              multiple
              disabled={importingImages}
              onFilesSelect={(files) => form.setValue('thumbnails', files)}
            />
            <p id={photoOptimizationId} className="text-sm text-text-secondary">
              {photoUpload('optimizationNotice')}
            </p>
            {formData.thumbnails.length > 0 && (
              <p className="text-sm text-text-secondary">
                {t('selected', { names: formData.thumbnails.map((f) => f.name).join(', ') })}
              </p>
            )}
          </div>
        </div>

        <RegisteredImages urls={imageUrls} />

        <div className="flex items-center gap-sm">
          <Button
            id={`${idPrefix}-upload`}
            onClick={onUpload}
            disabled={uploading || !uploadReady || importingImages || nothingSelected}
          >
            {uploading ? t('uploading') : t('upload')}
          </Button>
          <p className="text-sm text-text-secondary">
            {!uploadReady ? t('preparing') : importingImages ? t('afterImport') : (helpText ?? t('help'))}
          </p>
        </div>

        {judgements && (
          <div className="space-y-sm border-t border-border-subtle pt-md">{judgements}</div>
        )}
      </CardContent>
    </Card>
  )
}
