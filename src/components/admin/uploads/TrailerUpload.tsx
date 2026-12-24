'use client';
import NeonUpload, { type MediaUploadProps } from './NeonUpload';
export default function TrailerUpload(props: MediaUploadProps) {
  return <NeonUpload {...props} kind='trailers' />;
}
