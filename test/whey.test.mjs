import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWheyRecipe,calculate,scaleRows,validateRecipe,encodeShareState,decodeShareState,withGlucose} from '../model.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('default targets, label minerals, scaling and unknowns',()=>{
 const r=makeWheyRecipe(),c=calculate(r);
 near(r.ingredients[0].amount,50);near(c.proteinGL,45);near(c.values.sodium,40);near(c.values.calcium,225/40.078);near(c.wheyCarbohydrateGL,1.15);
 near(scaleRows(r,250)[0].amount,12.5);near(scaleRows(r,250)[1].amount,8);near(calculate(withGlucose(r,'glucose1')).values.glucose,c.values.glucose);
 assert.equal(c.osmolarity,null);assert.ok(c.unknownSpecies.includes('potassium'));assert.ok(c.unknownSpecies.includes('chloride'));
});
test('dry-basis correction and high intrinsic sodium',()=>{
 const r=makeWheyRecipe({proteinPercent:92*0.94});near(r.ingredients[0].amount,45/(.92*.94));near(calculate(r).values.sodium,40);
 assert.throws(()=>makeWheyRecipe({sodiumMM:1}),/exceeds/);
 assert.throws(()=>makeWheyRecipe({proteinPercent:0}),/purity/);
 assert.throws(()=>makeWheyRecipe({calciumMg100:NaN}),/Invalid/);
});
test('custom recipe round trip retains per-recipe label composition',()=>{
 const r=makeWheyRecipe({sodiumMg100:300});const state={custom:r,v:250,m:'weight',s:'kcl'};
 const saved=decodeShareState(encodeShareState(state)).custom;assert.deepEqual(saved,r);
 near(calculate(saved).values.sodium,40);assert.throws(()=>validateRecipe({...r,ingredients:[{id:'wheyIsolate',amount:50}]}),/purity/);
});
