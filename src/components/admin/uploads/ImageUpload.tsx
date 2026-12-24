'use client';
import NeonUpload, { type MediaUploadProps } from './NeonUpload';
export default function ImageUpload(props: MediaUploadProps) {
  return <NeonUpload {...props} kind='posters' />;
}
