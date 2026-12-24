'use client';
import NeonUpload, { type MediaUploadProps } from './NeonUpload';
export default function BannerUpload(props: MediaUploadProps) {
  return <NeonUpload {...props} kind='banners' />;
}
