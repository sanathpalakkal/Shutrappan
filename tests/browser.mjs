const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import {createAnniversaryServer} from '../server/app.ts';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
// All screenshots and simulated progress live in a new private directory.
mkdirSync('.data',{recursive:true});
const dataDir=mkdtempSync(resolve('.data/qa23-'));
mkdirSync(dataDir+'/photos');
console.log('Private QA output:',dataDir);
const server=await createAnniversaryServer({port:0,host:'127.0.0.1',secureCookies:false,sessionSecret:randomBytes(32).toString('hex'),dataDir,dev:!process.argv.includes('--built')});
const url='http://127.0.0.1:'+await server.listen();
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
const error=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const snap=async(p,n)=>{await p.screenshot({path:dataDir+'/'+n+'.png',timeout:15000})};
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
const press=async(p,n)=>btn(p,n).click({timeout:15000});
const exit=async p=>press(p,'Close');
const start=async(mobile)=>{
  const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1000,height:640},isMobile:mobile,hasTouch:mobile});
  p.on('request',req=>{if(/chapter23-faces|chapter-23\.webp/.test(req.url()))error.push('Unexpected old artwork request')});
  p.on('pageerror',e=>{console.error(e.message);error.push(e.message)});
  p.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,160))});
  p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())});
  p.setDefaultTimeout(20000);
  await p.addInitScript(()=>localStorage.setItem('anniversary.quality','low'));
  await p.goto(url+'/');
  await p.locator('.wish-art img').evaluate(img=>img.decode());
  assert(!/Sanath/.test(await p.locator('body').innerText()));
  await press(p,'Enter Your Little World');
  const choices = p.locator('.role-option');
  assert.deepEqual(await choices.locator('strong').allTextContents(), ['Shutrappan', 'Sanath']);
  await choices.filter({ hasText: mobile ? 'Shutrappan' : 'Sanath' }).click();
  await p.locator('.birthday-actions').waitFor();
  await wait(1700);
  console.log('entered',mobile);
  return p;
};
const {birthdayWorld:w}=server;
// Exercise keyboard and joystick first, then stage known starting positions
// for deterministic proximity actions on fast and slow renderers.
const scene=async(p,x,z)=>{
 const a=w.state.players[p];a.position=[x,0,z];a.animation='idle';
}
let a,d;
try{
 [a,d]=await Promise.all([start(false),start(true)]);
 await Promise.all([snap(a,'view'),snap(d,'viewMobile')]);
 await press(a,'Take a virtual photo');
 await Promise.all([a,d].map(async(p,i)=>{
  const src=await p.locator('.photo-mini img').getAttribute('src');
  writeFileSync(dataDir+'/both'+i+'.png',Buffer.from(src.split(',')[1],'base64'));
 }));
 assert.deepEqual(error,[]);console.log('photo');
 if(process.argv.includes('--cake')){
  await scene('Sanath',-.8,2.4);await scene('Shutrappan',.8,2.4);
  await a.locator('.birthday-actions button.primary').filter({hasText:'Light'}).click();
  await wait(2200);
  await snap(d,'candlesMobile');
  await d.locator('.birthday-actions button.primary').filter({hasText:'Blow'}).click();
  await Promise.all([a,d].map(p=>p.locator('.birthday-actions button.primary').filter({hasText:'Cut'}).click()));
  await Promise.all([a,d].map(p=>p.locator('.cake-count').waitFor()));
  const at=async ms=>wait(Math.max(0,w.state.ceremony.startAt+ms-Date.now()));
  await at(3800);await snap(a,'firstStroke');
  await at(8050);await snap(d,'sliceMobile');
  await Promise.all([a,d].map(p=>p.locator('.birthday-actions button').filter({hasText:'Give cake'}).waitFor()));
  assert.equal(w.state.ceremony.phase,'complete');
  await press(d,'Give cake to Sanath');
  await press(a,'Give cake to Shutrappan');
  await wait(1880);await snap(a,'share');
  assert.deepEqual(w.state.fed,['Shutrappan','Sanath']);
  assert.deepEqual(error,[]);
  console.log('Both players lit, blew out and cut the cake together, then shared cake in each direction.');
 }
 else if(process.argv.includes('--quick')){
  const initial=w.state.createdAt;
  w.state.players.Sanath.memories=[1,2];
  await scene('Sanath',-6,1);
  await scene('Shutrappan',3,1);
  await Promise.all([a,d].map(p=>p.evaluate(()=>{
    localStorage.setItem('chapter23.gifts.Shutrappan','[1]');
    localStorage.setItem('chapter23.reasons.Sanath','[2]');
  })));
  await press(a,'Settings');await wait(450);await snap(a,'settings');
  await press(a,'Reset birthday');await press(a,'Cancel');
  await btn(a,'Reset birthday').waitFor();
  assert.equal(w.state.createdAt,initial);
  assert.deepEqual(w.state.players.Sanath.memories,[1,2]);
  await press(d,'Settings');await wait(450);await snap(d,'settingsMobile');
  await press(d,'Reset birthday');await wait(450);await snap(d,'confirmMobile');
  await press(d,'Reset for both');
  await Promise.all([a,d].map(async p=>{
    await p.getByText(/Birthday reset\./).waitFor();
    await p.locator('dialog').waitFor({state:'detached'});
    assert.deepEqual(await p.evaluate(()=>['chapter23.gifts.Shutrappan','chapter23.reasons.Sanath','anniversary.quality'].map(k=>localStorage.getItem(k))),[null,null,'low']);
    await btn(p,'View latest photo').waitFor();
  }));
  assert(w.state.createdAt>initial);
  assert.deepEqual(w.state.players.Sanath.memories,[]);
  assert.deepEqual(w.state.players.Shutrappan.position,[1.6,0,7]);
  assert.deepEqual(w.state.players.Sanath.position,[-1.6,0,7]);
  assert.deepEqual(error,[]);console.log('reset cancelled, then confirmed on mobile for both players');
 }
 else{
 await press(a,'View latest photo'); await exit(a);
 await press(a,'Music controls');await press(a,'Mute');await press(a,'Unmute');await press(a,'Pause music');await press(a,'Play music');await exit(a);
 await press(a,'Settings');await press(a,'Enter fullscreen');await press(a,'Exit fullscreen');await exit(a);
 await Promise.all([a,d].map(p=>press(p,'Enable voice chat')));
 await Promise.all([a,d].map(p=>p.locator('.communication .active').waitFor()));
 await press(a,'Turn off microphone');
 console.log('voice, music, fullscreen');
 const touch=await d.context().newCDPSession(d);
 const {x,y,width,height}=await d.locator('.joystick').boundingBox();
 const thumb=(type,dy=0)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+width/2,y:y+height/2+dy}]});
 await a.keyboard.down('w');await thumb('touchStart');await thumb('touchMove',-44);
 await wait(750);
 await a.keyboard.up('w');await thumb('touchEnd');await wait(600);
 console.log('keyboard + touch Z',w.state.players.Sanath.position[2],w.state.players.Shutrappan.position[2]);
 assert(w.state.players.Sanath.position[2]<7 && w.state.players.Shutrappan.position[2]<7);
 await a.mouse.move(550,280);await a.mouse.down();await a.mouse.move(585,300);await a.mouse.up();await a.mouse.wheel(0,-50);
 
 await press(a,'Open our conversation'); await a.locator('.chat-compose input').fill('Hello Shutrappan');await press(a,'Send message');await exit(a);
 await press(d,'Open our conversation');await d.getByText('Hello Shutrappan',{exact:true}).waitFor();await exit(d);
 console.log('chat');
 const collections=async(p,i)=>{
  const go=async k=>{await press(p,'Explore');await p.locator('.destinations>button').nth(k).click()};
  await go(0);assert.equal(await p.locator('.ks-notes button').count()||await p.locator('.ks-notes button').first().waitFor().then(()=>p.locator('.ks-notes button').count()),23);
  await snap(p,'notes'+i);await press(p,'Reason 1');await press(p,'Next reason');await press(p,'Previous reason');await exit(p);
  await go(1);await press(p,'Next photo');await p.getByText('Little Miss Trouble').waitFor();await wait(800);await snap(p,'album'+i);await exit(p);
  await go(2);await p.locator('.ks-gifts button').first().waitFor();
  assert(await p.locator('.ks-gifts button').last().isDisabled());
  await snap(p,'gifts'+i);
  for(let j=0;j<4;j++){
    await p.locator('.ks-gifts button').nth(j).click();
    if(j===3)await p.locator('.ks-ticket').waitFor();
    await p.locator('.ks-back').click();
  }
  await exit(p);
  if(i){await press(p,'Explore');await p.locator('.destinations>button').filter({hasText:/letter/i}).first().click();await p.locator('.ks-envelope').click();await p.locator('.ks-signature').waitFor();await wait(1100);await snap(p,'letter');await exit(p)}
  console.log('collections',i)
 };
 await Promise.all([collections(a,0),collections(d,1)]);
 await scene('Sanath',-.6,2);await scene('Shutrappan',.6,2);await wait(700);await press(a,'Together');await press(a,'Wave hello');await press(a,'Together');await press(a,'Dance together');await press(d,'Dance together');await btn(a,'End dance').waitFor();await press(a,'End dance');
 console.log('dance');
 await press(a,'Together');await press(a,'Hold hands');await press(d,'Take my hand');await press(a,'Let go gently');
 await press(d,'Together');await press(d,'Hug');await press(a,'Hug her');await wait(7700);console.log('hug/hold');
 await scene('Sanath',-3.3,6.6); await scene('Shutrappan',3.3,6.6);
 await Promise.all([a,d].map(p=>p.locator('.birthday-actions button').filter({hasText:'Cut the ribbon'}).click()));
 await Promise.all([a,d].map(p=>p.locator('.treat-card').waitFor()));assert.equal(w.state.unwrapped.length,2);
 await a.locator('.birthday-actions button').filter({hasText:'Pop a balloon'}).click();await wait(500);assert.equal(w.state.popped.length,1);
 console.log('balloons and little gifts');
 await scene('Sanath',-.8,2.4);await scene('Shutrappan',.8,2.4);
 await a.locator('.birthday-actions button.primary').click();
 await wait(2900);await snap(d,'lit');await d.locator('.birthday-actions button.primary').filter({hasText:'Blow'}).click();
 await Promise.all([a,d].map(async p=>p.locator('.birthday-actions button.primary').filter({hasText:'Cut'}).click()));
 await a.locator('.celebration').waitFor();await wait(1250);await snap(a,'cake');await press(d,'Give cake to Sanath');await press(a,'Give cake to Shutrappan');
 console.log('shared cake');await wait(5500);
 await scene('Sanath',-.5,-11);await scene('Shutrappan',.5,-11);
 await Promise.all([a,d].map(p=>press(p,'Sit by the lake')));
 await press(a,'Watch fireworks together');await d.locator('.birthday-finale').waitFor();
 await wait(4600);await Promise.all([snap(a,'sky'),snap(d,'skyMobile')]);
 await d.getByText('Chapter 23: Let the beautiful story continue.').waitFor({timeout:46000});await press(a,'Stand up');await press(a,'Settings');await press(a,'Leave the garden');await a.goto(url+'/anniversary'); await a.locator('.welcome-screen.ready').waitFor(); await press(a,'Enter our world');await a.locator('.role-option').first().click(); await a.locator('.chapter-label').waitFor();console.log('anniversary available');
 console.log('finale',error);assert.equal(error.length,0);
 }
} catch(e){console.error(e);if(a&&d){console.log(await a.locator('body').innerText(),await d.locator('body').innerText());await Promise.all([snap(a,'failA'),snap(d,'failD')])}process.exitCode=1}
finally{await b.close();await server.close()}



