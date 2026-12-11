import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('interface presents calculated substitutions and commercial sachets separately',async()=>{
 // Exercise app.js event handlers with a minimal DOM; this is not a browser/offline test.
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 class Element {
  constructor(){this.children=[];this.hidden=true;this.text='';this.events={};this.attributes={};const classes=new Set();this.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)};}
  set textContent(text){this.text=String(text);}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join(' ');}
  append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
  prepend(child){child.parentElement=this;this.children.unshift(child);}
  replaceChildren(){this.children=[];this.text='';}
  remove(){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);}
  setAttribute(key,value){this.attributes[key]=value;}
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
  get options(){return this.children;}
 }
 const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,new Element()]));
 const get=id=>elements.get(id);
 const pack=readFileSync(new URL('../data/recipes-v2.json',import.meta.url),'utf8');
 const storage=new Map();
 const location=new URL('https://example.invalid/ors/');
 const globals={document:{getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[]},
  window:{addEventListener(){}},matchMedia:()=>({matches:false,addEventListener(){}}),
  location,history:{replaceState(_state,_title,url){location.hash=url.hash;}},
  navigator:{onLine:true,userAgent:'Test'},localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  fetch:async()=>new Response(pack,{headers:{'Content-Type':'application/json'}})};
 for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 function select(id,value){get(id).value=value;get(id).onchange();}
 await import('../app.js');
 for(let i=0;i<20&&get('workspace').hidden;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(get('workspace').hidden,false);
 select('recipe','who');
 assert.equal(get('prep-tools').hidden,false);
 get('volume').valueAsNumber=500;
 get('volume').events.input();
 get('prep-tubes').value='5';
 get('prep-tubes').events.change();
 let checks=get('prep-grid').findAll(e=>e.type==='checkbox');
 assert.equal(checks.length,20);
 checks[0].checked=true;
 checks[0].events.change();
 assert.match(get('prep-progress').textContent,/^1 of 20/);
 const oldWeight=get('prep-weight').textContent;
 select('base-choice','exact-bicarb');
 assert.notEqual(get('prep-weight').textContent,oldWeight);
 assert.match(get('prep-weight').textContent,/per tube.*across 5 tubes/);
 checks=get('prep-grid').findAll(e=>e.type==='checkbox');
 assert.ok(checks.every(e=>!e.checked));

 assert.match(get('balance-delta').textContent,/Na, K, Cl and potential alkali unchanged.*Citrate.*Bicarbonate/i);
 assert.match(get('alkali-summary').textContent,/29.582 mEq\/L/);
 select('salt-choice','losalt');
 assert.match(get('ingredients').textContent,/LoSalt Original/);
 assert.ok(location.hash.startsWith('#s='));
 get('volume').valueAsNumber=1000;
 get('volume').events.input();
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
  assert.match(get('print-method').textContent,/not a validated or clinically equivalent copy/);
  get('volume').valueAsNumber=500;get('volume').events.input();
  assert.equal(get('prep-tools').hidden,false);
  assert.equal(get('prep-grid').findAll(e=>e.type==='checkbox').length,20);
  assert.match(get('prep-weight').textContent,/across 5 tubes/);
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

test('offline shell lists the exact versioned app, prep, model and style URLs',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const html=read('index.html'),app=read('app.js'),style=read('style.css'),sw=read('sw.js');
 const urls=[
  html.match(/href="(\.\/style\.css[^"]+)"/)?.[1],
  html.match(/src="(\.\/app\.js[^"]+)"/)?.[1],
  ...[...app.matchAll(/from '(\.\/[^']+)'/g)].map(match=>match[1]),
  style.match(/@import url\('(\.\/tokens\.css[^']+)'\)/)?.[1]
 ];
 assert.equal(urls.length,5);
 for(const url of urls) assert.ok(url&&sw.includes("'"+url+"'"), 'Missing offline entry: '+url);
});
