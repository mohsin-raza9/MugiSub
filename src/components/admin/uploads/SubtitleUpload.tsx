'use client';
import NeonUpload, { type MediaUploadProps } from './NeonUpload';
export default function SubtitleUpload(props: MediaUploadProps) {
  return <NeonUpload {...props} kind='subtitles' />;
}
