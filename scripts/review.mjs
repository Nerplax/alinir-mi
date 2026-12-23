// Local operator tool. It uses the existing database on the server host.
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { accounts } from '../server/accounts.mjs';
import { createMediaStore } from '../server/api/media-store.mjs';
import { createSchema } from '../server/api/schema.mjs';

const [path,operation='list',id,confirmation]=process.argv.slice(2);
if(!path||!existsSync(path))throw Error('Mevcut veritabanının yolunu belirt.');
const db=new DatabaseSync(path);
db.exec('PRAGMA busy_timeout=5000');
function transaction(work){
  db.exec('BEGIN IMMEDIATE');
  try{const result=work();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}
}
try {
  if(operation==='list'){
    console.table(db.prepare("SELECT id,kind,created FROM requests WHERE status='open' ORDER BY created").all());
    console.table(db.prepare("SELECT id,reason,created FROM reports WHERE status='open' ORDER BY created").all());
  }else if(operation==='show'){
    const request=db.prepare('SELECT * FROM requests WHERE id=?').get(id);
    const report=db.prepare('SELECT * FROM reports WHERE id=?').get(id);
    console.log(request??report??'Kayıt bulunamadı.');
    if(report?.post){
      const row=db.prepare('SELECT data FROM posts WHERE id=?').get(report.post);
      if(row){const p=JSON.parse(row.data);console.log(report.entry?p.entries.find(e=>e.id===report.entry):{question:p.question,details:p.details,image:p.image,ballot:p.ballots?.[report.subject]});}
    }
  }else if(operation==='fulfil-deletion' && confirmation==='ownership-verified'){
    const schema=createSchema(db);
    schema.ensureIndexCurrent(transaction);
    const mediaStore=createMediaStore(db);
    const store=accounts(db,transaction,()=>{throw Error('Unexpected session creation');},undefined,{
      onProfileSaved:schema.syncProfileIndex,
      onPostSaved:schema.syncPostIndex,
      onPostDeleted:schema.removePostIndex,
      postsTouchedBy:schema.postsTouchedBy,
      membersReferencingPost:schema.membersReferencingPost,
      membersWithNoticesFrom:schema.membersWithNoticesFrom,
      onFeedChanged:schema.bumpFeedRev,
      mediaStore,
    });
    transaction(()=>{
      const req=db.prepare("SELECT email FROM requests WHERE id=? AND kind='deletion' AND status='open'").get(id);
      if(!req)throw Error('Açık silme talebi bulunamadı.');
      store.eraseVerified(req.email);
      db.prepare("UPDATE requests SET status='closed',email='',note='' WHERE id=?").run(id);
    });
    await mediaStore.flushDeletes();
  }else if(['suspend','dismiss','resolve','restore'].includes(operation)){
    transaction(()=>{
      if(operation==='resolve'){
        if(!db.prepare("UPDATE requests SET status='closed',email='',note='' WHERE id=? AND status='open' AND kind<>'deletion'").run(id).changes)throw Error('Açık destek talebi bulunamadı.');
        return;
      }
      const r=db.prepare('SELECT subject,status FROM reports WHERE id=?').get(id);
      if(!r)throw Error('Bildirim bulunamadı.');
      if(operation==='suspend')db.prepare('INSERT OR IGNORE INTO suspensions VALUES(?)').run(r.subject);
      if(operation==='restore')db.prepare('DELETE FROM suspensions WHERE subject=?').run(r.subject);
      db.prepare('UPDATE reports SET status=? WHERE id=?').run(operation,id);
    });
  }else throw Error('list | show ID | suspend ID | dismiss ID | restore ID | resolve ID | fulfil-deletion ID ownership-verified');
} finally {db.close();}
