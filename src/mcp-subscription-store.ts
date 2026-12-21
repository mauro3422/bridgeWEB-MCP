import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {createRequire} from 'node:module';
type StoreDb = {
  exec(sql:string):void;
  close():void;
  prepare(sql:string):{
    run(...args:unknown[]):unknown;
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
  const locks = new Map<string,Promise<void>>();
  const remove = async(id:string)=>{ db.prepare("DELETE FROM subscriptions WHERE id=?").run(id); };
  return {
    remove,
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
      db.prepare("INSERT OR REPLACE INTO subscriptions VALUES(?,?,?,?)")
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
