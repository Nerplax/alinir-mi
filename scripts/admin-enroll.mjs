import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const parent = join(process.env.LOCALAPPDATA || homedir(), 'AlinirMi', 'admin-enrollment');
await mkdir(parent,{recursive:true,mode:0o700});
const directory = await mkdtemp(join(parent,'operator-'));
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const bits = [...randomBytes(20)].map(byte => byte.toString(2).padStart(8,'0')).join('');
const secret = bits.match(/.{5}/g).map(group => alphabet[parseInt(group,2)]).join('');
await writeFile(join(directory,'authenticator-key.txt'),secret+'\n',{flag:'wx',mode:0o600});
await writeFile(join(directory,'operator-password.txt'),randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600});
console.log(directory);
