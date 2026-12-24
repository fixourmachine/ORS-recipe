import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as model from './model.js';
import {interpolateRecipes,interpolationEndpoint} from './interpolation.js';
const pack=JSON.parse(fs.readFileSync(new URL('./data/recipes-v3.json',import.meta.url)));
const a=pack.recipes.find(r=>r.id==='st-marks'),b=pack.recipes.find(r=>r.id==='dioralyte-8');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
const comp=r=>{const c=model.calculate(r);return {...c.values,alkali:c.alkali};};
const keys=['sodium','potassium','chloride','glucose','alkali'];
test('arithmetic midpoint uses current recipe database targets',()=>{
 const r=interpolateRecipes(a,b,.5,model),c=comp(r),A=interpolationEndpoint(a,model).targets,B=interpolationEndpoint(b,model).targets;
 for(const k of keys)near(c[k],(A[k]+B[k])/2);
 near(c.potassium,16);near(c.glucose,127.50744909966917);near(c.sodium,92.82360693083392);
 near(model.calculate(r).osmolarity,324.56814079125354);
 assert.equal(r.volumeBasis,'final');assert.equal(r.interpolation.parentA.version,a.version);assert.match(r.warning,/not a validated ORS/);
});
test('endpoint targets and charge balance hold throughout slider',()=>{
 const A=interpolationEndpoint(a,model).targets,B=interpolationEndpoint(b,model).targets;
 for(let i=0;i<=100;i++){
  const r=interpolateRecipes(a,b,i/100,model),c=comp(r);
  for(const k of keys)near(c[k],A[k]*(1-i/100)+B[k]*i/100);
  near(c.sodium+c.potassium,c.chloride+c.alkali);
  assert.ok(r.ingredients.every(x=>x.amount>0));
 }
});
test('reversing endpoints gives the same target composition',()=>{
 const x=comp(interpolateRecipes(a,b,.23,model)),y=comp(interpolateRecipes(b,a,.77,model));for(const k of keys)near(x[k],y[k]);
});
test('existing buffer, glucose, and LoSalt substitutions preserve targets',()=>{
 const r=interpolateRecipes(a,b,.5,model),c=comp(r);
 for(const alt of [model.withBase(r,'exact-bicarb'),model.withGlucose(r,'glucose1'),model.withLoSalt(r)]){const d=comp(alt);for(const k of keys)near(c[k],d[k]);}
});
test('unknown, protein and unsupported products fail closed',()=>{
 for(const id of ['dioralyte-relief','pedialyte','clinova-16','household-sugar-salt','pocari']){
  const r=pack.recipes.find(x=>x.id===id);if(r)assert.throws(()=>interpolationEndpoint(r,model));
 }
 for(const id of ['whey-isolate-custom','whey','rice','pectin','flavour'])assert.throws(()=>interpolationEndpoint({...a,ingredients:[...a.ingredients,{id,amount:10}]},model));
 for(const x of [-.01,1.01,NaN,Infinity])assert.throws(()=>interpolateRecipes(a,b,x,model));
});
test('share roundtrip preserves provenance and warning',()=>{
 const r=interpolateRecipes(a,b,.5,model);
 const decoded=model.decodeShareState(model.encodeShareState({custom:r,v:1000,m:'weight',s:'kcl',b:null,g:null}));
 assert.deepEqual(decoded.custom.interpolation,r.interpolation);assert.equal(decoded.custom.warning,r.warning);
});
