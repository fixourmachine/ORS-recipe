// Source provenance only: this module never modifies ingredients or concentrations.
const BIFA='https://www.bapen.org.uk/pdfs/bifa/bifa-top-tips-series-30.pdf';
const GSTT='https://www.guysandstthomas.nhs.uk/health-information/oral-rehydration-salts';
const UCLH='https://www.uclh.nhs.uk/patients-and-visitors/patient-information-pages/oral-rehydration-salts';
const SPC='https://www.medicines.org.uk/emc/product/2770/smpc';
const PRIMARY={
 'household-sugar-salt':['https://iris.who.int/bitstream/handle/10665/43252/1/924159330X.pdf#page=57','WHO formulation guidance'],
 'st-marks':[BIFA,'Specialist formulation guidance'],
 'who':['https://www.who.int/publications/i/item/WHO-FCH-CAH-06.1','WHO formulation specification'],
 'dioralyte':[SPC,'Manufacturer product specification'],
 'dioralyte-8':[GSTT,'Specialist dilution guidance'],
 'dioralyte-double':[UCLH,'Specialist dilution guidance'],
 'dioralyte-relief':['https://www.medicines.org.uk/emc/product/2858/smpc','Manufacturer product specification'],
 'pedialyte':['https://www.abbottnutrition.com/our-products/pedialyte-oral-electrolyte-solution','Manufacturer product information'],
 'clinova-16':[GSTT,'Specialist dilution guidance'],
 'pocari':['https://www.otsuka.co.jp/en/nutraceutical/products/pocarisweat/','Product reference, not validation of the recreation']
};
const validSource=s=>{try{return typeof s?.title==='string'&&s.title.trim()&&new URL(s.url).protocol==='https:';}catch{return false;}};
const pick=(id,sources)=>{const p=Object.hasOwn(PRIMARY,id)?PRIMARY[id]:null;const flagged=sources.find(s=>s.primary===true);const chosen=flagged||sources.find(s=>s.url===p?.[0])||sources[0];return chosen?{...chosen,kind:flagged?'Designated formulation reference':chosen.url===p?.[0]?p[1]:'Listed formulation reference'}:null;};
export function sourceInfo(recipe,{modified=false}={}){
 const sources=Array.isArray(recipe?.sources)?recipe.sources.filter(validSource):[];
 if(!sources.length)return null;
 if(recipe.interpolation){
  const provenance=recipe.interpolation;
  const parents=[provenance.parentA,provenance.parentB];
  const links=[];
  // Parent references are selected from the saved snapshot only. No dependency on the current pack.
  for(const parent of parents){if(!parent||typeof parent.id!=='string')continue;const id=parent.id.replace(/-raw$/,'');const p=Object.hasOwn(PRIMARY,id)?PRIMARY[id]:null;const s=p&&sources.find(s=>s.url===p[0]);if(s)links.push({...s,kind:`Parent: ${String(parent.name||id)}`});}
  for(const s of sources)if(!links.some(x=>x.url===s.url))links.push({...s,kind:'Additional inherited reference'});
  return {heading:'Parent formulation references',note:provenance.manuallyEdited?'Calculated formulation, subsequently edited. References do not validate this recipe.':'Calculated interpolation. No direct published validation of this recipe.',links};
 }
 if(recipe.local||recipe.shared||recipe.id?.startsWith('local-')||recipe.id==='shared-recipe')return {heading:'Inherited references',note:'These references may describe the parent formulation, not this custom recipe.',links:sources.map(s=>({...s,kind:'Inherited reference'}))};
 const id=recipe.referenceId||recipe.id;
 const primary=pick(id,sources);
 const derived=!!recipe.referenceId||id==='pocari'||modified;
 const links=[primary];
 // The dilution recommendation and manufacturer composition are separate evidence.
 if(['dioralyte-8','dioralyte-double'].includes(id)){const spc=sources.find(s=>s.url===SPC&&s.url!==primary.url);if(spc)links.push({...spc,kind:'Manufacturer specification (standard dilution)'});}
 return {heading:'Formulation reference',note:derived?'Reference for the original formula or product; this calculated or modified version is not directly validated.':'Reference for the selected formulation; not necessarily the earliest historical publication.',links};
}
export function mountRecipeSource(select){
 const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:.35rem;min-width:0';
 select.before(row);row.append(select);select.style.flex='1 1 0';select.style.minWidth='0';
 const wrap=document.createElement('div');wrap.style.cssText='flex:0 0 44px';row.append(wrap);
 const trigger=document.createElement('button');trigger.type='button';trigger.textContent='ⓘ';trigger.setAttribute('aria-label','Formulation reference');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','recipe-source-panel');trigger.style.cssText='min-width:44px;width:44px;height:44px;padding:0;background:transparent;color:inherit;border:0;font-size:1.4rem;cursor:pointer';wrap.append(trigger);
 const panel=document.createElement('div');panel.id='recipe-source-panel';panel.hidden=true;panel.setAttribute('aria-label','Formulation references');panel.style.cssText='margin:.4rem 0;padding:.65rem .8rem;border:1px solid currentColor;border-radius:.6rem;overflow-wrap:anywhere';row.after(panel);
 let pinned=false,infoKey='';
 const toggle=(open)=>{panel.hidden=!open;trigger.setAttribute('aria-expanded',String(open));};
 const close=()=>{pinned=false;toggle(false);};
 trigger.addEventListener('click',()=>{if(pinned){close();}else{pinned=true;toggle(true);}});
 // Hover is an enhancement, never required. The panel stays open while the pointer moves into its links.
 trigger.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')toggle(true);});
 row.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!pinned&&!panel.contains(e.relatedTarget))toggle(false);});
 panel.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!pinned&&!row.contains(e.relatedTarget)&&!panel.contains(document.activeElement))toggle(false);});
 trigger.addEventListener('focus',()=>toggle(true));
 trigger.addEventListener('focusout',e=>{if(!pinned&&!panel.contains(e.relatedTarget))toggle(false);});
 panel.addEventListener('focusout',e=>{if(!pinned&&!panel.contains(e.relatedTarget)&&e.relatedTarget!==trigger)toggle(false);});
 document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target)&&!panel.contains(e.target))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){const focusInside=panel.contains(document.activeElement);if(focusInside)trigger.focus();close();}});
 const element=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
 return {update(recipe,options){
  const info=sourceInfo(recipe,options),key=JSON.stringify([recipe?.id,info]);
  if(key===infoKey)return;infoKey=key;close();wrap.hidden=!info;panel.replaceChildren();if(!info)return;
  panel.append(element('strong',info.heading));const note=element('p',info.note);note.className='small muted';panel.append(note);
  const list=document.createElement('ul');list.className='small';for(const source of info.links){const li=document.createElement('li');const kind=element('span',source.kind+': ');const link=element('a',source.title);link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';li.append(kind,link);list.append(li);}panel.append(list);
  const offline=element('p','Reference titles are available offline. Opening documents requires a connection.');offline.className='small muted';panel.append(offline);
 }};
}
