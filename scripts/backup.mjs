import { resolve } from 'node:path';
import { backupDatabase } from '../server/database-backup.mjs';

const [sourcePath,destinationPath]=process.argv.slice(2);
if(!sourcePath||!destinationPath)throw Error('Kullanım  node scripts/backup.mjs <veritabanı> <yeni-yedek-dosyası>');
await backupDatabase(sourcePath,destinationPath);
console.log('Yedek doğrulandı ve kaydedildi  '+resolve(destinationPath));
