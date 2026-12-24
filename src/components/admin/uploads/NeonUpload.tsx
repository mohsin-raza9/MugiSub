'use client';
import React, { useState } from 'react';
import { uploadAdminMedia, type UploadKind } from '@/utils/admin-media-upload';
import { cleanupAdminMediaReference } from '@/utils/admin-media-cleanup';

export interface MediaUploadProps {
  folderName?: string; currentUrl?: string | null; currentPublicId?: string | null;
  currentAssetId?: string | null;
  onUpload: (url: string, publicId: string, asset?: { provider: 'NEON'; assetId: string }) => void; onRemove?: () => void;
  ownerId?: string; slot?: number; onFileSelected?: (file: File) => void;
}
export default function NeonUpload({ kind, ...props }: MediaUploadProps & { kind: UploadKind }) {
  const [owner, setOwner] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const ownerId = props.ownerId || owner;
  const busy = progress !== null;
  const accept = kind === 'subtitles' ? '.srt,.ass,.vtt' : kind === 'trailers' ? '.mp4,.webm' : '.jpg,.jpeg,.png,.webp,.avif';
  async function send(file?: File) {
    if (!file || busy) return;
    if (props.onFileSelected) { props.onFileSelected(file); setMessage('File ready for upload after the record is created.'); return; }
    setMessage(''); setProgress(0);
    try {
      const result = await uploadAdminMedia(file, kind, ownerId, props.slot ?? 0, setProgress, props.currentAssetId);
      if (!props.currentAssetId && props.currentPublicId) {
        await cleanupAdminMediaReference({ url: props.currentUrl, publicId: props.currentPublicId });
      }
      props.onUpload(result.url, '', { provider: 'NEON', assetId: result.id });
      setMessage('Upload saved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Upload failed.');
    } finally { setProgress(null); }
  }
  async function remove() {
    if (busy || !props.currentUrl) return;
    setMessage(''); setProgress(0);
    try {
      await cleanupAdminMediaReference({ url: props.currentUrl, publicId: props.currentPublicId, assetId: props.currentAssetId });
      props.onRemove?.();
      setMessage('Media removal queued.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Media removal failed.'); }
    finally { setProgress(null); }
  }
  return <div className="space-y-1 w-full">
    <label className="block text-[9px] font-mono font-bold uppercase">{kind}</label>
    {!props.ownerId && !props.onFileSelected && <label className="block text-xs">
      Existing {kind === 'subtitles' ? 'Subtitle' : 'Anime'} ID
      <input value={owner} onChange={e => setOwner(e.target.value)} disabled={busy} className="border p-1 w-full" />
      <span>Create the record first, then enter its ID to attach media.</span>
    </label>}
    {props.currentUrl && kind !== 'subtitles' && kind !== 'trailers' &&
      <img src={props.currentUrl} alt={kind} className="w-full h-20 object-cover border border-[#8c8f94]" />}
    {props.currentUrl && <p className="text-xs">Media attached. Replacement and deletion are managed separately.</p>}
    {props.currentUrl && props.onRemove && <button type="button" onClick={() => void remove()} disabled={busy} className="border px-2 py-1 text-xs disabled:opacity-50">Remove media</button>}
    <div className="border border-dashed border-[#8c8f94] bg-[#e5e7eb] p-2"
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (ownerId || props.onFileSelected) void send(e.dataTransfer.files[0]); }}>
      <input aria-label={'Upload ' + kind} type="file" accept={accept} disabled={busy || (!ownerId && !props.onFileSelected)}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void send(file); }} />
      {busy && <p role="status">{progress === 100 ? 'Verifying and attaching…' : 'Uploading ' + progress + '%'}</p>}
    </div>
    {message && <p role="status" className="text-xs">{message}</p>}
  </div>;
}
