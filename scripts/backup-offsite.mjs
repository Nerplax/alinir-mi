import { offsiteSettings, offsiteStore } from '../server/offsite-backup.mjs';

const [operation, day, path] = process.argv.slice(2);
if(!['upload','restore'].includes(operation)||!day||!path) {
  throw Error('Kullanım  node scripts/backup-offsite.mjs <upload|restore> <YYYY-AA-GG> <veritabanı>');
}
const settings=offsiteSettings();
if(!settings)throw Error('Önce dış yedek deposu ayarlarını tanımla.');
const store=offsiteStore(settings);
try {
  if(operation==='upload')console.log('Offsite backup:',day,await store.upload(path,day));
  else {
    await store.restore(day,path);
    console.log('Şifreli yedek ayrı dosyaya doğrulanarak geri yüklendi.');
  }
} finally { store.close(); }
