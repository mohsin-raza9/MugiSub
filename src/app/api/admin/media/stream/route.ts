import { NextResponse } from 'next/server';
import { requireAdminRole } from '@/lib/server-auth';
import { uploadMediaWithIntent, MediaUploadError } from '@/lib/media-upload-intents';

const kinds = ['subtitles','posters','banners','thumbnails','trailers'] as const;
type Kind = typeof kinds[number];
const limits: Record<Kind,number> = { subtitles:4*1024*1024,posters:10*1024*1024,banners:15*1024*1024,thumbnails:5*1024*1024,trailers:1024*1024*1024 };
const extensions: Record<Kind,string[]> = { subtitles:['srt','ass','vtt'],posters:['jpg','jpeg','png','webp','avif'],banners:['jpg','jpeg','png','webp','avif'],thumbnails:['jpg','jpeg','png','webp','avif'],trailers:['mp4','webm'] };
const publicKinds: Record<Kind,string> = {subtitles:'SUBTITLE',posters:'POSTER',banners:'BANNER',thumbnails:'THUMBNAIL',trailers:'TRAILER'};
const fail=(message:string,status:number)=>NextResponse.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
async function* streamBody(stream: ReadableStream<Uint8Array>) {
 const reader=stream.getReader();
 let completed=false;
 try { while(true) { const item=await reader.read(); if(item.done) { completed=true; return; } yield item.value; } }
 finally { if(!completed) await reader.cancel().catch(()=>{}); reader.releaseLock(); }
}
export async function POST(req:Request) {
 const {errorResponse}=await requireAdminRole(); if(errorResponse)return errorResponse;
 const h=req.headers, kind=h.get('x-media-kind') as Kind|null;
 let filename=''; try { filename=decodeURIComponent(h.get('x-media-filename')||''); } catch { return fail('Invalid filename',400); }
 const ownerId=h.get('x-media-owner-id')||'', slotText=h.get('x-media-slot')||'0';
 if(!kind||!kinds.includes(kind)||!req.body)return fail('Invalid streaming upload',400);
 const ext=filename.split('.').pop()?.toLowerCase()||'';
 if(!extensions[kind].includes(ext)||filename.length>255)return fail('Unsupported file type',415);
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(ownerId)||!/^(0|[1-9][0-9]?)$/.test(slotText))return fail('Invalid owner or slot',400);
 const length=h.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>limits[kind]))return fail('File exceeds size limit',413);
 try {
  const owner=kind==='subtitles'?{subtitleId:ownerId}:{animeId:ownerId};
  const result=await uploadMediaWithIntent({kind,filename,body:streamBody(req.body),owner,slot:Number(slotText)});
  const url=kind==='subtitles'?'/api/subtitles/download?subtitleId='+encodeURIComponent(ownerId):'/api/media?'+new URLSearchParams({animeId:ownerId,kind:publicKinds[kind],slot:slotText});
  return NextResponse.json({success:true,asset:{id:result.asset.id,kind:result.asset.kind,mimeType:result.asset.mimeType,sizeBytes:result.asset.sizeBytes?.toString()??null,originalName:result.asset.originalName,url}},{status:201,headers:{'Cache-Control':'no-store'}});
 } catch(error) { if(error instanceof MediaUploadError)return fail(error.message,error.status); return fail('Upload could not be completed',400); }
}
