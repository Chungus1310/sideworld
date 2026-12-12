import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export function openDB(location=':memory:') {
  const sqlite=new DatabaseSync(location);
  // WAL lets browser-test readers poll while the scheduler commits; a long
  // busy_timeout absorbs contention spikes instead of failing a whole tick.
  sqlite.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000;${location!==':memory:'?' PRAGMA journal_mode=WAL;':''}`);
  const changes=sqlite.prepare('SELECT changes() count');
  class LocalStatement {
    constructor(query,args=[]){this.query=query;this.args=args;}
    bind(...args){return new LocalStatement(this.query,args.map(value=>value instanceof ArrayBuffer?new Uint8Array(value):value));}
    async first(){return sqlite.prepare(this.query).get(...this.args)??null;}
    async all(){return {results:sqlite.prepare(this.query).all(...this.args),meta:{changes:0}};}
    execute(){
      const statement=sqlite.prepare(this.query);
      const reads=statement.columns().length>0;
      if(reads){
        const results=statement.all(...this.args);
        return {results,meta:{changes:changes.get().count}};
      }
      const result=statement.run(...this.args);
      return {results:[],meta:{changes:result.changes}};
    }
    async run(){return this.execute();}
  }
  const DB={
    prepare:(query)=>new LocalStatement(query),
    async batch(statements){
      sqlite.exec('BEGIN IMMEDIATE');
      try{
        const results=statements.map(statement=>statement.execute());
        sqlite.exec('COMMIT');
        return results;
      }catch(error){sqlite.exec('ROLLBACK');throw error;}
    }
  };
  return {sqlite,DB};
}
export function migrate(sqlite){
  sqlite.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
  const names=readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort();
  for(const file of names){
    if(sqlite.prepare('SELECT 1 FROM local_migrations WHERE name=?').get(file))continue;
    sqlite.exec('BEGIN IMMEDIATE');
    try{
      sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
      sqlite.prepare('INSERT INTO local_migrations VALUES(?)').run(file);
      sqlite.exec('COMMIT');
    }catch(error){sqlite.exec('ROLLBACK');throw error;}
  }
  return names;
}
export function seed(sqlite){
  sqlite.exec('BEGIN IMMEDIATE');
  try{sqlite.exec(readFileSync(new URL('../fixtures/seed.sql',import.meta.url),'utf8'));sqlite.exec('COMMIT');}
  catch(err){sqlite.exec('ROLLBACK');throw err;}
}

