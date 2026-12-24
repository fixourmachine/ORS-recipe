// Pure arithmetic interpolation of nominal, fully specified glucose/electrolyte models.
// Dependencies are supplied by app.js so this module does not pin model.js versions.
const ALLOWED = new Set(['glucose0','glucose1','nacl','kcl','bicarb','citrate2','citrate0','disodium0','disodium15','monosodium0']);
const WARNING = 'Experimental calculated formulation; not a validated ORS or a clinically equivalent commercial product. Have your pharmacist or intestinal failure team review before use.';
const EPS = 1e-6;
const TARGETS = ['sodium','potassium','chloride','glucose','alkali'];

export function interpolationEndpoint(recipe, model) {
  if (!recipe || recipe.volumeBasis === 'ready' || recipe.wholeUnit) throw Error('Not an eligible raw-powder formulation.');
  const r = recipe.compositionMode === 'published' ? model.rawPowderModel(recipe) : recipe;
  if (!r || !['water','final'].includes(r.volumeBasis) || r.ingredients.some(row => !ALLOWED.has(row.id))) throw Error('Only supported glucose and simple electrolyte formulations can be interpolated.');
  const c = model.calculate(r);
  const v = {...c.values, alkali:c.alkali};
  if (c.unknown.length || TARGETS.some(k => !Number.isFinite(v[k]) || v[k] < 0) || v.glucose <= 0 || v.sodium <= 0 || Math.abs(v.sodium + v.potassium - v.chloride - v.alkali) > EPS) throw Error('Incomplete or incompatible nominal electrolyte targets.');
  if (v.chloride + EPS < v.potassium) throw Error('Targets cannot be reconstructed using potassium chloride.');
  return {recipe:r, targets:Object.fromEntries(TARGETS.map(k=>[k,v[k]])), source:recipe};
}

export function interpolateRecipes(a, b, fraction, model) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) throw Error('Interpolation must be between 0 and 100%.');
  const A=interpolationEndpoint(a,model), B=interpolationEndpoint(b,model);
  const target=Object.fromEntries(TARGETS.map(k=>[k,A.targets[k]*(1-fraction)+B.targets[k]*fraction]));
  const amounts={glucose0:target.glucose,nacl:Math.max(0,target.chloride-target.potassium),kcl:target.potassium,citrate2:target.alkali/3};
  const ingredients=Object.entries(amounts).filter(([,n])=>n>0).map(([id,n])=>({id,amount:n*model.INGREDIENTS[id].mw/1000}));
  const parent = e => ({id:e.source.id,name:e.source.name,version:e.source.version,volumeBasis:e.source.volumeBasis,modelId:e.recipe.id,targets:e.targets});
  const sources=[...new Map([...a.sources,...b.sources].map(s=>[s.url,s])).values()];
  const pct=Number((fraction*100).toFixed(4));
  const provenance={type:'arithmetic-interpolation',version:1,parentA:parent(A),parentB:parent(B),fraction,buffer:'citrate2',volumeBasis:'final',targets:target};
  const name=`${a.name.slice(0,32)} → ${b.name.slice(0,32)} (${pct}%)`;
  const result={id:'interpolated-draft',name,version:'1',ingredients,sources,compositionMode:'calculated',volumeBasis:'final',category:'Experimental calculated formulation',carbohydrateForm:'Free glucose',interpolation:provenance,
    description:'Arithmetic interpolation of nominal glucose, electrolytes and potential alkali; normalised to trisodium citrate dihydrate.',
    method:'Calculation only. Quantities refer to final solution volume, not the volume of water added. Do not prepare or use without clinical review.',
    warning:WARNING,
    basis:`${a.name} (v${a.version}, ${a.volumeBasis}) ${100-pct}% + ${b.name} (v${b.version}, ${b.volumeBasis}) ${pct}%. Nominal per-litre targets; source water-added and final-volume conventions are not physically equivalent. Citrate species, pH, excipients and measured osmolality are not matched. No storage period validated.`};
  const c=model.calculate(result);
  if (c.unknown.length || TARGETS.some(k=>Math.abs((k==='alkali'?c.alkali:c.values[k])-target[k])>EPS)) throw Error('Reconstructed formulation failed target verification.');
  return model.validateRecipe(result);
}

// Mount within the existing Custom recipes disclosure. No routine-screen controls.
export function mountInterpolation({container,getRecipes,getSelected,onSave,model}) {
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const panel=el('details');panel.className='inset-disclosure';panel.id='interpolation-panel';
  panel.append(el('summary','Interpolate between recipes'));
  const form=el('form');form.hidden=true;
  const addSelect=(label,id)=>{const l=el('label',label),s=el('select');s.id=id;l.htmlFor=id;form.append(l,s);return s;};
  const a=addSelect('Starting formulation (0%)','interp-a'),b=addSelect('Target formulation (100%)','interp-b');
  const l=el('label','Target formulation contribution (%)'),range=el('input');range.type='range';range.min='0';range.max='100';range.step='1';range.value='50';range.id='interp-fraction';l.htmlFor=range.id;
  const percent=el('output');percent.setAttribute('for',range.id);form.append(l,range,percent);
  const notice=el('p','Nominal raw-powder models only. Protein, starch, unknown ingredients and ready-to-use products are excluded. Endpoints are normalised to trisodium citrate; water-added references are nominally compared with final-volume models.');notice.className='small muted';form.append(notice);
  const preview=el('dl');preview.setAttribute('aria-live','polite');form.append(preview);
  const nameLabel=el('label','Recipe name'),name=el('input');name.id='interp-name';name.maxLength=100;name.required=true;nameLabel.htmlFor=name.id;form.append(nameLabel,name);
  const warning=el('p',WARNING);warning.className='small warning';form.append(warning);
  const error=el('p');error.className='error';error.setAttribute('role','alert');error.hidden=true;form.append(error);
  const save=el('button','Save calculated recipe on this device');save.type='submit';save.className='primary';form.append(save);panel.append(form);container.append(panel);
  let choices=[],candidate=null,customName=false;
  function refresh(){
    choices=getRecipes().filter(r=>{try{interpolationEndpoint(r,model);return true;}catch{return false;}});
    const oldA=a.value,oldB=b.value,selected=getSelected()?.id;
    for(const s of [a,b]){s.replaceChildren();for(const r of choices){const o=el('option',r.name);o.value=r.id;s.append(o);}}
    const ids=choices.map(r=>r.id);
    a.value=ids.includes(oldA)?oldA:ids.includes(selected)?selected:ids.includes('st-marks')?'st-marks':ids[0]||'';
    b.value=ids.includes(oldB)&&oldB!==a.value?oldB:ids.includes('dioralyte-8')&&a.value!=='dioralyte-8'?'dioralyte-8':ids.find(id=>id!==a.value)||'';
    update();
  }
  function update(){
    candidate=null;preview.replaceChildren();error.hidden=true;save.disabled=true;
    percent.textContent=`${100-Number(range.value)}% starting / ${range.value}% target`;
    try{
      if(a.value===b.value)throw Error('Choose two different formulations.');
      candidate=interpolateRecipes(choices.find(r=>r.id===a.value),choices.find(r=>r.id===b.value),Number(range.value)/100,model);
      const c=model.calculate(candidate);
      for(const [label,val,unit] of [['Sodium',c.values.sodium,'mmol/L'],['Potassium',c.values.potassium,'mmol/L'],['Chloride',c.values.chloride,'mmol/L'],['Glucose',c.values.glucose,'mmol/L'],['Potential alkali',c.alkali,'mEq/L'],['Ideal osmolarity',c.osmolarity,'mOsm/L']])preview.append(el('dt',label),el('dd',`${val.toFixed(1)} ${unit}`));
      if(!customName)name.value=candidate.name;
      save.disabled=false;
    }catch(e){error.textContent=e.message;error.hidden=false;}
  }
  panel.addEventListener('toggle',()=>{form.hidden=!panel.open;if(panel.open)refresh();});
  for(const s of [a,b])s.addEventListener('change',update);
  range.addEventListener('input',update);name.addEventListener('input',()=>{customName=true;});
  form.addEventListener('submit',e=>{e.preventDefault();if(!candidate||!name.value.trim())return;try{onSave({...candidate,name:name.value.trim()});panel.open=false;customName=false;}catch(e){error.textContent=e.message;error.hidden=false;}});
  return {close(){panel.open=false;form.hidden=true;customName=false;}};
}
