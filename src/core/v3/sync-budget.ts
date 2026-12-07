// Wire budgets count actual UTF-8 JSON bytes, not characters or row count.
export const SYNC_REQUEST_BYTES=1024*1024;
export const SYNC_RESPONSE_BYTES=8*1024*1024;
export const SYNC_FRAME_BYTES=64*1024*1024;
export const SYNC_SNAPSHOT_BYTES=128*1024*1024;
export const jsonBytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
