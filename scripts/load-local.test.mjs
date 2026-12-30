import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { parseArgs, validateOrigin, percentile, runLoad } from './load-local.mjs';

test('refuse la production, les redirections implicites et les chemins arbitraires', () => {
  for (const origin of ['https://captivia.net','https://example.com','http://localhost:3000/private','http://u:p@localhost:3000','http://localhost:3000/?x=1']) {
    assert.throws(() => validateOrigin(origin), /serveur local/);
  }
  assert.equal(validateOrigin('http://127.0.0.1:3000/'), 'http://127.0.0.1:3000');
  assert.throws(() => parseArgs(['--requests','1001']));
  assert.throws(() => parseArgs(['--concurrency','21']));
  assert.throws(() => parseArgs(['--profile','unknown']));
  assert.throws(() => parseArgs(['--origin']));
});
test('percentiles déterministes', () => {
  assert.equal(percentile([20, 10, 30, 40], .5), 20);
  assert.equal(percentile([1, 2, 3, 4], .95), 4);
  assert.equal(percentile([], .95), null);
});
async function withServer(handler, fn) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await fn('http://127.0.0.1:' + server.address().port); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
for (const count of [100, 500, 1000]) test(count + ' requêtes GET sur un serveur fictif, sans authentification', async () => {
  let total=0;
  await withServer((req,res) => {
    assert.equal(req.method, 'GET'); assert.equal(req.headers.authorization, undefined);
    assert.ok(['/','/especes','/habitat','/jeu'].includes(req.url));
    total++; res.end('OK');
  }, async origin => {
    const result = await runLoad({ origin, profile:'frontend', requests:count, concurrency:5, timeoutMs:2000 });
    assert.equal(total,count); assert.equal(result.successful,count); assert.equal(result.failed,0);
    assert.equal(result.totalBytes,count*2); assert.equal(result.halted,false);
  });
});
test('s’arrête après un 429', async () => {
  await withServer((_req,res) => {res.writeHead(429);res.end('limité');}, async origin => {
    const result = await runLoad({ origin, profile:'api', requests:100, concurrency:1, timeoutMs:2000 });
    assert.equal(result.completed,1); assert.equal(result.halted,true); assert.equal(result.byStatus[429],1);
  });
});
test('ne suit aucune redirection, même vers un autre chemin local', async () => {
  let reached=0;
  await withServer((req,res) => {
    if(req.url === '/secret') reached++;
    res.writeHead(302,{Location:'/secret'});res.end();
  }, async origin => {
    const result=await runLoad({origin,profile:'api',requests:2,concurrency:1,timeoutMs:2000});
    assert.equal(reached,0); assert.equal(result.failed,2);
  });
});
test('arrête en cas de panne serveur', async () => {
  await withServer((_req,res) => {res.writeHead(503);res.end();}, async origin => {
    const result=await runLoad({origin,profile:'api',requests:100,concurrency:1,timeoutMs:2000});
    assert.equal(result.completed,1); assert.equal(result.halted,true);
  });
});
