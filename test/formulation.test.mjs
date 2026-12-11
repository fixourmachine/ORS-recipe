import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BALANCE_TARGETS, INGREDIENTS, baseChoices, calculate, compositionDelta, decodeShareState, encodeShareState, scaleRows, validatePack, wholeSachetReference, withBase, withLoSalt} from '../model.js';

const pack=validatePack(JSON.parse(readFileSync(new URL('../data/recipes-v2.json',import.meta.url))));
const recipe=id=>pack.recipes.find(r=>r.id===id);
const r=(...ingredients)=>({ingredients});
const mmol=(id,n)=>({id,amount:n*INGREDIENTS[id].mw/1000});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
const balanced=(a,b)=>{const d=compositionDelta(a,b);for(const key of BALANCE_TARGETS)near(d[key],0);};

test('chemical forms count sodium and potential alkali by stoichiometry',()=>{
 for(const [id,eq] of [['bicarb',1],['monosodium0',1],['disodium0',2],['disodium15',2],['citrate0',3],['citrate2',3]]){
  const c=calculate(r(mmol(id,10)));
  near(c.values.sodium,10*eq);
  near(c.alkali,10*eq);
 }
 near(calculate(r(mmol('nacl',10))).alkali,0);
});
test('whole recipe matches electrolyte and alkali targets, not citrate or bicarbonate',()=>{
 const a=r(mmol('nacl',20),mmol('kcl',5),mmol('citrate2',10));
 const b=withBase(a,'exact-bicarb'),d=compositionDelta(a,b);
 balanced(a,b);
 near(d.citrate,-10);
 near(d.bicarbonate,30);
 near(calculate(b).osmolarity-calculate(a).osmolarity,20);
 near(scaleRows(b,500).find(x=>x.id==='bicarb').amount,1.260099);
});
test('multiple buffers can be consolidated without losing other ingredients',()=>{
 const a=r(mmol('nacl',20),mmol('disodium15',10),mmol('monosodium0',5),mmol('bicarb',5));
 const b=withBase(a,'exact-citrate0');
 balanced(a,b);
 near(calculate(b).values.citrate,10);
 assert.equal(b.ingredients.length,2);
});
test('published variants stay as sourced and are not passed off as exact',()=>{
 const a=recipe('st-marks'),sourced=withBase(a,'citrate-sps'),exact=withBase(a,'exact-citrate2');
 assert.ok(compositionDelta(a,sourced).sodium < -4);
 balanced(a,exact);
 assert.equal(withBase(recipe('who'),'bicarb').ingredients.find(x=>x.id==='bicarb').amount,2.5);
 assert.notEqual(withBase(recipe('who'),'exact-bicarb').ingredients.find(x=>x.id==='bicarb').amount,2.5);
});
test('LoSalt matches K and offsets added Na and chloride without changing citrate',()=>{
 const a=withBase(recipe('who'),'exact-disodium15'),b=withLoSalt(a);
 balanced(a,b);
 near(compositionDelta(a,b).citrate,0);
 assert.ok(b.ingredients.find(x=>x.id==='nacl').amount<a.ingredients.find(x=>x.id==='nacl').amount);
});
test('LoSalt refuses an infeasible substitution rather than going negative',()=>{
 const a=r(mmol('nacl',1),mmol('kcl',20));
 assert.throws(()=>withLoSalt(a),/No exact match/);
});
test('commercial or unknown recipes cannot be treated as matched formulas',()=>{
 for(const id of ['dioralyte','dioralyte-8','dioralyte-double','dioralyte-relief']){
  const a=recipe(id);
  assert.equal(wholeSachetReference(a),true);
  assert.deepEqual(baseChoices(a),{});
  assert.throws(()=>withLoSalt(a),/Commercial product reference/);
 }
 assert.deepEqual(baseChoices(r(mmol('bicarb',10),{id:'flavour',amount:1})),{});
});
test('new and legacy base choices survive share encoding',()=>{
 for(const b of ['exact-disodium15','bicarb','citrate-who']){
  const state={r:'who',v:1000,m:'weight',b,g:'glucose0',s:'kcl'};
  assert.deepEqual(decodeShareState(encodeShareState(state)),state);
 }
});
