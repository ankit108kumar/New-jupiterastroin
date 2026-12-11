import test from "node:test";
import assert from "node:assert/strict";
import { ensurePublicationQueue, enqueuePublicationRetry, duePublicationRetries, markPublicationRetryProcessing, markPublicationRetryFailed, removePublicationRetry } from "../src/published-pages.js";

function fakeD1() {
  const calls=[];
  return {
    calls,
    prepare(sql) {
      return {
        sql, values:[],
        bind(...values) { this.values=values; return this; },
        async run() { calls.push({kind:"run",sql:this.sql,values:this.values}); return {meta:{changes:1}}; },
        async all() { calls.push({kind:"all",sql:this.sql,values:this.values}); return {results:[]}; }
      };
    }
  };
}

test("publication retry queue creates durable D1 table and due-work index", async () => {
  const db=fakeD1();
  await ensurePublicationQueue(db);
  assert.match(db.calls[0].sql,/CREATE TABLE IF NOT EXISTS cms_publication_jobs/);
  assert.match(db.calls[1].sql,/ALTER TABLE cms_publication_jobs ADD COLUMN expected_updated_at/);
  assert.match(db.calls[2].sql,/idx_cms_publication_jobs_due/);
});

test("failed publication is upserted by entity identity for automatic retry", async () => {
  const db=fakeD1();
  await enqueuePublicationRetry(db,"collection",42,"gayatri-mantra",new Error("R2 unavailable"),"2026-12-11T09:00:00.000Z");
  const insert=db.calls.find(call=>call.sql.includes("INSERT INTO cms_publication_jobs"));
  assert.ok(insert);
  assert.deepEqual(insert.values.slice(0,4),["collection",42,"gayatri-mantra","2026-12-11T09:00:00.000Z"]);
  assert.match(insert.sql,/ON CONFLICT\(entity_type,entity_id\) DO UPDATE/);
  assert.match(insert.sql,/attempts=0/);
});

test("retry worker claims, backs off, and can clear a publication job", async () => {
  const db=fakeD1();
  const job={id:9,attempts:2,entity_type:"blog",entity_id:7,slug:"sample",expected_updated_at:"2026-12-11T09:00:00.000Z"};
  await markPublicationRetryProcessing(db,job);
  await markPublicationRetryFailed(db,job,new Error("Template unavailable"));
  await removePublicationRetry(db,"blog",7);
  const claim=db.calls.find(call=>call.sql.includes("SET status='processing'"));
  const failed=db.calls.find(call=>call.sql.includes("SET status=?,attempts=?"));
  const removed=db.calls.find(call=>call.sql.includes("DELETE FROM cms_publication_jobs"));
  assert.ok(claim);
  assert.equal(failed.values[0],"failed");
  assert.equal(failed.values[1],3);
  assert.match(failed.values[2],/^\d{4}-\d\d-/);
  assert.ok(removed);
});

test("due retry query recovers abandoned processing leases", async () => {
  const db=fakeD1();
  await duePublicationRetries(db,10);
  const query=db.calls.find(call=>call.kind==="all");
  assert.match(query.sql,/status IN \('pending','failed'\)/);
  assert.match(query.sql,/julianday\(updated_at\)<=julianday\('now','-15 minutes'\)/);
});

test("retry completion and failure are fenced to the claimed record version", async () => {
  const db=fakeD1();
  const job={id:11,attempts:1,expected_updated_at:"2026-12-11T09:00:00.000Z"};
  await markPublicationRetryFailed(db,job,new Error("stale worker"));
  const update=db.calls.find(call=>call.sql.includes("SET status=?,attempts=?"));
  assert.match(update.sql,/expected_updated_at=\?/);
  assert.match(update.sql,/status='processing'/);
  assert.equal(update.values.at(-1),job.expected_updated_at);
});

test("version-aware retry removal cannot delete a newer publication job", async () => {
  const db=fakeD1();
  await removePublicationRetry(db,"blog",7,"2026-12-11T09:00:00.000Z");
  const removal=db.calls.find(call=>call.sql.includes("DELETE FROM cms_publication_jobs"));
  assert.match(removal.sql,/expected_updated_at=\?/);
  assert.deepEqual(removal.values,["blog",7,"2026-12-11T09:00:00.000Z"]);
});
