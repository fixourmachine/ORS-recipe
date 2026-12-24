import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

let appInstance=0;

// Exercise app.js event handlers with a minimal DOM. Each boot gets its own page state.
async function bootApp(hash='',storage=new Map()){
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 class Element {
  constructor(){this.children=[];this.style={};this.hidden=false;this.disabled=false;this.text='';this.events={};this.attributes={};this.dataset={};const classes=new Set();this.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle(c,force=!classes.has(c)){if(force)classes.add(c);else classes.delete(c);return force;}};}
  set textContent(text){this.text=String(text);}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join(' ');}
  append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
  before(child){const parent=this.parentElement; if(parent){child.parentElement=parent;parent.children.splice(parent.children.indexOf(this),0,child);}}
  after(child){const parent=this.parentElement; if(parent){child.parentElement=parent;parent.children.splice(parent.children.indexOf(this)+1,0,child);}}
  contains(child){return child===this||this.children.some(e=>e.contains(child));}
  prepend(child){child.parentElement=this;this.children.unshift(child);}
  replaceChildren(){this.children=[];this.text='';}
  remove(){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);}
  setAttribute(key,value){this.attributes[key]=String(value);}
  getAttribute(key){return this.attributes[key]??null;}
  removeAttribute(key){delete this.attributes[key];}
  addEventListener(type,listener){this.events[type]=listener;}
  insert(){const child=new Element();this.append(child);return child;}
  createTHead(){return this.insert();}
  createTBody(){return this.insert();}
  insertRow(){return this.insert();}
  insertCell(){return this.insert();}
  findAll(pred){return this.children.flatMap(child=>[...(pred(child)?[child]:[]),...child.findAll(pred)]);}
  querySelectorAll(query){return this.findAll(child=>child.classList.contains(query.slice(1)));}
  closest(){return new Element();}
  focus(){}
  get options(){return this.children;}
 }
 const elements=new Map([...html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)].map(([tag,id])=>{
  const element=new Element();
  element.hidden=/\s+hidden(?=\s|>)/.test(tag);
  return [id,element];
 }));
 const root=new Element();root.append(...elements.values());
 const get=id=>elements.get(id)||root.findAll(el=>el.id===id)[0];
 const pack=readFileSync(new URL('../data/recipes-v3.json',import.meta.url),'utf8');
 const location=new URL(`https://example.invalid/ors/${hash}`);
 const shares=[],copies=[];
 const globals={document:{documentElement:new Element(),getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[],addEventListener(){}},
  window:{addEventListener(){}},matchMedia:()=>({matches:false,addEventListener(){}}),
  location,history:{replaceState(_state,_title,url){location.hash=url.hash;}},
  navigator:{onLine:true,userAgent:'Test',share:async values=>{shares.push(values);},clipboard:{writeText:async value=>{copies.push(value);}}},localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  fetch:async()=>new Response(pack,{headers:{'Content-Type':'application/json'}})};
 for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 function select(id,value){get(id).value=value;get(id).onchange();}
 function enterVolume(value){get('volume').value=value;get('volume').valueAsNumber=value===''?NaN:Number(value);get('volume').events.input();}
 await import(`../app.js?interface-test=${++appInstance}`);
 for(let i=0;i<20&&get('workspace').hidden;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(get('workspace').hidden,false);
 return {get,select,enterVolume,location,shares,copies,storage,root};
}

const stateFromHash=hash=>JSON.parse(Buffer.from(new URLSearchParams(hash.slice(1)).get('s'),'base64url'));

test('interface presents calculated substitutions and commercial sachets separately',async()=>{
 const {get,select,enterVolume,location}=await bootApp();
 select('recipe','who');
 assert.equal(get('prep-tools').hidden,false);
 enterVolume('500');
 get('prep-tubes').value='5';
 get('prep-tubes').events.change();
 let checks=get('prep-grid').findAll(e=>e.type==='checkbox');
 assert.equal(checks.length,25);
 checks[0].checked=true;
 checks[0].events.change();
 assert.equal(checks[0].checked,true);
 const oldWeight=get('prep-weight').textContent;
 select('base-choice','exact-bicarb');
 assert.notEqual(get('prep-weight').textContent,oldWeight);
 assert.match(get('prep-weight').textContent,/Total for 5 tubes/);
 checks=get('prep-grid').findAll(e=>e.type==='checkbox');
 assert.ok(checks.every(e=>!e.checked));

 assert.match(get('balance-delta').textContent,/Na, K, Cl and potential alkali unchanged.*Citrate.*Bicarbonate/i);
 assert.match(get('alkali-summary').textContent,/29.582 mEq\/L/);
 select('salt-choice','losalt');
 assert.match(get('ingredients').textContent,/LoSalt Original/);
 assert.ok(location.hash.startsWith('#s='));
 enterVolume('1000');
 for(const [id,count,na,k] of [['dioralyte',5,60,20],['dioralyte-8',8,96,32],['dioralyte-double',10,120,40]]){
  select('recipe',id);
  assert.equal(get('salt-option').hidden,true);
  assert.equal(get('prep-tools').hidden,true);
  assert.equal(get('start-editor').hidden,true);
  assert.match(get('ingredients').textContent,new RegExp(count+' whole sachets'));
  assert.equal(get('print-ingredients').textContent,'');
  assert.match(get('print-method').textContent,new RegExp(count+' whole sachets'));
  const displayed=get('concentrations').children.slice(0,2).map(row=>Number(row.children[1].textContent));
  assert.deepEqual(displayed,[na,k]);
  assert.match(get('composition-kind').textContent,/Commercial product reference/);
 }
 for(const id of ['dioralyte-8','dioralyte-double']){
  select('recipe',id);
  assert.equal(get('recipe-view').hidden,false);
  assert.equal(get('recipe-view').textContent,'Model from raw powders');
  get('recipe-view').onclick();
  assert.equal(get('recipe').value,id+'-raw');
  assert.equal(get('glucose-choice').value,'glucose1');
  assert.match(get('ingredients').textContent,/Glucose · monohydrate/);
  assert.match(get('ingredients').textContent,/Trisodium citrate dihydrate/);
  assert.match(get('balance-delta').textContent,/nominal product targets.*glucose and potential alkali match.*Citrate −|nominal product targets.*glucose and potential alkali match.*Citrate -/);
  select('salt-choice','losalt');
  assert.match(get('ingredients').textContent,/LoSalt Original/);
  assert.doesNotMatch(get('ingredients').textContent,/Potassium chloride/);
  assert.match(get('print-warning').textContent,/not a validated or clinically equivalent copy/i);
  enterVolume('500');
  assert.equal(get('prep-tools').hidden,false);
  assert.equal(get('prep-grid').findAll(e=>e.type==='checkbox').length,25);
  assert.match(get('prep-weight').textContent,/Total for 5 tubes/);
  const state=location.hash;
  assert.ok(state.startsWith('#s='));
  get('recipe-view').onclick();
  assert.equal(get('recipe').value,id);
  assert.equal(get('prep-tools').hidden,true);
  assert.equal(get('salt-option').hidden,true);
 }
 select('recipe','dioralyte-relief');
 assert.equal(get('recipe-view').hidden,true);

});

test('the household fallback opens at one litre with spoon measurements',async()=>{
 const {get,select,enterVolume,location}=await bootApp();
 const state=stateFromHash(location.hash);
 assert.equal(state.r,'household-sugar-salt');
 assert.equal(state.v,1000);
 assert.equal(state.m,'spoons');
 assert.equal(get('fixed-volume').hidden,false);
 assert.equal(get('variable-volume').hidden,true);
 assert.equal(get('spoons').getAttribute('aria-pressed'),'true');
 assert.match(get('ingredients').textContent,/sugar/i);
 assert.match(get('ingredients').textContent,/salt/i);
 select('recipe','who');
 enterVolume('500');
 select('recipe','household-sugar-salt');
 assert.equal(stateFromHash(location.hash).v,1000);
});

test('invalid or incompatible volumes cannot be shared, printed or exported',async()=>{
 const {get,select,enterVolume}=await bootApp();
 const actions=['share','print','export'];
 const disabled=()=>actions.map(id=>get(id).disabled);

 select('recipe','who');
 enterVolume('');
 assert.equal(get('volume').getAttribute('aria-invalid'),'true');
 assert.equal(get('volume-error').hidden,false);
 assert.deepEqual(disabled(),[true,true,true]);
 assert.equal(get('mix-content').hidden,true);
 assert.equal(get('print-recipe').hidden,true);
 enterVolume('500');
 assert.equal(get('volume-error').hidden,true);
 assert.deepEqual(disabled(),[false,false,false]);
 assert.equal(get('mix-content').hidden,false);

 select('recipe','clinova-16');
 enterVolume('100');
 assert.deepEqual(disabled(),[true,true,true]);
 assert.equal(get('mix-content').hidden,true);
 assert.equal(get('prep-tools').hidden,true);
 assert.equal(get('print-recipe').hidden,true);
 assert.doesNotMatch(get('ingredients').textContent,/1\.6 tablets/i);
 enterVolume('500');
 assert.deepEqual(disabled(),[false,false,false]);
 assert.equal(get('mix-content').hidden,false);
 assert.match(get('ingredients').textContent,/8 tablets/i);
});

test('scaled batches withhold spoon quantities on screen and in print',async()=>{
 const {get,select,enterVolume}=await bootApp();
 select('recipe','st-marks');
 get('spoons').onclick();
 assert.match(get('ingredients').textContent,/level teaspoon/i);
 enterVolume('500');
 assert.equal(get('spoon-note').hidden,false);
 assert.match(get('ingredients').textContent,/use scales/i);
 assert.doesNotMatch(get('ingredients').textContent,/teaspoons?/i);
 assert.doesNotMatch(get('print-ingredients').textContent,/teaspoons?/i);
});

test('the household discard time stays on the device and can be undone',async()=>{
 const {get,location,storage}=await bootApp();
 const recipeLink=location.hash;
 assert.equal(get('mark-mixed').hidden,false);
 get('mark-mixed').onclick();
 const discardTime=get('use-by').textContent;
 assert.match(discardTime,/^Discard by /);
 assert.equal(location.hash,recipeLink);

 const reopened=await bootApp('',storage);
 assert.equal(reopened.get('use-by').textContent,discardTime);
 reopened.select('recipe','dioralyte');
 assert.equal(reopened.get('mark-mixed').hidden,true);
 assert.equal(reopened.get('mixed-record').hidden,true);
 reopened.select('recipe','household-sugar-salt');
 assert.equal(reopened.get('use-by').textContent,discardTime);
 reopened.get('undo-mixed').onclick();
 assert.equal(reopened.get('mixed-record').hidden,true);
 assert.equal(reopened.get('use-by').textContent,'');
});

test('legacy recipe links restore measurement and ingredient choices',async()=>{
 const legacy='#s=eyJyIjoid2hvIiwidiI6NTAwLCJtIjoid2VpZ2h0IiwiYiI6ImV4YWN0LWJpY2FyYiIsImciOiJnbHVjb3NlMSIsInMiOiJsb3NhbHQiLCJwdiI6IjEuMy4wIn0';
 const {get,location}=await bootApp(legacy);
 assert.equal(get('recipe').value,'who');
 assert.equal(Number(get('volume').value),500);
 assert.equal(get('base-choice').value,'exact-bicarb');
 assert.equal(get('glucose-choice').value,'glucose1');
 assert.equal(get('salt-choice').value,'losalt');
 assert.match(get('ingredients').textContent,/LoSalt Original/);
 const updated=stateFromHash(location.hash);
 const original=stateFromHash(legacy);
 assert.match(updated.pv,/^\d+\.\d+\.\d+$/);
 assert.deepEqual({...updated,pv:original.pv},original);
});

test('sharing an opened custom link repeatedly preserves the recipe and leaves it unsaved',async()=>{
 const custom={id:'shared-recipe',name:'Kitchen mixture · shared',version:'2',sources:[],ingredients:[{id:'nacl',amount:3}]};
 const legacy={custom,v:500,m:'weight',b:null,g:null,s:'kcl',pv:'1.3.0'};
 const url=`#s=${Buffer.from(JSON.stringify(legacy)).toString('base64url')}`;
 const {get,location,shares,copies,storage}=await bootApp(url);
 await get('share').onclick();
 await get('share').onclick();
 assert.deepEqual(copies.map(value=>new URL(value).hash),[location.hash,location.hash]);
 assert.equal(get('share-link-field').value,location.href);
 await get('send-link').onclick();
 assert.equal(shares[0].url,location.href);
 assert.deepEqual(stateFromHash(location.hash).custom,custom);
 assert.equal(storage.has('ors-local-v1'),false);
});

test('custom recipes keep their revision history when reopened on the same device',async()=>{
 const {get,select,location,storage}=await bootApp();
 select('recipe','who');
 get('start-editor').onclick();
 get('custom-name').value='Caregiver recipe';
 const submit=()=>get('editor').onsubmit({preventDefault(){}});
 submit();
 assert.equal(get('editor-error').hidden,true);
 const [first]=JSON.parse(storage.get('ors-local-v1'));
 assert.equal(first.version,'1');

 get('start-editor').onclick();
 const amount=get('editor-rows').findAll(element=>element.id==='amount-0')[0];
 amount.valueAsNumber=4;
 amount.oninput();
 submit();
 const [edited]=JSON.parse(storage.get('ors-local-v1'));
 assert.equal(edited.id,first.id);
 assert.equal(edited.version,'2');
 assert.equal(edited.ingredients[0].amount,4);
 assert.deepEqual(edited.history[0].ingredients,first.ingredients);

 const reopened=await bootApp(location.hash,storage);
 assert.equal(reopened.get('recipe').value,edited.id);
 assert.match(reopened.get('local-history').textContent,/revision 2/i);
 assert.match(reopened.get('local-history').textContent,/1 previous revision/i);
});

test('appearance and install dismissal persist on this device',async()=>{
 const {get,storage,location}=await bootApp();
 const recipeHash=location.hash;
 assert.equal(get('install-bar').hidden,false);
 get('dismiss-install').onclick();
 assert.equal(get('install-bar').hidden,true);
 get('appearance').value='dark';
 get('appearance').events.change();
 assert.equal(document.documentElement.getAttribute('data-scheme'),'dark');
 assert.equal(location.hash,recipeHash);
 const reopened=await bootApp(recipeHash,storage);
 assert.equal(reopened.get('install-bar').hidden,true);
 assert.equal(reopened.get('appearance').value,'dark');
 assert.equal(document.documentElement.getAttribute('data-scheme'),'dark');
 reopened.get('appearance').value='light';
 reopened.get('appearance').events.change();
 assert.equal(document.documentElement.getAttribute('data-scheme'),'light');
});

test('a matched base shows the sodium split and a fixed published variant shows its total',async()=>{
 const {get,select}=await bootApp();
 select('recipe','dioralyte-8-raw');
 select('base-choice','exact-disodium15');
 assert.equal(get('base-impact').hidden,false);
 assert.match(get('base-impact').textContent,/base adds 32 mmol\/L.*Table salt adds 64 mmol\/L.*Total sodium is 96 mmol\/L.*preserves/i);
 select('recipe','st-marks');
 assert.equal(get('base-impact').hidden,true);
 select('base-choice','citrate-sps');
 assert.match(get('base-impact').textContent,/Total sodium is 85.39 mmol\/L.*published amount/i);
});

test('ingredient and tube checks survive reload only for the same batch',async()=>{
 const first=await bootApp();
 first.select('recipe','who');
 first.enterVolume('500');
 first.select('salt-choice','losalt');
 first.get('water-check').checked=true;
 first.get('water-check').events.change();
 first.get('prep-tubes').value='2';
 first.get('prep-tubes').events.change();
 const find=(app,name)=>app.get('prep-grid').findAll(element=>element.getAttribute('aria-label')===name)[0];
 const mark=input=>{input.checked=true;input.events.change();};
 mark(find(first,'Added LoSalt Original · supplied UK label to tube 1'));
 mark(find(first,'Verify total dry weight for tube 2'));
 const savedHash=first.location.hash;
 const restored=await bootApp(savedHash,first.storage);
 assert.equal(restored.get('water-check').checked,true);
 assert.equal(restored.get('prep-tubes').value,'2');
 assert.equal(restored.get('tube-options').open,true);
 assert.equal(find(restored,'Added LoSalt Original · supplied UK label to tube 1').checked,true);
 assert.equal(find(restored,'Added LoSalt Original · supplied UK label to tube 2').checked,false);
 assert.equal(find(restored,'Verify total dry weight for tube 2').checked,true);
 assert.equal(find(restored,'Verify total dry weight for tube 1').checked,false);
 assert.equal(stateFromHash(savedHash).prep,undefined);
 restored.enterVolume('1000');
 assert.equal(restored.get('water-check').checked,false);
 assert.ok(restored.get('prep-grid').findAll(element=>element.type==='checkbox').every(input=>!input.checked));
 const again=await bootApp(restored.location.hash,restored.storage);
 assert.ok(again.get('prep-grid').findAll(element=>element.type==='checkbox').every(input=>!input.checked));
});

test('single recipe checks and product checks survive reload',async()=>{
 const first=await bootApp();
 const ingredient=first.get('ingredients').querySelectorAll('.prep-inline')[0];
 ingredient.checked=true;
 ingredient.events.change();
 const dry=first.get('dry-check').children[0].children[0];
 dry.checked=true;
 dry.events.change();
 const reopened=await bootApp(first.location.hash,first.storage);
 assert.equal(reopened.get('ingredients').querySelectorAll('.prep-inline')[0].checked,true);
 assert.equal(reopened.get('dry-check').children[0].children[0].checked,true);
 reopened.select('recipe','dioralyte');
 const product=reopened.get('ingredients').children[0].children[0];
 product.checked=true;
 product.onchange();
 const again=await bootApp(reopened.location.hash,reopened.storage);
 assert.equal(again.get('ingredients').children[0].children[0].checked,true);
});

test('offline shell precaches current assets and keeps the household recipe out of the legacy pack',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const html=read('index.html'),app=read('app.js'),style=read('style.css'),sw=read('sw.js');
 const shellUrls=[
  html.match(/href="(\.\/style\.css[^"]+)"/)?.[1],
  ...[...html.matchAll(/<script type="module" src="(\.\/[^"]+)"/g)].map(match=>match[1]),
  ...[...app.matchAll(/from '(\.\/[^']+)'/g)].map(match=>match[1]),
  style.match(/@import url\('(\.\/tokens\.css[^']+)'\)/)?.[1]
 ];
 assert.ok(shellUrls.some(url=>url?.includes('interpolation.js')));
 assert.ok(shellUrls.some(url=>url?.includes('recipe-source.mjs')));
 assert.ok(!shellUrls.some(url=>url?.includes('protein-research.mjs')));
 assert.doesNotMatch(sw,/protein-research/);
 assert.doesNotMatch(html,/id="protein-research"/);
 const packUrl=app.match(/['"](\.\/data\/recipes-v3\.json)['"]/)?.[1];
 for(const url of [...shellUrls,packUrl]) assert.ok(url&&sw.includes("'"+url+"'"), 'Missing offline entry: '+url);
 const legacyPack=JSON.parse(read('data/recipes-v2.json'));
 assert.equal(legacyPack.recipes.some(recipe=>recipe.id==='household-sugar-salt'),false);
});

test('interpolation integrates with current recipe selection and retains experimental provenance on save and reload',async()=>{
 const app=await bootApp();
 app.select('recipe','st-marks');
 const panel=app.get('interpolation-panel');
 panel.open=true;panel.events.toggle();
 const a=app.get('interp-a'),b=app.get('interp-b'),range=app.get('interp-fraction');
 assert.ok(a.children.some(o=>o.value==='st-marks'));
 assert.ok(b.children.some(o=>o.value==='dioralyte-8'));
 a.value='st-marks';b.value='dioralyte-8';range.value='50';range.events.input();
 const form=panel.children[1];
 assert.match(form.textContent,/16.0 mmol\/L/);
 const name=app.get('interp-name');name.value='Experimental midpoint';name.events.input();
 form.events.submit({preventDefault(){}});
 assert.match(app.get('current-name').textContent,/Experimental midpoint/);
 assert.match(app.get('recipe-warning').textContent,/not a validated ORS/);
 assert.match(app.get('print-warning').textContent,/not a validated ORS/);
 const saved=JSON.parse(app.storage.get('ors-local-v1'))[0];
 assert.equal(saved.interpolation.fraction,.5);
 assert.equal(saved.interpolation.parentA.id,'st-marks');
 assert.equal(saved.interpolation.parentB.id,'dioralyte-8');
 const next=await bootApp('',app.storage);
 next.select('recipe',saved.id);
 assert.match(next.get('recipe-warning').textContent,/not a validated ORS/);
 assert.equal(stateFromHash(next.location.hash).custom.interpolation.fraction,.5);
});

test('source disclosure switches from manufacturer to dilution guidance and raw-model caution',async()=>{
 const app=await bootApp();
 const panel=app.get('recipe-source-panel');
 const trigger=app.root.findAll(el=>el.getAttribute('aria-label')==='Formulation reference')[0];
 app.select('recipe','dioralyte');trigger.events.click();
 assert.equal(panel.hidden,false);
 assert.ok(panel.findAll(el=>el.href).some(el=>el.href.includes('/product/2770/')));
 app.select('recipe','dioralyte-8');trigger.events.click();
 assert.equal(panel.hidden,false);
 assert.match(panel.textContent,/Specialist dilution guidance/);
 app.get('recipe-view').onclick();trigger.events.click();
 assert.match(panel.textContent,/not directly validated/);
});

test('whey calculator saves a regular local custom recipe and restores it',async()=>{
 const {get,storage,location}=await bootApp();
 assert.match(get('whey-preview').textContent,/12.5 g/);
 get('whey-form').onsubmit({preventDefault(){}});
 const saved=JSON.parse(storage.get('ors-local-v1'))[0];
 assert.equal(saved.ingredients[0].id,'wheyIsolate');
 assert.equal(saved.ingredients[0].wpi.proteinPercent,90);
 assert.match(get('profile').textContent,/Potassium not established/);
 assert.equal(stateFromHash(location.hash).v,250);
 const reopened=await bootApp('',storage);reopened.select('recipe',saved.id);
 assert.match(reopened.get('profile').textContent,/45 g\/L protein/);
});
