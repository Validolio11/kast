/*
 * Відео з диска: зберігаються лише на цьому пристрої (таблиця db.videos), у синхронізацію не йдуть.
 * У нотатці — <span class="note-img note-video" data-local="<id>">.
 */
import { now } from '@/lib/time'
import { db } from './db'

export const MAX_VIDEO = 500 * 1024 * 1024

/** null — файл підходить; інакше — причина українською */
export function checkVideoFile(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith('video/')) return 'Це не відео'
  if (file.size > MAX_VIDEO) return 'Відео більше за 500 МБ'
  return null
}

/** Зберегти відео з диска; повертає id доданих і причини відмов (для тосту) */
export async function addVideos(owner: string, files: Iterable<File>): Promise<{ ids: string[]; rejected: string[] }> {
  const ids: string[] = []
  const rejected: string[] = []
  for (const file of files) {
    const why = checkVideoFile(file)
    if (why) {
      rejected.push(why)
      continue
    }
    const id = crypto.randomUUID()
    await db.videos.add({ id, owner, blob: file, name: file.name, type: file.type, size: file.size, createdAt: now() })
    ids.push(id)
  }
  return { ids, rejected }
}

const urls = new Map<string, string>()

/** Адреса для <video>; null — файлу на цьому пристрої немає */
export async function videoUrl(id: string): Promise<string | null> {
  const cached = urls.get(id)
  if (cached) return cached
  const rec = await db.videos.get(id)
  if (!rec) return null
  const url = URL.createObjectURL(rec.blob)
  urls.set(id, url)
  return url
}

/** id усіх локальних відео, на які посилається HTML */
export function localVideoIds(html: string): string[] {
  const ids = new Set<string>()
  for (const m of (html ?? '').matchAll(/data-local="([0-9a-fA-F-]{36})"/g)) ids.add(m[1])
  return [...ids]
}

const VIDEO_GRACE_MS = 30 * 86_400_000

/** Відео, прибране з тексту чи з видаленої нотатки, чистимо через 30 днів (як фото) */
export async function cleanupVideos(): Promise<void> {
  const cutoff = now() - VIDEO_GRACE_MS
  const old = (await db.videos.filter((v) => v.createdAt < cutoff).primaryKeys()) as string[]
  if (!old.length) return
  const used = new Set<string>()
  const scan = (html?: string) => localVideoIds(html ?? '').forEach((id) => used.add(id))
  for (const n of await db.notes.toArray()) if (!n.deleted) [n.html, ...(n.pages ?? [])].forEach(scan)
  for (const t of await db.tasks.toArray()) if (!t.deleted) scan(t.notesHtml)
  for (const id of old) {
    if (used.has(id)) continue
    await db.videos.delete(id)
    const url = urls.get(id)
    if (url) {
      URL.revokeObjectURL(url)
      urls.delete(id)
    }
  }
}
