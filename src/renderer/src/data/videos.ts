/*
 * Відео з диска: зберігаються лише на цьому пристрої (таблиця db.videos), у синхронізацію не йдуть.
 * У нотатці — <span class="note-img note-video" data-local="<id>">.
 */
/* eslint-disable @typescript-eslint/no-unused-vars */

export const MAX_VIDEO = 500 * 1024 * 1024

/** null — файл підходить; інакше — причина українською */
export function checkVideoFile(file: { type: string; size: number }): string | null {
  throw new Error('Не реалізовано: З2')
}

export async function addVideos(owner: string, files: Iterable<File>): Promise<{ ids: string[]; rejected: string[] }> {
  throw new Error('Не реалізовано: З2')
}

/** Адреса для <video>; null — файлу на цьому пристрої немає */
export async function videoUrl(id: string): Promise<string | null> {
  throw new Error('Не реалізовано: З2')
}

/** id усіх локальних відео, на які посилається HTML */
export function localVideoIds(html: string): string[] {
  throw new Error('Не реалізовано: З2')
}

export async function cleanupVideos(): Promise<void> {
  throw new Error('Не реалізовано: З2')
}
