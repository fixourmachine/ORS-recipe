import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {labelNumber,powderContributions} from '../protein-research.mjs';

test('scales label nutrients to the selected volume and converts mg to mmol',()=>{
 const x=powderContributions({grams:'25',volume:'500',values:{protein:'90',lactose:'1.6',sodium:'229.89769',potassium:'390.983',chloride:'354.5',calcium:'400.78',magnesium:'243.05',phosphorus:'309.73762'}});
 assert.equal(x.protein,45);
 assert.equal(x.lactose,0.8);
 for(const key of ['sodium','potassium','chloride','calcium','magnesium','phosphorus'])assert.ok(Math.abs(x[key]-5)<1e-9);
});
test('blank and invalid entries stay unknown; genuine zero is distinct',()=>{
 const x=powderContributions({grams:'15',volume:'250',values:{protein:'',lactose:0,sodium:'-1',potassium:'bogus'}});
 assert.equal(x.protein,null);
 assert.equal(x.lactose,0);
 assert.equal(x.sodium,null);
 assert.equal(x.potassium,null);
 assert.equal(x.calcium,null);
 assert.equal(labelNumber('101',100),null);
});
test('no result for zero, blank or negative mass or volume',()=>{
 for(const bad of [0,'','-1']){
  assert.equal(powderContributions({grams:bad,volume:'500'}),null);
  assert.equal(powderContributions({grams:'25',volume:bad}),null);
 }
});
test('research is separate from recipes and its script is cached under the same URL',()=>{
 const root=new URL('../',import.meta.url);
 const html=readFileSync(new URL('index.html',root),'utf8');
 const worker=readFileSync(new URL('sw.js',root),'utf8');
 assert.match(html,/id="protein-research"/);
 assert.match(html,/not preparation-ready recipes/);
 assert.ok(html.includes('src="./protein-research.mjs?v=1"'));
 assert.ok(worker.includes("'./protein-research.mjs?v=1'"));
 const pack=JSON.parse(readFileSync(new URL('data/recipes-v3.json',root),'utf8'));
 assert.equal(pack.recipes.some(recipe=>/whey|caseinate/i.test(recipe.name??recipe.title??recipe.id)),false);
});
