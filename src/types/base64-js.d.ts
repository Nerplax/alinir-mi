declare module 'base64-js' {
  export function toByteArray(value:string):Uint8Array;
  export function fromByteArray(value:Uint8Array):string;
}
