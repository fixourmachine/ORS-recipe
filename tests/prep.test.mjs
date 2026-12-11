import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPrepRows, createPrepTracker, dryWeight} from '../prep.js';
import {INGREDIENTS, scaleRows, withLoSalt} from '../model.js';

const recipe={id:'example',ingredients:[{id:'glucose0',amount:20},{id:'citrate2',amount:2.9},{id:'nacl',amount:3.5},{id:'kcl',amount:1.5},{id:'pectin',amount:0}]};
test('sums the scaled, selected ingredients and excludes zero quantities',()=>{
  const rows=buildPrepRows(recipe,scaleRows(recipe,500),INGREDIENTS);
  assert.equal(rows.length,4);
  assert.equal(dryWeight(rows),13.95);
  assert.equal(dryWeight(rows)*5,69.75);
});
test('uses selected substituted ingredients for mass',()=>{
  const active=withLoSalt(recipe);
  const rows=buildPrepRows(active,scaleRows(active,500),INGREDIENTS);
  assert.ok(rows.some(r=>r.id==='losaltLabel'));
  assert.notEqual(dryWeight(rows),13.95);
});
test('does not portray commercial sachets, tablets or liquids as dry ingredient recipes',()=>{
  for(const args of [{waterPerSachet:125},{wholeUnit:{}},{volumeBasis:'ready'}]){
    const active={...recipe,...args};
    assert.deepEqual(buildPrepRows(active,scaleRows(active,500),INGREDIENTS),[]);
  }
});
test('withholds a dry mass when a non-zero ingredient has no gram measure',()=>{
  const active={...recipe,ingredients:[...recipe.ingredients,{id:'flavour',amount:2}]};
  assert.equal(dryWeight(buildPrepRows(active,scaleRows(active,500),INGREDIENTS)),null);
});
test('checks are independent per tube and existing marks survive expansion',()=>{
  const tracker=createPrepTracker();
  tracker.sync('500mL',4);tracker.set(1,0,true);tracker.resize(2);tracker.set(3,1,true);tracker.resize(5);
  assert.equal(tracker.count,2);
  assert.equal(tracker.isMarked(1,0),true);
  assert.equal(tracker.isMarked(1,1),false);
  assert.equal(tracker.isMarked(3,1),true);
  tracker.resize(1);tracker.resize(5);
  assert.equal(tracker.isMarked(3,1),false);
});
test('formula or volume changes discard old marks, same formula retains them',()=>{
  const tracker=createPrepTracker();
  tracker.sync('500 citrate',4);tracker.set(1,0,true);
  tracker.sync('500 citrate',4);
  assert.equal(tracker.count,1);
  tracker.sync('500 bicarbonate',4);
  assert.equal(tracker.count,0);
  tracker.set(1,0,true);tracker.sync('1000 bicarbonate',4);
  assert.equal(tracker.count,0);
  tracker.set(3,0,true);tracker.clear();
  assert.equal(tracker.count,0);
});
