export type RecoverableEpisode = {
 animeId:string; episodeNumber:string; title:string; description:string; airDate:string; seasonId:string;
 subtitleUrl:string|null; subtitleFile?:File|null; subtitleLanguage:string; subtitleLanguageName:string; subtitleFormat:string;
 createdEpisodeId?:string; createdSubtitleId?:string; subtitlePublicId:string|null; subtitleAssetId?:string|null; subtitleIsVerified:boolean;
};
export async function saveEpisodeWithRecovery(item:RecoverableEpisode, deps:{
 createEpisode:(item:RecoverableEpisode)=>Promise<string>;
 createSubtitle:(item:RecoverableEpisode,episodeId:string)=>Promise<string>;
 uploadSubtitle:(file:File,subtitleId:string)=>Promise<unknown>;
 onProgress?:(state:RecoverableEpisode)=>void;
}) {
 let episodeId=item.createdEpisodeId; let subtitleId=item.createdSubtitleId;
 if(!episodeId) { episodeId=await deps.createEpisode(item); deps.onProgress?.({...item,createdEpisodeId:episodeId}); }
 if(item.subtitleFile){
  if(!subtitleId) { subtitleId=await deps.createSubtitle(item,episodeId); deps.onProgress?.({...item,createdEpisodeId:episodeId,createdSubtitleId:subtitleId}); }
  if(!item.subtitleAssetId) {
   const uploaded=await deps.uploadSubtitle(item.subtitleFile,subtitleId) as { id?:string } | void;
   const subtitleAssetId=uploaded?.id ?? null;
   deps.onProgress?.({...item,createdEpisodeId:episodeId,createdSubtitleId:subtitleId,subtitleAssetId});
   return {...item,createdEpisodeId:episodeId,createdSubtitleId:subtitleId,subtitleAssetId,subtitleFile:null};
  }
 }
 return {...item,createdEpisodeId:episodeId,createdSubtitleId:subtitleId,subtitleFile:null};
}
