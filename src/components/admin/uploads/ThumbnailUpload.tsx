'use client';
import NeonUpload, { type MediaUploadProps } from './NeonUpload';
export default function ThumbnailUpload(props: MediaUploadProps) {
  return <NeonUpload {...props} kind='thumbnails' />;
}
