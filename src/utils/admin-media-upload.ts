export type UploadKind = 'subtitles' | 'posters' | 'banners' | 'thumbnails' | 'trailers';

export async function uploadAdminMedia(file: File, kind: UploadKind, ownerId: string, slot = 0,
  progress: (value: number) => void = () => {}, replaceAssetId?: string | null) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(ownerId)) throw new Error('Enter a valid existing owner ID.');
  const metadata = async (body: object) => {
    const response = await fetch('/api/admin/media/direct', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Upload failed (' + response.status + '). Check the owner, file, or existing media slot.');
    return response.json();
  };
  const upload = await metadata({ action: 'start', kind, filename: file.name, sizeBytes: file.size, ownerId, slot });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    // File bytes go directly to Neon; Vercel handles only the small metadata requests.
    xhr.open('PUT', upload.url);
    for (const [name, value] of Object.entries(upload.headers as Record<string, string>)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    xhr.onerror = () => reject(new Error('Upload connection failed. The current media is unchanged; please retry.'));
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('Storage upload failed (' + xhr.status + '). Please retry.'));
    xhr.send(file);
  });
  const result = await metadata({ action: 'complete', intentId: upload.intentId, ...(replaceAssetId ? { replaceAssetId } : {}) });
  if (typeof result.asset?.id !== 'string' || typeof result.asset?.url !== 'string') throw new Error('Upload result was invalid. Check the record before retrying.');
  return result.asset as { id: string; url: string };
}
