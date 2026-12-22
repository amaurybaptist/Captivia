import { createRequire } from 'node:module';
const require = createRequire('/opt/node22/lib/node_modules/');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/tmp/claude-0/s/846822313995/scratchpad/wt/frontend/')('playwright')); }
const S='/tmp/claude-0/s/846822313995/scratchpad';
const jobs = process.argv.slice(2).map(a => a.split('|')); // name|path|WxH|full?|wait|dark
const b = await chromium.launch({ executablePath:'/opt/pw-browsers/chromium', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
for (const [name,path,size='1360x900',full='',wait='4000',scheme='light'] of jobs) {
  const [w,h]=size.split('x').map(Number);
  const p = await b.newPage({ viewport:{width:w,height:h}, colorScheme:scheme, reducedMotion: 'reduce' });
  const errs=[]; p.on('console',m=>{ if(['error','warning'].includes(m.type())) errs.push(m.type()+': '+m.text().slice(0,260)); }); p.on('pageerror',e=>errs.push('PAGE '+e.message.slice(0,300)));
  const t0=Date.now();
  await p.goto((process.env.BASE||'http://localhost:3300')+path,{waitUntil:'load',timeout:90000});
  await p.waitForTimeout(Number(wait));
  await p.screenshot({path:`${S}/shots2/${name}.png`, fullPage: full==='full'});
  console.log(name, Date.now()-t0,'ms', [...new Set(errs)].slice(0,6).join('\n   '));
  await p.close();
}
await b.close();
