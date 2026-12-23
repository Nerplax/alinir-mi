import { archiveKey, databaseArchive } from '../server/database-archive.mjs';

const [operation, input, output] = process.argv.slice(2);
if (!['create','restore'].includes(operation) || !input || !output) {
  throw Error('Kullanım  node scripts/backup-archive.mjs <create|restore> <kaynak> <yeni-dosya>');
}
await databaseArchive(operation,input,output,archiveKey(process.env.ALINIR_BACKUP_KEY));
console.log(operation === 'create' ? 'Şifreli yedek oluşturuldu.' : 'Yedeğin kimlik doğrulaması ve SQLite bütünlüğü doğrulandı.');
