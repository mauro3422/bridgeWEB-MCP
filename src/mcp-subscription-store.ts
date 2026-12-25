import {randomUUID,createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {createRequire} from 'node:module';
type StoreDb = {
  exec(sql:string):void;
  close():void;
  prepare(sql:string):{
    run(...args:unknown[]):{changes:number};
    all(...args:unknown[]):Record<string,unknown>[];
    get(id:string):Record<string,Uint8Array>|undefined;
  };
};
const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite') as {DatabaseSync:new(file:string)=>StoreDb};
import type {Subscription} from "./mcp-events.js";

// Single writer per host. The caller must provide a stable key from outside the DB.
export function subscriptionStore(file:string,key:Buffer) {
  if (key.length !== 32) throw Error("Invalid store key");
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE IF NOT EXISTS subscriptions(id TEXT PRIMARY KEY, nonce BLOB, tag BLOB, body BLOB)");
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=2500;
    CREATE TABLE IF NOT EXISTS delivery(
      subscription TEXT PRIMARY KEY REFERENCES subscriptions(id) ON DELETE CASCADE,
      event TEXT UNIQUE NOT NULL, due INTEGER, attempt INTEGER NOT NULL DEFAULT 0,
      lease TEXT, state TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE INDEX IF NOT EXISTS delivery_due ON delivery(due);
  `);
  const locks = new Map<string,Promise<void>>();
  const remove = async(id:string)=>{ db.prepare("DELETE FROM subscriptions WHERE id=?").run(id); };
  return {
    remove,
    scan(after:string) {
      return db.prepare("SELECT id FROM subscriptions WHERE id>? ORDER BY id LIMIT 64")
        .all(after).map(row=>String(row.id));
    },
    // One completion per subscription. Retain settled rows until unsubscribe
    // so scanning the same receipt cannot generate a second notification.
    enqueue(id:string, now=Date.now()) {
      if (!this.read(id,now)) return false;
      return db.prepare("INSERT INTO delivery(subscription,event,due) VALUES(?,?,?) ON CONFLICT(subscription) DO NOTHING")
        .run(id,randomUUID(),now).changes===1;
    },
    claim(now=Date.now()) {
      const lease=randomUUID();
      const [row]=db.prepare(`
        UPDATE delivery SET lease=?, due=?, attempt=attempt+1
        WHERE subscription=(SELECT d.subscription FROM delivery d
          JOIN subscriptions s ON s.id=d.subscription WHERE d.due<=? ORDER BY d.due LIMIT 1)
        RETURNING subscription,event,attempt
      `).all(lease,now+60000,now);
      if (!row) return null;
      const id=String(row.subscription);
      const attempt=Number(row.attempt);
      const settle=(state:"sent"|"failed"|"pending",due:number|null)=>
        db.prepare("UPDATE delivery SET state=?,due=?,lease=NULL WHERE subscription=? AND lease=?")
          .run(state,due,id,lease).changes===1;
      if (attempt>6 || !this.read(id,now)) {
        settle("failed",null);
        return null;
      }
      return {id,eventId:String(row.event),attempt,
        current(){
          return db.prepare("SELECT 1 FROM delivery WHERE subscription=? AND lease=? AND due>?")
            .all(id,lease,Date.now()).length===1;
        },
        finish(status:number,at=Date.now()) {
          if (status>=200 && status<300) return settle("sent",null);
          const retry=status===0 || status===408 || status===429 || status>=500;
          if (!retry || attempt>=6) return settle("failed",null);
          return settle("pending",at+1000*2**(attempt-1));
        }
      };
    },
    async locked<T>(id:string,fn:()=>Promise<T>):Promise<T> {
      const ready = locks.get(id) ?? Promise.resolve();
      let release!:()=>void;
      const next = new Promise<void>(resolve=>{ release=resolve; });
      locks.set(id,next);
      await ready;
      try { return await fn(); }
      finally { release(); if (locks.get(id)===next) locks.delete(id); }
    },
    async save(sub:Subscription) {
      const nonce=randomBytes(12);
      const cipher=createCipheriv("aes-256-gcm",key,nonce);
      cipher.setAAD(Buffer.from(sub.id));
      const body=Buffer.concat([cipher.update(JSON.stringify(sub)),cipher.final()]);
      db.prepare("INSERT INTO subscriptions VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET nonce=excluded.nonce,tag=excluded.tag,body=excluded.body")
        .run(sub.id,nonce,cipher.getAuthTag(),body);
    },
    read(id:string,now=Date.now()):Subscription|null {
      const row=db.prepare("SELECT * FROM subscriptions WHERE id=?").get(id);
      if (!row) return null;
      const cipher=createDecipheriv("aes-256-gcm",key,row.nonce as Uint8Array);
      cipher.setAAD(Buffer.from(id));
      cipher.setAuthTag(row.tag as Uint8Array);
      const raw=Buffer.concat([cipher.update(row.body as Uint8Array),cipher.final()]);
      const sub=JSON.parse(raw.toString()) as Subscription;
      return sub.id===id && Date.parse(sub.refreshBefore)>now ? sub : null;
    },
    close(){db.close();}
  };
}
