export const APP_VERSION = '1.5.10';
export const SPECIES = ['sodium','potassium','chloride','glucose','sucrose','citrate','bicarbonate','carbonate','calcium','magnesium','lactate','zinc'];
const ingredient = (name,mw,ions,note='') => ({name,mw,ions,note,unit:'g'});
export const INGREDIENTS = {
  nacl: ingredient('Table salt',58.44277,{sodium:1,chloride:1},'Sodium chloride; assumed pure NaCl.'),
  kcl: ingredient('Potassium chloride',74.5513,{potassium:1,chloride:1},'Pure KCl; not a mixed salt substitute.'),
  bicarb: ingredient('Bicarbonate of soda',84.0066,{sodium:1,bicarbonate:1},'Sodium bicarbonate; not baking powder.'),
  citrate2: ingredient('Trisodium citrate dihydrate',294.10,{sodium:3,citrate:1},'Check the exact salt and hydration form on the label.'),
  citrate0: ingredient('Trisodium citrate anhydrous',258.07,{sodium:3,citrate:1},'Different mass per mmol from the dihydrate.'),
  disodium0: ingredient('Disodium hydrogen citrate · anhydrous',236.09,{sodium:2,citrate:1}),
  disodium15: ingredient('Disodium hydrogen citrate · sesquihydrate',263.11,{sodium:2,citrate:1}),
  monosodium0: ingredient('Sodium dihydrogen citrate · anhydrous',214.11,{sodium:1,citrate:1},'Monosodium citrate (E331(i)); confirm the anhydrous form.'),
  glucose0: ingredient('Glucose · anhydrous',180.156,{glucose:1},'Pure glucose, without additives.'),
  glucose1: ingredient('Glucose · monohydrate',198.171,{glucose:1},'Mass-adjusted when substituted for anhydrous glucose.'),
  sugar: ingredient('Table sugar',342.2965,{sucrose:1},'Sucrose is not glucose. Not an automatic ORS substitution.'),
  calciumLactate5: ingredient('Calcium lactate pentahydrate',308.30,{calcium:1,lactate:2},'Use the pentahydrate form; other hydration forms require a different mass.'),
  magnesiumCarbonate: ingredient('Magnesium carbonate · anhydrous',84.313,{magnesium:1,carbonate:1},'Use anhydrous MgCO₃; hydrated or basic magnesium carbonate requires a different mass.'),
  losaltLabel: {name:'LoSalt Original · supplied UK label',unit:'g',note:'133 mg sodium and 346 mg potassium per gram. Chloride is inferred from Na/K as chloride salts; anticaking ingredients are not fully modelled.'},
  wheyIsolate: {name:'Whey protein isolate · label specification',unit:'g',note:'Contains milk. Use the exact powder specification saved with this recipe; unknown minerals and osmolality are not inferred.'},
  rice: {name:'Pre-cooked rice powder',unit:'g',note:'Starch and protein mixture, not pure glucose. Molecular distribution and free glucose are not specified.'},
  reliefCitrate: {name:'Sodium citrate · Relief specification',unit:'g',note:'Use the exact product specification; raw-powder equivalence is not established.'},
  pedialyte: {name:'Pedialyte unflavoured · ready-to-use',unit:'mL',note:'US oral electrolyte solution, 59 mL presentation. Individual manufacturing amounts are not disclosed.'},
  clinova: {name:'Clinova O.R.S hydration tablets',unit:'tablets',note:'Fixed commercial-product regimen; do not substitute raw powders for the tablet.'},
  losalt: {name:'LoSalt',unit:'g',note:'Composition varies by product. Enter the NaCl and KCl mass percentages from your label; other components are unmodelled.'},
  pectin: {name:'Pectin',unit:'g',note:'Polymer and formulation vary. Electrolyte and osmotic contributions are unknown.'},
  flavour: {name:'Flavour drops',unit:'drops',note:'Drop size, acids, sugars and electrolytes are product dependent; contributions are unknown.'},
  productGlucose:{name:'Glucose · product specification',unit:'g',note:'The cited Dioralyte SmPC does not specify the hydration form; do not assume a household powder is equivalent.'},
  productCitrate:{name:'Disodium hydrogen citrate · product specification',unit:'g',note:'Not interchangeable with trisodium citrate. Exact hydration form is not specified in the cited SmPC.'}
};
export const BASE_INGREDIENTS = ['bicarb','citrate2','citrate0','disodium0','disodium15','monosodium0'];
const ALKALI_EQUIV = {bicarb:1,citrate2:3,citrate0:3,disodium0:2,disodium15:2,monosodium0:1};
export const BALANCE_TARGETS = ['sodium','potassium','chloride','alkali'];
const BALANCE_TOLERANCE = 1e-6;
export function compositionDelta(reference, proposed){
 const before=calculate(reference),after=calculate(proposed);
 return Object.fromEntries([...SPECIES,'alkali'].map(key=>[key,key==='alkali'?after.alkali-before.alkali:after.values[key]-before.values[key]]));
}
function verifyBalance(reference, proposed){
 const delta=compositionDelta(reference,proposed);
 const misses=BALANCE_TARGETS.filter(key=>Math.abs(delta[key])>BALANCE_TOLERANCE);
 if(misses.length){
  const names={sodium:'sodium',potassium:'potassium',chloride:'chloride',alkali:'potential alkali'};
  throw Error('No exact match: '+misses.map(key=>names[key]+' '+(delta[key]>0?'+':'')+format(delta[key],4)+' '+(key==='alkali'?'mEq/L':'mmol/L')).join('; ')+'.');
 }
 return proposed;
}
export function wholeSachetReference(recipe){
 return recipe.compositionMode==='published' && Number.isFinite(recipe.waterPerSachet);
}
const RAW_DIORALYTE_IDS = new Set(['dioralyte','dioralyte-8','dioralyte-double']);

/** Build a nominal target model, not a reconstruction of proprietary sachet ingredients. */
export function rawPowderModel(reference){
 if(!RAW_DIORALYTE_IDS.has(reference.id)||!wholeSachetReference(reference))return null;
 const p=reference.published;
 const keys=['sodium','potassium','chloride','glucose','citrate','bicarbonate'];
 if(!p||keys.some(key=>!Number.isFinite(p[key])||p[key]<0))return null;
 // Nominal disodium hydrogen citrate contributes two sodium and two potential
 // alkali equivalents per mole. Do not infer the product's hydrate from the label mass.
 const alkali=2*p.citrate+p.bicarbonate;
 const nacl=p.chloride-p.potassium;
 if(nacl<0||Math.abs(nacl+alkali-p.sodium)>BALANCE_TOLERANCE)return null;
 const ingredients=[['glucose1',p.glucose],['nacl',nacl],['kcl',p.potassium],['citrate2',alkali/3]]
  .map(([id,mmol])=>({id,amount:INGREDIENTS[id].mw*mmol/1000}));
 const model={
  id:reference.id+'-raw',referenceId:reference.id,name:reference.name.slice(0,78)+' · raw-powder model',
  version:reference.version,group:'Raw-powder models · nominal targets',category:'Calculated raw-powder model',
  description:'Uses nominal composition targets from the commercial reference, with specified raw ingredients. Not the labelled sachet composition.',
  compositionMode:'calculated',volumeBasis:'final',ingredients,sources:reference.sources,
  referenceTargets:Object.fromEntries([...keys.map(key=>[key,p[key]]),['alkali',alkali]]),
  method:'Nominal calculation only; not a validated or clinically equivalent copy of Dioralyte. Quantities are for the stated final solution volume, not the amount of water added.',
  warning:'Nominal model only. Not a validated or clinically equivalent copy of Dioralyte. Have a pharmacist or clinician review before use.',
  basis:'Matches nominal sodium, potassium, chloride, glucose and potential alkali targets. The reference alkali estimate assumes disodium hydrogen citrate. Citrate concentration, pH, excipients and storage are not matched.'
 };
 const calc=calculate(model);
 if(['sodium','potassium','chloride','glucose'].some(key=>Math.abs(calc.values[key]-p[key])>BALANCE_TOLERANCE)||Math.abs(calc.alkali-alkali)>BALANCE_TOLERANCE)return null;
 return validateRecipe(model);
}
export function baseChoices(recipe){
 if(recipe.compositionMode==='published')return {};
 const options={...recipe.baseOptions},buffers=recipe.ingredients.filter(row=>row.amount>0&&BASE_INGREDIENTS.includes(row.id));
 if(!buffers.length||calculate(recipe).unknown.length)return options;
 if(!recipe.baseOptions)options.original={label:'Original buffer ingredients'};
 for(const id of BASE_INGREDIENTS)options['exact-'+id]={label:INGREDIENTS[id].name+' · match alkali',exact:true};
 return options;
}
function withMatchedBuffer(recipe,replacement){
 if(recipe.compositionMode==='published'||calculate(recipe).unknown.length)throw Error('Exact matching requires a fully specified ingredient formula.');
 const original=recipe.ingredients.filter(row=>BASE_INGREDIENTS.includes(row.id));
 const target=calculate(recipe).alkali;
 if(!original.length||target<=0)throw Error('No sodium citrate or bicarbonate to substitute.');
 const amount=target*INGREDIENTS[replacement].mw/(1000*ALKALI_EQUIV[replacement]);
 const candidate={...recipe,ingredients:recipe.ingredients.filter(row=>!BASE_INGREDIENTS.includes(row.id)).concat({id:replacement,amount}),
  spoons:undefined,substituted:true,variantNotes:[...(recipe.variantNotes||[]),'Calculated to preserve sodium, potassium, chloride and potential alkali. Citrate and bicarbonate concentrations, solution pH and clinical equivalence are not preserved by this rule.']};
 return verifyBalance(recipe,candidate);
}
export const GLUCOSE_INGREDIENTS = ['glucose0','glucose1'];
export const SALT_CHOICES = ['kcl','losalt'];
const replaceIngredient = (recipe,current,replacement,amount,note) => ({
 ...recipe,
 ingredients:recipe.ingredients.map(row=>row.id===current?{id:replacement,amount}:row),
 spoons:current===replacement?recipe.spoons:undefined,
 substituted:current!==replacement||recipe.substituted,
 variantNotes:[...(recipe.variantNotes||[]),...(note?[note]:[])]
});
export function defaultBaseChoice(recipe){const options=baseChoices(recipe);return recipe.defaultBase&&Object.hasOwn(options,recipe.defaultBase)?recipe.defaultBase:Object.keys(options)[0]||null;}
export function withBase(recipe,choice){
 const option=Object.hasOwn(baseChoices(recipe),choice)?baseChoices(recipe)[choice]:null;
 if(choice==='original'&&option)return recipe;
 if(option?.exact)return withMatchedBuffer(recipe,choice.slice(6));
 if(!option||!BASE_INGREDIENTS.includes(option.ingredient))throw Error('This formula has no supported base substitution.');
 const current=recipe.ingredients.find(row=>BASE_INGREDIENTS.includes(row.id));
 if(!current)throw Error('This formula has no replaceable base ingredient.');
 return replaceIngredient(recipe,current.id,option.ingredient,option.amount,option.note||'');
}
export function withGlucose(recipe,replacement){
 if(!GLUCOSE_INGREDIENTS.includes(replacement))throw Error('Unsupported glucose form.');
 const current=recipe.ingredients.find(row=>GLUCOSE_INGREDIENTS.includes(row.id));
 if(!current)throw Error('This formula has no explicit glucose form to substitute.');
 const amount=current.amount*INGREDIENTS[replacement].mw/INGREDIENTS[current.id].mw;
 const note=`${INGREDIENTS[replacement].name} is mass-adjusted to preserve ${format(current.amount*1000/INGREDIENTS[current.id].mw,4)} mmol/L glucose. Follow the recipe’s stated water basis.`;
 return replaceIngredient(recipe,current.id,replacement,amount,note);
}
export function withLoSalt(recipe){
 if(recipe.compositionMode==='published')throw Error('Commercial product reference: no raw-salt substitution.');
 const k=recipe.ingredients.find(x=>x.id==='kcl'),salt=recipe.ingredients.find(x=>x.id==='nacl');
 if(!k||!salt||k.amount<=0||recipe.ingredients.some(x=>['losalt','losaltLabel'].includes(x.id)))throw Error('This formula cannot use the LoSalt substitution.');
 const blend=k.amount/74.5513*39.0983*1000/346;
 const remaining=salt.amount-blend*133/22.98976928*58.44277/1000;
 if(remaining < -1e-10)throw Error('No exact match: enough LoSalt to match potassium adds '+format(-remaining*1000/58.44277,4)+' mmol/L more sodium and chloride than the table salt can offset.');
 return verifyBalance(recipe,{...recipe,ingredients:recipe.ingredients.filter(x=>x.id!=='kcl').map(x=>x.id==='nacl'?{...x,amount:Math.max(0,remaining)}:x).concat({id:'losaltLabel',amount:blend}),spoons:undefined,substituted:true,variantNotes:[...(recipe.variantNotes||[]),'UK LoSalt Original label values are used to preserve modelled sodium, potassium, chloride and alkali. Chloride in the blend is inferred from its sodium and potassium.']});
}
export function validVolume(value){return Number.isFinite(value)&&value>=50&&value<=5000;}
export function scaleRows(recipe,volume){if(!validVolume(volume))throw Error('Volume must be 50–5000 mL.');return recipe.ingredients.map(row=>({...row,amount:row.amount*volume/1000}));}
export function validateWheySpec(wpi){
 if(!wpi||!Number.isFinite(wpi.proteinPercent)||wpi.proteinPercent<=0||wpi.proteinPercent>100)throw Error('Enter as-sold protein purity greater than 0 and at most 100%.');
 for(const key of ['sodiumMg100','calciumMg100','carbohydrateG100']){
  const max=key==='carbohydrateG100'?100:100000;
  if(!Number.isFinite(wpi[key])||wpi[key]<0||wpi[key]>max)throw Error('Invalid whey label value: '+key);
 }
 if(wpi.proteinPercent+wpi.carbohydrateG100>100)throw Error('Protein and carbohydrate exceed 100% of powder mass.');
 return wpi;
}
export function makeWheyRecipe({name='Whey ORS – Rud 2024 adaptation',proteinGL=45,proteinPercent=90,sodiumMg100=200,calciumMg100=450,carbohydrateG100=2.3,glucoseGL=32,sodiumMM=40}={}){
 const wpi=validateWheySpec({proteinPercent,sodiumMg100,calciumMg100,carbohydrateG100});
 for(const [n,label,min,max] of [[proteinGL,'Protein',0.01,1000],[glucoseGL,'Added glucose',0,1000],[sodiumMM,'Total sodium',0,5000]])if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid target: '+label);
 const amount=proteinGL*100/proteinPercent;
 const intrinsic=amount*sodiumMg100/100/22.98976928;
 if(intrinsic>sodiumMM+1e-9)throw Error('The whey alone exceeds the sodium target. Reduce protein or increase sodium target.');
 const salt=Math.max(0,sodiumMM-intrinsic)*INGREDIENTS.nacl.mw/1000;
 return validateRecipe({id:'whey-draft',name:name.trim(),version:'1',ingredients:[{id:'wheyIsolate',amount,wpi},{id:'glucose0',amount:glucoseGL},{id:'nacl',amount:salt}],compositionMode:'calculated',volumeBasis:'final',category:'Experimental whey formulation',carbohydrateForm:'Added glucose + whey carbohydrate',description:'Calculated whey isolate formulation inspired by Rud et al. (2024); not an exact reproduction.',warning:'Experimental supplementary drink, contains milk. Not a substitute for prescribed high-sodium ORS. Have the formulation reviewed before use. Whey-arm sodium and osmolality were not verified; unknown mineral contributions remain.',basis:'Trial-wide sodium range 34–45 mmol/L and protein range 40–48 g/L; whey arm used 32 g/L glucose. Default targets of 40 mmol/L sodium and 45 g/L protein are approximations. Sodium chloride is the sole added electrolyte in this adaptation. Label sodium and calcium are modelled; water minerals, whey chloride, potassium and other unmeasured constituents are not. Final-volume basis is a modelling choice, not an exact trial preparation.',method:'Experimental calculation only. Use the specified powder and accurate scales; make up to the stated final volume with safe drinking water. No validated storage or osmolality claim.',sources:[{title:'Rud et al. Clinical Nutrition 2024;43:1747–1758',url:'https://pubmed.ncbi.nlm.nih.gov/38850996/'}]});
}
export function calculate(recipe){
 const values=Object.fromEntries(SPECIES.map(x=>[x,0]));const unknown=[];const unknownSpecies=new Set();let alkali=0,proteinGL=0,wheyCarbohydrateGL=0,hasWhey=false;
 for(const row of recipe.ingredients){const def=INGREDIENTS[row.id];if(!def)throw Error('Unknown ingredient');if(!row.amount)continue;
  if(row.id==='wheyIsolate'){
   const wpi=validateWheySpec(row.wpi);hasWhey=true;proteinGL+=row.amount*wpi.proteinPercent/100;wheyCarbohydrateGL+=row.amount*wpi.carbohydrateG100/100;
   values.sodium+=row.amount*wpi.sodiumMg100/100/22.98976928;values.calcium+=row.amount*wpi.calciumMg100/100/40.078;
   for(const key of SPECIES)if(!['sodium','calcium'].includes(key))unknownSpecies.add(key);
   unknown.push('Whey: unmeasured minerals and carbohydrate species; osmolality not established');
  }else if(row.id==='losaltLabel'){
   const na=row.amount*133/22.98976928,k=row.amount*346/39.0983;values.sodium+=na;values.potassium+=k;values.chloride+=na+k;unknown.push('LoSalt anticaking ingredients; chloride inferred');
  }else if(row.id==='losalt'){
   if(!Number.isFinite(row.naclPercent)||!Number.isFinite(row.kclPercent)){unknown.push(def.name);continue;}
   const na=row.amount*row.naclPercent/100*1000/58.44277,k=row.amount*row.kclPercent/100*1000/74.5513;
   values.sodium+=na;values.potassium+=k;values.chloride+=na+k;if(row.naclPercent+row.kclPercent<100)unknown.push('LoSalt other ingredients');
  }else if(def.mw){const mmol=row.amount*1000/def.mw;alkali+=mmol*(ALKALI_EQUIV[row.id]||0);for(const [key,mult]of Object.entries(def.ions))values[key]+=mmol*mult;}
  else unknown.push(def.name);
 }
 return {values,alkali,unknown,unknownSpecies:[...unknownSpecies],hasWhey,proteinGL,wheyCarbohydrateGL,osmolarity:unknown.length?null:Object.values(values).reduce((a,b)=>a+b,0)};
}
export function spoonMeasure(recipe,row,volume){
 if(!recipe.spoons||!recipe.spoons[row.id])return null;
 const s=recipe.spoons[row.id],factor=volume/1000;
 if(s.heaped&&!Number.isInteger(s.count*factor))return null;
 return {count:s.count*factor,size:s.size,heaped:!!s.heaped};
}
function validateBaseOptions(r){
 if(r.baseOptions===undefined)return;
 if(!r.baseOptions||typeof r.baseOptions!=='object'||Array.isArray(r.baseOptions)||!Object.keys(r.baseOptions).length)throw Error('Invalid base options');
 for(const [key,x]of Object.entries(r.baseOptions))if(!/^[a-z0-9-]{1,40}$/.test(key)||!x||!BASE_INGREDIENTS.includes(x.ingredient)||!Number.isFinite(x.amount)||x.amount<=0||x.amount>1000||typeof x.label!=='string'||!x.label||x.label.length>140||x.note!==undefined&&(typeof x.note!=='string'||x.note.length>500))throw Error('Invalid base option');
 if(!r.baseOptions[r.defaultBase])throw Error('Invalid default base');
}
export function validateRecipe(r){
 if(!r||typeof r.id!=='string'||!/^[a-z0-9-]{1,80}$/.test(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>100||typeof r.version!=='string'||r.version.length>40||!Array.isArray(r.ingredients)||!r.ingredients.length||r.ingredients.length>20)throw Error('Invalid recipe');
 const seen=new Set();for(const x of r.ingredients){if(!INGREDIENTS[x.id]||seen.has(x.id)||!Number.isFinite(x.amount)||x.amount<0||x.amount>1000)throw Error('Invalid ingredient amount');seen.add(x.id);if(x.id==='wheyIsolate')validateWheySpec(x.wpi);if(x.id==='losalt'){for(const key of ['naclPercent','kclPercent'])if(x[key]!==undefined&&(!Number.isFinite(x[key])||x[key]<0||x[key]>100))throw Error('Invalid LoSalt percentage');if((x.naclPercent??0)+(x.kclPercent??0)>100)throw Error('Salt percentages exceed 100%');}}
 if(r.spoons)for(const [id,x]of Object.entries(r.spoons)){if(!seen.has(id)||!Number.isFinite(x.count)||x.count<=0||!Number.isFinite(x.size)||x.size<=0||x.size>15)throw Error('Invalid spoon measure');}
 if(r.published)for(const [key,val]of Object.entries(r.published))if(!SPECIES.includes(key)||!Number.isFinite(val)||val<0||val>5000)throw Error('Invalid composition');
 if(r.compositionMode!==undefined&&!['calculated','published'].includes(r.compositionMode))throw Error('Invalid composition mode');
 if(r.volumeBasis!==undefined&&!['water','final','ready'].includes(r.volumeBasis))throw Error('Invalid volume basis');
 if(r.compositionMode==='published'&&!r.published)throw Error('Missing reference composition');
 if(r.waterPerSachet!==undefined&&(!Number.isFinite(r.waterPerSachet)||r.waterPerSachet<=0))throw Error('Invalid sachet volume');
 if(r.wholeUnit!==undefined&&(!r.wholeUnit||!seen.has(r.wholeUnit.ingredient)||!Number.isFinite(r.wholeUnit.volumePerUnit)||r.wholeUnit.volumePerUnit<=0||typeof r.wholeUnit.singular!=='string'||typeof r.wholeUnit.plural!=='string'))throw Error('Invalid whole unit');
 if(r.carbohydrateGL!==undefined&&(!Number.isFinite(r.carbohydrateGL)||r.carbohydrateGL<0))throw Error('Invalid carbohydrate amount');
 validateBaseOptions(r);
 if(r.osmotic!==undefined&&(!r.osmotic||!Number.isFinite(r.osmotic.value)||r.osmotic.value<0||r.osmotic.value>5000||!['mOsm/L','mOsm/kg'].includes(r.osmotic.unit)||typeof r.osmotic.kind!=='string'||!r.osmotic.kind||r.osmotic.kind.length>100))throw Error('Invalid osmotic value');
 if(r.osmoticAppliesToBase!==undefined&&!r.baseOptions?.[r.osmoticAppliesToBase])throw Error('Invalid osmotic base');
 for(const key of ['description','warning','method','storage','basis','category','carbohydrateForm'])if(r[key]!==undefined&&(typeof r[key]!=='string'||r[key].length>3000))throw Error('Invalid text');
 if(!Array.isArray(r.sources))throw Error('Missing sources');for(const s of r.sources){if(typeof s.title!=='string'||!s.title||s.title.length>200||typeof s.url!=='string'||!s.url.startsWith('https://'))throw Error('Invalid source');new URL(s.url);}
 return r;
}
export function validatePack(p){if(!p||p.schemaVersion!==3||typeof p.version!=='string'||!/^\d+\.\d+\.\d+$/.test(p.version)||!/^\d{4}-\d{2}-\d{2}$/.test(p.reviewed)||!Array.isArray(p.recipes)||!p.recipes.length||p.recipes.length>100)throw Error('Unsupported recipe pack');const ids=new Set();for(const r of p.recipes){validateRecipe(r);if(ids.has(r.id))throw Error('Duplicate recipe');ids.add(r.id);}return p;}
export function compareVersions(a,b){const aa=a.split('.').map(Number),bb=b.split('.').map(Number);for(let i=0;i<3;i++){if(aa[i]!==bb[i])return aa[i]>bb[i]?1:-1;}return 0;}
export const format = (n,digits=2)=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:digits}).format(n);
function base64UrlEncode(value){const bytes=new TextEncoder().encode(value);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function base64UrlDecode(value){const padded=value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4);const binary=atob(padded),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));return new TextDecoder().decode(bytes);}
export function encodeShareState(state){return base64UrlEncode(JSON.stringify(state));}
export function decodeShareState(token){if(typeof token!=='string'||!token||token.length>16000)throw Error('Invalid shared recipe');const state=JSON.parse(base64UrlDecode(token));if(!state||typeof state!=='object'||!validVolume(state.v)||!['weight','spoons'].includes(state.m)||!SALT_CHOICES.includes(state.s))throw Error('Invalid shared recipe');if(state.custom){validateRecipe(state.custom);if(state.custom.ingredients.some(x=>['pedialyte','clinova'].includes(x.id)||x.id.startsWith('product')))throw Error('Unsupported shared recipe');}else if(typeof state.r!=='string'||!/^[a-z0-9-]{1,80}$/.test(state.r))throw Error('Invalid shared recipe');if(state.b!==null&&state.b!==undefined&&(typeof state.b!=='string'||!/^[a-z0-9-]{1,40}$/.test(state.b)))throw Error('Invalid shared recipe');if(state.g!==null&&state.g!==undefined&&!GLUCOSE_INGREDIENTS.includes(state.g))throw Error('Invalid shared recipe');return state;}
