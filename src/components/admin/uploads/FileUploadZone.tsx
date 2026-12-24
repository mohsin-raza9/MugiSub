'use client';
import type React from 'react';
import NeonUpload, { type MediaUploadProps } from './NeonUpload';
import type { UploadKind } from '@/utils/admin-media-upload';
type Props = MediaUploadProps & { accept: string; label: string; icon: React.ElementType; showPreview?: boolean; fileType?: 'image' | 'video' | 'subtitle'; kind?: UploadKind };
export default function FileUploadZone(props: Props) {
  return <NeonUpload {...props} kind={props.kind ?? (props.fileType === 'video' ? 'trailers' : props.fileType === 'subtitle' ? 'subtitles' : 'banners')} />;
}
