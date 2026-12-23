import { randomUUID } from 'node:crypto';
import { ApiError } from './accounts.mjs';

const platforms=['web','android','ios'];
const errorNames=['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError','EvalError','Other'];
const safePart=value=>typeof value==='string'&&value.length<=48&&/^[\p{L}\d ._()+-]*$/u.test(value) ? value : '';

export function supportDiagnostics(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS request_diagnostics(request TEXT PRIMARY KEY,owner TEXT NOT NULL,created INTEGER NOT NULL,
      platform TEXT NOT NULL,system TEXT NOT NULL,app TEXT NOT NULL,build TEXT NOT NULL,model TEXT NOT NULL,
      source TEXT NOT NULL,signature TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS diagnostics_owner ON request_diagnostics(owner,created);
    CREATE TRIGGER IF NOT EXISTS clear_request_diagnostics AFTER DELETE ON requests BEGIN
      DELETE FROM request_diagnostics WHERE request=OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS erase_account_diagnostics AFTER DELETE ON profiles BEGIN
      DELETE FROM requests WHERE id IN (SELECT request FROM request_diagnostics WHERE owner=OLD.id);
    END;
  `);
  const add=db.prepare('INSERT INTO request_diagnostics VALUES (?,?,?,?,?,?,?,?,?,?)');
  const total=db.prepare('SELECT count(*) AS count FROM request_diagnostics WHERE owner=? AND source=? AND created>?');
  const latest=db.prepare('SELECT 1 FROM request_diagnostics WHERE owner=? AND source=? AND signature=? AND created>?');

  function submit(me,account,action) {
    const manual=action.type==='bugReport';
    const device=action.device;
    const now=Date.now();
    if(!manual&&(!me.diagnosticsOptIn||action.owner!==me.id))throw new ApiError('Tanılama izni gerekiyor.',403);
    if(!manual&&(!device||!platforms.includes(device.platform)||!['render','runtime'].includes(action.source)||
      !errorNames.includes(action.errorName)))throw new ApiError('Tanılama verisi geçersiz.');
    if(manual) {
      const text=typeof action.note==='string'?action.note.trim():'';
      if(!text||text.length>1500)throw new ApiError('Sorunu 1–1500 karakterle açıkla.');
      if(device!==undefined&&(!device||!platforms.includes(device.platform)))throw new ApiError('Cihaz bilgisi geçersiz.');
    }
    const source=manual?'manual':action.source;
    const signature=manual?'':action.errorName;
    if(manual && total.get(me.id,source,now-3_600_000).count>=8)throw new ApiError('Daha sonra yeniden dene.',429);
    if(!manual&&(latest.get(me.id,source,signature,now-3_600_000)||total.get(me.id,source,now-86_400_000).count>=10))return;
    const id=randomUUID();
    db.prepare('INSERT INTO requests(id,kind,email,note,created) VALUES(?,?,?,?,?)')
      .run(id,manual?'bug':'crash',manual?account.email:'',manual?action.note.trim():'',now);
    add.run(id,me.id,now,device?.platform??'',safePart(device?.system),safePart(device?.app),safePart(device?.build),
      safePart(device?.model),source,signature);
  }
  return {submit};
}
