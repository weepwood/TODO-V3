import type {WorkspaceId} from './contracts.ts';
export const mergeSections=['merge-manifest','merge-frame','merge-resolution'] as const;
export type MergeManifest={sequence:number;fingerprint:string;sourceWorkspace:WorkspaceId;sha256:string;frames:number;records:number};
export type MergeResolution={eventId:string;fingerprint:string;status:'ignored';actorDeviceId:string;at:string;basis:string;evidenceSha256:string};
export type MergeReport={fingerprint:string;sourceWorkspace:WorkspaceId;outcome:'applied'|'conflict';reason:string|null;against:string|null;entities:number;goals:number;status:'unresolved'|'ignored'|null;evidenceSha256:string};
