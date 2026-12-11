import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrepView} from '../prep.js';
import {INGREDIENTS, format, scaleRows} from '../model.js';

// Minimal DOM fixture for testing the actual prep view's render and event handlers.
class Element {
  constructor(tag,text){this.tagName=tag;this.textContent=text;this.children=[];this.attrs={};this.events={};const classes=new Set();this.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)};}
  append(...children){for(const c of children){c.parentElement=this;this.children.push(c);}}
  prepend(c){c.parentElement=this;this.children.unshift(c);}
  replaceChildren(...children){this.children=[];this.append(...children);}
  remove(){this.parentElement.children=this.parentElement.children.filter(c=>c!==this);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.events[k]=v;}
  insert(tag){const el=new Element(tag);this.append(el);return el;}
  createTHead(){return this.insert('thead');}
  createTBody(){return this.insert('tbody');}
  insertRow(){return this.insert('tr');}
  insertCell(){return this.insert('td');}
  findAll(p){return this.children.flatMap(c=>[...(p(c)?[c]:[]),...c.findAll(p)]);}
  querySelectorAll(q){return this.findAll(c=>c.classList.contains(q.slice(1)));}
}
const ids=['ingredients','prep-tubes','prep-grid','prep-progress','prep-reset','prep-grid-wrap','prep-volume','prep-weight','prep-weight-note','prep-tools','dry-check'];
test('1, 2 and 5 tube controls show independent checks and the correct totals',()=>{
  const els=Object.fromEntries(ids.map(id=>[id,new Element('div')]));
  const get=id=>els[id];
  const prep=createPrepView({get,node:(t,s)=>new Element(t,s),definitions:INGREDIENTS,format});
  const recipe={id:'st-marks',version:'1',ingredients:[{id:'glucose0',amount:20},{id:'bicarb',amount:2.5},{id:'nacl',amount:3.5}]};
  const render=(r,v)=>{
    get('ingredients').replaceChildren(...r.ingredients.map(()=>new Element('div')));
    prep.render(r,scaleRows(r,v),v);
  };
  const named=name=>get('prep-grid').findAll(c=>c.attrs['aria-label']===name)[0];
  const changeCount=n=>{const select=get('prep-tubes');select.value=String(n);select.events.change();};
  const mark=input=>{assert.equal(input.disabled,false);input.checked=true;input.events.change();};
  render(recipe,500);
  const single=get('ingredients').querySelectorAll('.prep-inline');
  assert.equal(single.length,3);
  assert.equal(get('dry-check').children[0].children[2].textContent,'13 g');
  assert.equal(get('dry-check').children[0].children[0].attrs['aria-label'],'Verify total dry weight');
  mark(get('dry-check').children[0].children[0]);
  mark(single[2]);
  assert.equal(get('dry-check').children[0].children[0].checked,false);
  mark(get('dry-check').children[0].children[0]);
  changeCount(2);
  assert.equal(named('Verify total dry weight for tube 1').checked,true);
  assert.equal(named('Verify total dry weight for tube 2').checked,false);
  assert.equal(named(`Added ${INGREDIENTS.nacl.name} to tube 1`).checked,true);
  assert.equal(named(`Added ${INGREDIENTS.nacl.name} to tube 2`).checked,false);
  mark(named(`Added ${INGREDIENTS.nacl.name} to tube 2`));
  changeCount(5);
  assert.equal(get('prep-grid').findAll(c=>c.type==='checkbox').length,20);
  assert.equal(named(`Added ${INGREDIENTS.nacl.name} to tube 5`).checked,false);
  assert.equal(get('prep-weight').textContent,'Total for 5 tubes: 65 g.');
  prep.setInvalid(true);
  assert.equal(named(`Added ${INGREDIENTS.nacl.name} to tube 2`).disabled,true);
  render(recipe,1000);
  assert.equal(named('Verify total dry weight for tube 1').checked,false);
  render({...recipe,waterPerSachet:125},500);
  assert.equal(get('prep-tools').hidden,true);
});
