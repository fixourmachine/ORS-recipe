import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rawPowderModel,wholeSachetReference,calculate,withBase,withGlucose,withLoSalt,scaleRows} from '../model.js';
const {recipes}=JSON.parse(readFileSync(new URL('../data/recipes-v2.json',import.meta.url),'utf8'));
const find=id=>recipes.find(r=>r.id===id);
const expectNear=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
for(const id of ['dioralyte','dioralyte-8','dioralyte-double']){
 test(`${id}: raw forms match nominal targets without merging the commercial view`,()=>{
  const product=find(id), model=rawPowderModel(product);
  assert.ok(wholeSachetReference(product));
  assert.ok(!wholeSachetReference(model));
  assert.equal(model.volumeBasis,'final');
  const forms=withLoSalt(withBase(model,'exact-citrate2'));
  assert.ok(forms.ingredients.some(x=>x.id==='losaltLabel'));
  for(const recipe of [model,forms,withBase(model,'exact-bicarb'),withGlucose(model,'glucose0')]){
   const result=calculate(recipe);
   for(const key of ['sodium','potassium','chloride','glucose'])expectNear(result.values[key],product.published[key]);
   expectNear(result.alkali,2*product.published.citrate+product.published.bicarbonate);
  }
  assert.notEqual(calculate(model).values.citrate,product.published.citrate);
  assert.equal(scaleRows(forms,500).length,4);
 });
}
test('unsupported or internally incompatible references have no raw model',()=>{
 for(const id of ['dioralyte-relief','clinova-16','pedialyte'])assert.equal(rawPowderModel(find(id)),null);
 const source=find('dioralyte-8');
 assert.equal(rawPowderModel({...source,published:{...source.published,sodium:97}}),null);
});
