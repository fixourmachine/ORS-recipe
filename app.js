import {createPrepView} from './prep.js?v=1.5.10';
import {APP_VERSION,INGREDIENTS,BASE_INGREDIENTS,SPECIES,GLUCOSE_INGREDIENTS,baseChoices,compositionDelta,wholeSachetReference,rawPowderModel,calculate,scaleRows,spoonMeasure,validateRecipe,makeWheyRecipe,validatePack,validVolume,format,compareVersions,withBase,withGlucose,withLoSalt,defaultBaseChoice,encodeShareState,decodeShareState} from './model.js?v=1.5.10';
import {mountInterpolation} from './interpolation.js?v=1';
import {mountRecipeSource} from './recipe-source.mjs?v=2';
const $=id=>document.getElementById(id), text=(id,value)=>$(id).textContent=value;
const recipeSourceUI=mountRecipeSource($('recipe'));
const HOME_RECIPE = 'household-sugar-salt';
const MIX_KEY = 'ors-mixed-v1';
const CHECKLIST_KEY = 'ors-checklist-v1';
const APPEARANCE_KEY = 'ors-appearance-v1';
const PACK_KEY='ors-pack-v4', LOCAL_KEY='ors-local-v1', INSTALL_KEY='ors-install-dismissed-v1';
let saltChoice='kcl',baseChoice=null,glucoseChoice=null;
let pack,local=[],sharedRecipe=null,recipe,volume=1000,mode='weight',pendingPack,registration,installPrompt,draft,editingId=null,networkState='Loading',booted=false;
const read=(key)=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{text('storage-status','Local storage unavailable. Custom recipes and preferences cannot be saved.');return false;}};
const colourPreference = matchMedia('(prefers-color-scheme: dark)');
const appearance = $('appearance');
const savedAppearance = read(APPEARANCE_KEY);
appearance.value = ['light','dark'].includes(savedAppearance) ? savedAppearance : 'system';
function applyAppearance() {
 const scheme = appearance.value === 'system' ? (colourPreference.matches ? 'dark' : 'light') : appearance.value;
 document.documentElement.setAttribute('data-scheme', scheme);
 $('theme-color').setAttribute('content', scheme === 'dark' ? '#15201e' : '#ffffff');
}
applyAppearance();
appearance.addEventListener('change', () => {
 applyAppearance();
 save(APPEARANCE_KEY, appearance.value);
});
colourPreference.addEventListener('change', applyAppearance);

let invalidVolume = false;
let batchKey = '';
let savedChecklist = read(CHECKLIST_KEY);
let mixed = read(MIX_KEY);
let productChecked = false;
let wakeEnabled = null;
let wakeLock = null;
let wakePending = false;
let canMix = false;
const node=(tag,content,cls)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n;};
const prep=createPrepView({get:$,node,definitions:INGREDIENTS,format,onChange:saveChecklist});
const sourceRecipes=()=>[...pack.recipes,...pack.recipes.map(rawPowderModel).filter(Boolean)];
const allRecipes=()=>[...sourceRecipes(),...local,...(sharedRecipe?[sharedRecipe]:[])];
function getCachedPack(){try{return validatePack(read(PACK_KEY) || read('ors-pack-v3'));}catch{return null;}}
function updateStatus(){text('connection',navigator.onLine?networkState:'Offline · saved recipes');}
async function fetchPack(){
 const response=await fetch('./data/recipes-v3.json',{cache:'no-store',signal:AbortSignal.timeout(2500)});
 if(!response.ok)throw Error('Recipe server unavailable');
 const data=validatePack(await response.json());
 if(response.headers.get('X-ORS-Cache')==='fallback')throw Object.assign(Error('Using saved copy'),{fallback:data});
 return data;
}
function populateRecipes(selected,reset=true){
 $('recipe').replaceChildren();const grouped=new Map();
 for(const r of sourceRecipes()){const label=recipeGroup(r);if(!grouped.has(label))grouped.set(label,[]);grouped.get(label).push(r);}
 for(const [label,recipes]of grouped){const group=node('optgroup');group.label=label;for(const r of recipes){const option=node('option',displayName(r));option.value=r.id;group.append(option);} $('recipe').append(group);}
 if(local.length){const group=node('optgroup');group.label='Custom recipes · this device';for(const r of local){const option=node('option',r.name);option.value=r.id;group.append(option);}$('recipe').append(group);}
 if(sharedRecipe){const group=node('optgroup');group.label='Shared recipe';const option=node('option',sharedRecipe.name);option.value=sharedRecipe.id;group.append(option);$('recipe').append(group);}
 selectRecipe(allRecipes().find(r => r.id === selected) || sourceRecipes().find(r => r.id === HOME_RECIPE) || pack.recipes[0], reset);
}
function recipeGroup(r) {
 if ([HOME_RECIPE,'dioralyte','dioralyte-relief'].includes(r.id)) return 'Diarrhoea and vomiting';
 if (r.id === 'who' || r.group === 'Comparators & recreations') return 'Formulation and product references';
 return r.group || 'Source formulas';
}

function displayName(r) {
 return r.id === 'who' ? 'WHO reduced-osmolarity ORS' : r.name;
}

function selectRecipe(next, reset = true) {
 const previousId = recipe?.id;
 recipe = next;
 $('recipe').value = recipe.id;
 $('recipe').title = displayName(recipe);
 if (recipe.id === HOME_RECIPE) volume = 1000;
 if (reset) {
  resetSubstitutions();
  if (previousId !== recipe.id) mode = recipe.id === HOME_RECIPE ? 'spoons' : 'weight';
 }
 invalidVolume = false;
 $('editor').hidden = true;
 interpolationUI.close();
 closeShareLink();
 text('save-result', '');
 render();
}

function resetSubstitutions(){saltChoice='kcl';baseChoice=defaultBaseChoice(recipe);glucoseChoice=recipe.ingredients.find(r=>GLUCOSE_INGREDIENTS.includes(r.id))?.id||null;}
function activeRecipe(){
 let active=recipe;
 try{
  if(baseChoice&&Object.hasOwn(baseChoices(recipe),baseChoice))active=withBase(active,baseChoice);
  if(glucoseChoice&&recipe.ingredients.some(r=>GLUCOSE_INGREDIENTS.includes(r.id)))active=withGlucose(active,glucoseChoice);
  if(saltChoice==='losalt')active=withLoSalt(active);
  return active;
 }catch(error){
  return {...recipe,calculationError:error.message};
 }
}
function saltAvailableFor(r){return r.compositionMode!=='published'&&r.ingredients.some(x=>x.id==='kcl'&&x.amount>0)&&r.ingredients.some(x=>x.id==='nacl')&&!r.ingredients.some(x=>['losalt','losaltLabel'].includes(x.id));}
function shareableCustom(r){const keys=['id','name','version','description','ingredients','spoons','method','storage','basis','warning','sources','compositionMode','volumeBasis','published','carbohydrateGL','category','carbohydrateForm','osmotic','interpolation'];const out={};for(const key of keys)if(r[key]!==undefined)out[key]=structuredClone(r[key]);out.id='shared-recipe';out.name=r.name.replace(/(?: - custom recipe| · shared)+$/i,'').slice(0,91)+' · shared';out.version=String(r.version||'1');out.sources=out.sources||[];return validateRecipe(out);}
function currentShareState(){return recipe.local||recipe.shared?{custom:shareableCustom(activeRecipe()),v:volume,m:mode,b:null,g:null,s:'kcl',pv:pack.version}:{r:recipe.id,v:volume,m:mode,b:baseChoice,g:glucoseChoice,s:saltChoice,pv:pack.version};}
function syncUrl(){if(!booted||!recipe||invalidVolume)return;const url=new URL(location.href);url.hash=`s=${encodeShareState(currentShareState())}`;history.replaceState(null,'',url);}
function openSharedLink() {
 const token = new URLSearchParams(location.hash.slice(1)).get('s');
 if (!token) return false;
 try {
  if (applySharedState(decodeShareState(token))) return true;
 } catch {}
 text('link-notice', 'This recipe link could not be opened. Choose a recipe below.');
 $('link-notice').hidden = false;
 return false;
}
function applySharedState(state){
 if(!state)return false;
 if(state.custom){
  const canonical = JSON.stringify(shareableCustom(state.custom));
  const savedRecipe = local.find(row => JSON.stringify(shareableCustom(row)) === canonical);
  if (savedRecipe) recipe = savedRecipe;
  else {
   sharedRecipe = {...structuredClone(state.custom),id:'shared-recipe',shared:true,local:false};
   recipe = sharedRecipe;
  }
 }else{recipe=sourceRecipes().find(r=>r.id===state.r);if(!recipe)return false;}
 volume=state.v;mode=state.m;baseChoice=Object.hasOwn(baseChoices(recipe),state.b)?state.b:defaultBaseChoice(recipe);glucoseChoice=recipe.ingredients.some(r=>GLUCOSE_INGREDIENTS.includes(r.id))&&GLUCOSE_INGREDIENTS.includes(state.g)?state.g:recipe.ingredients.find(r=>GLUCOSE_INGREDIENTS.includes(r.id))?.id||null;saltChoice=state.s==='losalt'&&saltAvailableFor(recipe)?'losalt':'kcl';
 populateRecipes(recipe.id,false);return true;
}
function amountText(amount,def){if(def.unit==='tablets')return `${format(amount,3)} tablet${amount===1?'':'s'}`;return `${format(amount,3)} ${def.unit}`;}
function renderProfile(values,calc){$('profile').replaceChildren();const items=[recipe.category||'Custom recipe'];if(calc?.hasWhey)items.push('Potassium not established',format(calc.proteinGL,2)+' g/L protein');else if(values.potassium!==undefined)items.push(values.potassium?`K ${format(values.potassium,0)} mmol/L`:'Potassium-free');if(recipe.carbohydrateForm)items.push(recipe.carbohydrateForm);for(const value of items)$('profile').append(node('span',value));}
function renderPrint(active, values, rows, osm, blocked) {
 text('print-title', displayName(recipe));
 text('print-volume', blocked ? '' : `${format(volume, 3)} mL · ${volumeLabel()}`);
 text('print-version', `Recipe ${recipe.version} · pack ${pack.version}`);
 text('print-warning', blocked || $('recipe-warning').textContent);
 $('print-recipe').hidden = !!blocked;
 $('print-analysis').hidden = !!blocked;
 $('print-ingredients').replaceChildren();
 for (const row of rows) {
  const tr = node('tr');
  const measurement = spoonFor(active, row);
  const amount = measurement ? spoonText(measurement) + ' · ' + amountText(row.amount, INGREDIENTS[row.id]) : amountText(row.amount, INGREDIENTS[row.id]);
  tr.append(node('th', INGREDIENTS[row.id].name), node('td', amount));
  $('print-ingredients').append(tr);
 }
 text('print-water', recipe.volumeBasis === 'ready' ? 'Ready to use. Do not dilute.' : `${volumeLabel()}: ${format(volume, 3)} mL`);
 $('print-composition').replaceChildren();
 for (const key of SPECIES) {
  if (values[key] === undefined || (!values[key] && !['potassium','bicarbonate'].includes(key))) continue;
  const box = node('div');
  const partial=active.ingredients.some(x=>x.id==='wheyIsolate'&&x.amount>0)&&!['sodium','calcium'].includes(key);
  box.append(node('span', key[0].toUpperCase() + key.slice(1)), node('strong', partial?(values[key]?`≥ ${format(values[key],2)} mmol/L`:'Unknown'):`${format(values[key],0)} mmol/L`));
  $('print-composition').append(box);
 }
 if(active.ingredients.some(x=>x.id==='wheyIsolate'&&x.amount>0)){const c=calculate(active);const box=node('div');box.append(node('span','Protein'),node('strong',format(c.proteinGL,2)+' g/L'));$('print-composition').append(box);}
 if (osm) {
  const box = node('div');
  box.append(node('span', osm.kind), node('strong', `${format(osm.value,0)} ${osm.unit}`));
  $('print-composition').append(box);
 }
 text('print-method', [$('sachet-note').textContent, $('method').textContent, $('sipping').hidden ? '' : 'Take small, frequent sips.', ...(active.variantNotes || [])].filter(Boolean).join(' '));
 text('print-storage', $('storage').textContent);
 text('print-source', recipe.sources.map(source => source.title).join(' · '));
 text('print-generated', `ORS Recipes ${APP_VERSION} · ${new Date().toLocaleDateString('en-GB')}`);
}

function wholeUnit() {
 if (recipe.waterPerSachet) return {size: recipe.waterPerSachet, name: 'sachet', plural: 'sachets'};
 if (recipe.wholeUnit) return {size: recipe.wholeUnit.volumePerUnit, name: recipe.wholeUnit.singular, plural: recipe.wholeUnit.plural};
 return null;
}

function volumeProblem() {
 if (invalidVolume) return 'Enter a volume from 50 to 5,000 mL to see the recipe.';
 const unit = wholeUnit();
 if (unit && !Number.isInteger(volume / unit.size)) {
  return `Use whole ${unit.plural}. Enter a multiple of ${format(unit.size, 3)} mL.`;
 }
 return '';
}

function volumeLabel() {
 if (recipe.volumeBasis === 'ready') return 'Ready-to-use volume';
 if (recipe.volumeBasis === 'final' || recipe.local) return 'Final solution volume';
 return 'Water to add';
}

function spoonFor(active, row) {
 // Only expose spoon quantities at the source's 1 L batch size.
 return mode === 'spoons' && volume === 1000 ? spoonMeasure(active, row, volume) : null;
}

function spoonText({count, size, heaped}) {
 if (size === 5 && !heaped) {
  const quantity = count === 0.5 ? '½' : format(count);
  return `${quantity} level ${count <= 1 ? 'teaspoon' : 'teaspoons'}`;
 }
 return `${format(count)} × ${format(size)} mL ${heaped ? 'heaped' : 'level'} spoon${count === 1 ? '' : 's'}`;
}

function renderVolume(keepInput) {
 const home = recipe.id === HOME_RECIPE;
 const unit = wholeUnit();
 const step = unit?.size || 50;
 const min = Math.ceil(50 / step) * step;
 const max = Math.floor(5000 / step) * step;
 const compatible = value => Math.min(max, Math.max(min, Math.round(value / step) * step));
 const blocked = volumeProblem();
 const correction = !invalidVolume && !!blocked;
 text('volume-label', volumeLabel());
 $('volume-label').parentElement?.classList.toggle('fixed-batch', home);
 $('fixed-volume').hidden = !home;
 $('variable-volume').hidden = home;
 if (!keepInput && !invalidVolume) $('volume').value = volume;
 text('selected-volume', invalidVolume ? '' : `${format(volume,3)} mL`);
 text('volume-error', blocked);
 $('volume-error').hidden = !blocked;
 if (blocked) $('volume').setAttribute('aria-invalid', 'true');
 else $('volume').removeAttribute('aria-invalid');
 $('fix-volume').hidden = !correction;
 if (correction) {
  const next = compatible(volume);
  text('fix-volume', `Use ${format(next, 3)} mL`);
  $('fix-volume').onclick = () => setVolume(next);
 }
 const slider = $('slider');
 slider.min = min;
 slider.max = max;
 slider.step = step;
 slider.value = compatible(volume);
 slider.setAttribute('aria-label', `Adjust volume in ${step} mL steps`);
 text('volume-range', `${format(min,3)} to ${format(max,3)} mL in ${format(step,3)} mL steps`);
 for (const [id, direction] of [['minus', -1], ['plus', 1]]) {
  const next = unit
   ? (direction < 0 ? Math.ceil(volume / step) - 1 : Math.floor(volume / step) + 1) * step
   : Math.max(50, Math.min(5000, volume + direction * step));
  const button = $(id);
  button.disabled = next < 50 || next > 5000 || next === volume;
  button.setAttribute('aria-label', `${direction < 0 ? 'Decrease' : 'Increase'} volume by ${step} mL`);
  button.onclick = () => setVolume(next);
 }
 const common = step === 200 ? [200, 400, 1000, 2000] : [250, 500, 1000, 2000];
 [...document.querySelectorAll('[data-volume]')].forEach((button, index) => {
  const amount = unit ? compatible(common[index]) : common[index];
  button.dataset.volume = amount;
  button.textContent = amount >= 1000 && amount % 1000 === 0 ? `${amount / 1000} L` : `${format(amount,3)} mL`;
  button.setAttribute('aria-pressed', !invalidVolume && amount === volume);
 });
 return blocked;
}

function saveChecklist() {
 if (!batchKey) return;
 const value = {
  version: 1, key: batchKey, water: $('water-check').checked,
  product: productChecked, prep: prep.snapshot()
 };
 const saved = save(CHECKLIST_KEY, value);
 $('checklist-storage-error').hidden = saved;
 if (saved) savedChecklist = value;
}

function updateBatchKey(active) {
 const next = JSON.stringify([active.id,active.version,volume,active.ingredients,active.waterPerSachet]);
 if (next === batchKey) return null;
 batchKey = next;
 const saved = savedChecklist?.version === 1 && savedChecklist.key === next ? savedChecklist : null;
 $('water-check').checked = saved?.water === true;
 productChecked = saved?.product === true;
 return saved?.prep || null;
}

function renderIngredient(row, active, whole) {
 const definition = INGREDIENTS[row.id];
 const item = node('div', undefined, 'ingredient');
 const name = node('div', definition.name, 'ingredient-name');
 const amount = node('div', undefined, 'ingredient-amount');
 const spoon = spoonFor(active, row);
 if (spoon) {
  amount.append(node('span', spoonText(spoon)));
  if (active.id !== HOME_RECIPE) amount.append(node('small', `${format(row.amount,3)} g`));
 } else {
  amount.append(node('span', amountText(row.amount, definition)));
  if (mode === 'spoons' && definition.unit === 'g') amount.append(node('small', 'Use scales'));
  if (definition.unit === 'drops' && !Number.isInteger(row.amount)) amount.append(node('small', 'Fractional drops cannot be measured reliably'));
 }
 item.append(name, amount);
 if (whole) addProductCheck(item, definition.name);
 $('ingredients').append(item);
}

function addProductCheck(item, name) {
 const checkbox = node('input');
 checkbox.type = 'checkbox';
 checkbox.checked = productChecked;
 checkbox.setAttribute('aria-label', `Added ${name}`);
 checkbox.onchange = () => { productChecked = checkbox.checked; saveChecklist(); };
 item.classList.add('prep-line', 'checkable');
 item.prepend(checkbox);
 item.onclick = event => { if (event.target !== checkbox) checkbox.click(); };
}

function renderBaseImpact(active, totalSodium, option) {
 const impact = $('base-impact');
 impact.hidden = !option;
 if (!option) return;
 const baseRows = active.ingredients.filter(row => BASE_INGREDIENTS.includes(row.id));
 const saltRows = active.ingredients.filter(row => row.id === 'nacl');
 const sodium = rows => format(calculate({ingredients:rows}).values.sodium, 2);
 const parts = [`The base adds ${sodium(baseRows)} mmol/L of sodium.`];
 if (saltRows.length) parts.push(`Table salt adds ${sodium(saltRows)} mmol/L.`);
 parts.push(`Total sodium is ${format(totalSodium,2)} mmol/L.`);
 parts.push(option.exact
  ? 'Matching potential alkali preserves the sodium from the base.'
  : 'This choice uses a published amount, so total sodium can change.');
 text('base-impact', parts.join(' '));
}

function render({keepVolumeInput = false} = {}){
 const active=activeRecipe(),ready=recipe.volumeBasis==='ready',published=recipe.compositionMode==='published'?recipe.published:null;
 const options=baseChoices(recipe),baseAvailable=Object.keys(options).length>0,product=wholeSachetReference(recipe);
 const companion=recipe.referenceId||rawPowderModel(recipe)?.id;
 const viewButton=$('recipe-view');
 viewButton.hidden=!companion;
 viewButton.textContent=recipe.referenceId?'View commercial sachets':'Model from raw powders';
 viewButton.onclick=companion?()=>populateRecipes(companion):null;
 const changedBase=baseChoice&&baseChoice!==defaultBaseChoice(recipe)&&!active.calculationError;
 const substitutionError=active.calculationError;
 text('substitution-result',substitutionError?substitutionError+' Original formula shown.':'');$('substitution-result').hidden=!substitutionError;
 const glucoseAvailable=!product&&recipe.ingredients.some(r=>GLUCOSE_INGREDIENTS.includes(r.id));
 const saltAvailable=saltAvailableFor(recipe);
 $('base-option').hidden=!baseAvailable;$('glucose-option').hidden=!glucoseAvailable;$('salt-option').hidden=!saltAvailable;$('substitutions').hidden=!baseAvailable&&!glucoseAvailable&&!saltAvailable;
 if(baseAvailable){$('base-choice').replaceChildren();for(const [key,option]of Object.entries(options)){const item=node('option',option.label);item.value=key;$('base-choice').append(item);}$('base-choice').value=baseChoice;}
 if(glucoseAvailable)$('glucose-choice').value=glucoseChoice;if(saltAvailable)$('salt-choice').value=saltChoice;
 text('salt-note',saltChoice==='losalt'?'LoSalt Original label values: sodium 133 mg/g and potassium 346 mg/g. The separate table-salt mass is reduced automatically.':'LoSalt is available where the formula contains both table salt and potassium chloride.');
 const home = recipe.id === HOME_RECIPE;
 const hasSubstitutions = baseAvailable || glucoseAvailable || saltAvailable;
 $('ingredient-options').hidden = !hasSubstitutions;
 text('start-editor', recipe.local ? 'Edit custom recipe' : recipe.shared ? 'Save a copy on this device' : 'Create custom recipe');
 $('start-editor').hidden = product || ready || !!recipe.wholeUnit || !!substitutionError;
 $('description').hidden = home;
 text('description', recipe.id === 'who' ? 'WHO formulation reference. For sachets, use the water amount on the packet.' : recipe.description || 'Custom calculation');
 text('current-name', displayName(recipe));
 recipeSourceUI.update(recipe,{modified:!substitutionError&&(!!changedBase||saltChoice==='losalt'||active.ingredients!==recipe.ingredients&&JSON.stringify(active.ingredients)!==JSON.stringify(recipe.ingredients))});
 const volumeError = renderVolume(keepVolumeInput);
 const printBlock = volumeError || (substitutionError ? 'Choose another ingredient option before using this recipe.' : '');
 $('mix-content').hidden = !!printBlock;
 for (const id of ['share', 'print', 'export']) $(id).disabled = !!printBlock;
 $('weight').setAttribute('aria-pressed',mode==='weight');
 $('spoons').setAttribute('aria-pressed',mode==='spoons');
 $('measurement-toggle').hidden = !active.spoons && mode !== 'spoons' || ready || product || !!recipe.wholeUnit;
 const spoonBlocked = mode === 'spoons' && volume !== 1000;
 text('spoon-note', spoonBlocked ? 'Spoon measures are available for the 1 L recipe. Use a scale for this batch.' : 'Spoon measures are unavailable for some ingredient options. Use a scale for rows marked “Use scales”.');
 $('spoon-note').hidden = mode !== 'spoons' || (!spoonBlocked && !!active.spoons) || $('measurement-toggle').hidden;
 text('water-label', ready ? 'Ready-to-use product' : recipe.volumeBasis === 'final' || recipe.local ? 'Make up to this volume' : 'Safe drinking water');
 text('water', home ? '1 L' : `${format(volume,3)} mL`);
 $('water-check-row').hidden = ready;
 $('water-check').disabled = !!printBlock;
 $('water-check').setAttribute('aria-label', recipe.volumeBasis === 'final' || recipe.local ? 'Final volume reached' : 'Water measured');
 text('measurement-note', ready ? 'Use this product without dilution.' : mode === 'spoons' ? 'Spoon quantities are provided only for the source’s 1 L batch.' : 'Weights are scaled from the selected formula and chemical forms.');
 const restoredPrep = updateBatchKey(active);
 $('ingredients').replaceChildren();
 const unit = wholeUnit();
 const count = unit ? volume / unit.size : 0;
 const rows = product || substitutionError ? [] : scaleRows(active, volume);
 if (product && !printBlock) {
  const item = node('div', undefined, 'ingredient');
  item.append(node('div', displayName(recipe), 'ingredient-name'), node('strong', `${format(count)} whole ${count===1?unit.name:unit.plural}`, 'ingredient-amount'));
  addProductCheck(item, recipe.name + ' sachets');
  $('ingredients').append(item);
 }
 if (!printBlock) for (const row of rows) renderIngredient(row, active, !!recipe.wholeUnit);
 prep.render(active, rows, volume, {single: home, saved: restoredPrep});
 saveChecklist();
 $('tube-options').hidden = home;
 text('ingredients-heading', ready ? 'Product' : 'Ingredients');
 const calc=calculate(active),values=published||calc.values,useLoSalt=saltChoice==='losalt'&&!substitutionError;renderProfile(values,calc);
 renderBaseImpact(active, calc.values.sodium, changedBase ? options[baseChoice] : null);
 text('composition-kind',recipe.referenceId?'Calculated raw-powder model · nominal product targets':published?'Commercial product reference · not calculated from raw powders':calc.unknown.length?'Known-ingredient subtotal':'Calculated from shown ingredients');
 const names={sodium:'Sodium · Na⁺',potassium:'Potassium · K⁺',chloride:'Chloride · Cl⁻',glucose:'Glucose',sucrose:'Sucrose',citrate:'Citrate',bicarbonate:'Bicarbonate',carbonate:'Carbonate',calcium:'Calcium · Ca²⁺',magnesium:'Magnesium · Mg²⁺',lactate:'Lactate',zinc:'Zinc · Zn²⁺'},optional=['sucrose','carbonate','calcium','magnesium','lactate','zinc'];
 $('concentrations').replaceChildren();for(const key of SPECIES){if(optional.includes(key)&&(!published&&!values[key]||published&&values[key]===undefined)&&!calc.unknownSpecies.includes(key))continue;const row=node('div'),partial=!published&&calc.unknownSpecies.includes(key),known=values[key]!==undefined&&!partial,dd=node('dd',partial?(values[key]?`≥ ${format(values[key],2)}`:'Unknown'):known?format(values[key],0):'—');if(known){dd.title=`${format(values[key],4)} mmol/L before rounding`;dd.setAttribute('aria-label',`${format(values[key],4)} mmol per litre; displayed rounded`);}else dd.title='Not established for this product';row.append(node('dt',names[key]),dd);$('concentrations').append(row);}
 let osm=recipe.osmotic;if(recipe.osmoticAppliesToBase&&baseChoice!==recipe.osmoticAppliesToBase)osm=null;if(useLoSalt||changedBase)osm=null;if(!osm&&!published&&calc.osmolarity!==null)osm={value:calc.osmolarity,unit:'mOsm/L',kind:'Calculated ideal osmolarity'};text('osm-label',osm?.kind||'Osmotic value');text('osmolarity',osm?`${osm.kind.startsWith('Calculated')?'≈ ':''}${format(osm.value,0)}`:'Not verified');text('osm-unit',osm?.unit||'No sourced value');
 $('alkali-summary').hidden=!!published;
 text('alkali-summary',`Potential alkali from sodium citrate and bicarbonate: ${format(calc.alkali,3)} mEq/L${calc.unknown.length?' (known subtotal)':''}. Not solution pH.`);
 const showDelta=!published&&(!!recipe.referenceTargets||active.substituted)&&!substitutionError;
 $('balance-delta').hidden=!showDelta;
 const referenceDelta=recipe.referenceTargets?Object.fromEntries(Object.entries(recipe.referenceTargets).map(([key,target])=>[key,(key==='alkali'?calc.alkali:values[key])-target])):null;
 const changes=showDelta?Object.entries(referenceDelta||compositionDelta(recipe,active)).filter(([,value])=>Math.abs(value)>1e-6):[];
 const deltaText=changes.map(([key,value])=>`${names[key]||'Potential alkali'} ${value>0?'+':''}${format(value,4)} ${key==='alkali'?'mEq/L':'mmol/L'}`).join('; ');
 const targetsChanged=changes.some(([key])=>['sodium','potassium','chloride','alkali'].includes(key)||(referenceDelta&&key==='glucose'));
 text('balance-delta',showDelta?`${referenceDelta?'Compared with nominal product targets':'Compared with original'}: ${targetsChanged?'electrolyte or alkali targets changed.':referenceDelta?'modelled Na, K, Cl, glucose and potential alkali match.':'modelled Na, K, Cl and potential alkali unchanged.'}${deltaText?' Differences: '+deltaText+'.':''}`:'');
 text('ratio',!calc.hasWhey&&values.sodium&&values.glucose?`${format(values.sodium/values.glucose,2)}:1`:'—');
 $('unknowns').hidden=!!published||!calc.unknown.length;text('unknowns',`Unmodelled contributions: ${calc.unknown.join(', ')}. Displayed electrolyte amounts may underestimate the totals.`);
 text('carbohydrate',calc.hasWhey?`Protein: ${format(calc.proteinGL,2)} g/L · ${format(calc.proteinGL*volume/1000,2)} g/batch. Added glucose ${format(calc.values.glucose*180.156/1000,2)} g/L; whey carbohydrate ${format(calc.wheyCarbohydrateGL,2)} g/L.`:recipe.carbohydrateGL===undefined?'':`${recipe.carbohydrateForm||'Carbohydrate'}: ${format(recipe.carbohydrateGL,1)} g/L · ${format(recipe.carbohydrateGL*volume/1000,1)} g in this batch.`);$('carbohydrate').hidden=!calc.hasWhey&&recipe.carbohydrateGL===undefined;
 text('basis',(recipe.basis||'Nominal calculation from the entered grams per litre and selected chemical forms.')+(active.variantNotes?.length?' '+active.variantNotes.join(' '):'')+' Unrounded composition (mmol/L): '+Object.entries(values).filter(([key])=>SPECIES.includes(key)).map(([key,value])=>key+' '+(calc.unknownSpecies.includes(key)?(value?'≥ '+format(value,4):'unknown'):format(value,4))).join('; ')+'.');
 text('totals', printBlock ? 'Choose a valid batch volume to see the batch totals.' : `${published?'Reference':'Calculated'} amount in this batch. Sodium ${format((values.sodium||0)*volume/1000,1)} mmol. Potassium ${calc.hasWhey?'not established':format((values.potassium||0)*volume/1000,1)+' mmol'}.`);
 const powderNote = rows.some(row => INGREDIENTS[row.id].unit === 'g' && row.amount > 0 && row.amount < 0.05)
  ? ' This batch includes less than 50 mg of an ingredient. Use a suitable milligram scale.'
  : rows.some(row => INGREDIENTS[row.id].unit === 'g' && row.amount > 0 && row.amount < 1)
   ? ' This batch includes quantities below 1 g. Use a scale that can measure them accurately.' : '';
 text('method', recipe.referenceId ? '' : recipe.id === 'st-marks'
  ? 'Dissolve all the ingredients in the amount of cold drinking water shown above.'
  : product ? 'Mix the whole sachets in the amount of safe drinking water shown above. ' + (recipe.id === 'dioralyte-relief' ? 'Stir until milky.' : 'Stir until dissolved.')
  : recipe.method || 'Calculation only.');
 text('storage', recipe.storage || '');
 $('method-section').hidden = !!recipe.referenceId && !recipe.storage;
 $('sipping').hidden = !home && !['dioralyte','dioralyte-relief'].includes(recipe.id);
 const warning = recipe.id === 'who'
  ? 'These quantities describe the WHO powder formulation, which contains potassium. If you have a sachet, follow its packet directions.'
  : recipe.warning || 'Have this custom recipe checked before use.';
 text('recipe-warning', warning +
  (!home && !ready && !product && !recipe.wholeUnit && !recipe.referenceId ? ' Start with safe drinking water.' : '') +
  (useLoSalt ? ' LoSalt adds potassium and uses rounded label values.' : '') +
  (changedBase ? ' A calculated substitution may change how the solution should be used or stored.' : '') + powderNote);
 const unitNote = unit && !printBlock ? `${format(count)} whole ${count===1?unit.name:unit.plural} for ${format(volume,3)} mL water.` : '';
 text('sachet-note',unitNote);$('sachet-note').hidden=!unitNote;text('version',`Recipe ${recipe.version} · pack ${pack.version} · legacy sources reviewed ${pack.reviewed}`);$('sources').replaceChildren();for(const source of recipe.sources){const li=node('li'),a=node('a',source.title);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';li.append(a);$('sources').append(li);}text('changes',Array.isArray(pack.changelog)?pack.changelog.filter(x=>typeof x==='string').join(' '):'');text('local-history',recipe.local?`Saved on this device · revision ${recipe.version} · ${recipe.savedAt}. ${recipe.history?.length||0} previous revision(s) retained.`:recipe.shared?'Opened from a link. Save a copy to keep it on this device.':'Create or edit a recipe and save it in this browser. Export or share it to move it to another device.');
 canMix = !printBlock && !ready;
 renderPrint(active,values,rows,osm,printBlock);
 renderMixActions();
 syncUrl();
}
function setVolume(value, keepVolumeInput = false) {
 closeShareLink();
 invalidVolume = !validVolume(value);
 if (!invalidVolume) volume = value;
 render({keepVolumeInput});
}

$('volume').addEventListener('input', () => setVolume($('volume').valueAsNumber, true));
$('volume').addEventListener('keydown', event => {
 if (event.key === 'Enter' && !volumeProblem()) $('fine-volume').querySelector?.('summary')?.focus();
});
$('slider').addEventListener('input', event => setVolume(Number(event.target.value)));
for (const button of document.querySelectorAll('[data-volume]')) button.onclick = () => setVolume(Number(button.dataset.volume));
for (const [id,value] of [['weight','weight'],['spoons','spoons']]) $(id).onclick = () => {closeShareLink();mode=value;render();};
$('salt-choice').onchange=()=>{closeShareLink();saltChoice=$('salt-choice').value;render();};
$('base-choice').onchange=()=>{closeShareLink();baseChoice=$('base-choice').value;render();};
$('glucose-choice').onchange=()=>{closeShareLink();glucoseChoice=$('glucose-choice').value;render();};
$('recipe').onchange = () => {
 $('link-notice').hidden = true;
 selectRecipe(allRecipes().find(row => row.id === $('recipe').value));
};
window.addEventListener('hashchange', () => {
 $('link-notice').hidden = true;
 if (!openSharedLink()) populateRecipes();
});
$('jump-editor').onclick = () => {
 $('editor-panel').open = true;
 $('editor-panel').querySelector('summary').focus();
};

function canRecordMix() {
 return canMix && (recipe.id === HOME_RECIPE ||
  (recipe.id === 'st-marks' && baseChoice === recipe.defaultBase && glucoseChoice === 'glucose0'));
}

function renderMixActions() {
 const recordable = canRecordMix();
 const hasRecord = recordable && mixed?.key === batchKey && Number.isFinite(mixed.mixedAt);
 $('mark-mixed').hidden = !recordable || hasRecord;
 $('mixed-record').hidden = !hasRecord;
 const discard = hasRecord ? mixed.mixedAt + 24 * 60 * 60 * 1000 : null;
 const date = discard && new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'}).format(discard);
 const useBy = !hasRecord ? '' : Date.now() >= discard
  ? `Discard this batch. The limit was ${date}.` : `Discard by ${date}.`;
 if ($('use-by').textContent !== useBy) text('use-by',useBy);
 text('print-use-by', useBy);
 $('wake-screen').hidden = !navigator.wakeLock;
 $('wake-screen').disabled = !canMix;
 updateWakeLock();
}

$('mark-mixed').onclick = () => {
 if (!canRecordMix()) return;
 mixed = {key:batchKey, mixedAt:Date.now()};
 save(MIX_KEY,mixed);
 renderMixActions();
 $('undo-mixed').focus?.();
};
$('undo-mixed').onclick = () => {
 mixed = null;
 save(MIX_KEY,null);
 renderMixActions();
 $('mark-mixed').focus?.();
};
window.setInterval?.(() => { if (recipe && mixed) renderMixActions(); }, 30_000);

async function updateWakeLock() {
 if (!navigator.wakeLock) return;
 const wantsLock = canMix && wakeEnabled === true && document.visibilityState === 'visible';
 if (!wantsLock) {
  if (wakeLock) await wakeLock.release().catch(() => {});
  return;
 }
 if (wakeLock || wakePending) return;
 wakePending = true;
 try {
  const lock = await navigator.wakeLock.request('screen');
  wakeLock = lock;
  lock.addEventListener('release', () => {
   if (wakeLock !== lock) return;
   wakeLock = null;
   $('wake-screen').setAttribute('aria-pressed','false');
   text('wake-status','');
  });
  if (!canMix || !wakeEnabled || document.visibilityState !== 'visible') {
   await lock.release();
   return;
  }
  $('wake-screen').setAttribute('aria-pressed','true');
  text('wake-status','');
 } catch {
  wakeEnabled = false;
  text('wake-status','This browser could not keep the screen awake.');
 } finally {
  wakePending = false;
 }
}

$('wake-screen').onclick = () => {
 wakeEnabled = !(wakeLock || wakePending);
 updateWakeLock();
};
$('mix-content').addEventListener('change', event => {
 if (canMix && wakeEnabled === null && event.target.type === 'checkbox' && event.target.checked) {
  wakeEnabled = true;
  updateWakeLock();
 }
});
document.addEventListener?.('visibilitychange', updateWakeLock);

const interpolationUI=mountInterpolation({container:$('editor-panel'),getRecipes:()=>allRecipes().filter(r=>!r.referenceId||!sourceRecipes().some(s=>s.id===r.referenceId)),getSelected:()=>recipe,model:{calculate,rawPowderModel,INGREDIENTS,validateRecipe},onSave:generated=>{
 const r={...generated,id:`local-${crypto.randomUUID()}`,name:customName(generated.name),version:'1',local:true,savedAt:new Date().toISOString().slice(0,10),group:'Custom recipes · this device',history:[]};
 validateRecipe(r);const next=[...local,r];if(!save(LOCAL_KEY,next))throw Error('Could not save to this device.');local=next;populateRecipes(r.id);text('save-result','Experimental calculated recipe saved on this device.');$('start-editor').focus?.();
}});

const wheyDefaults={name:'Whey ORS – Rud 2024 adaptation',volume:250,protein:45,basis:'sold',purity:90,moisture:6,na:200,ca:450,carb:2.3,glucose:32,'target-na':40};
for(const [key,value] of Object.entries(wheyDefaults))$('whey-'+key).value=String(value);
function wheyInput(){
 const n=key=>{const v=$('whey-'+key).value;return v.trim()===''?NaN:Number(v);};
 const dry=$('whey-basis').value==='dry';$('whey-moisture-row').hidden=!dry;
 const purity=n('purity'),moisture=n('moisture'),batch=n('volume');
 if(!validVolume(batch))throw Error('Volume must be 50–5000 mL.');
 if(!Number.isFinite(purity)||purity<=0||purity>100||dry&&(!Number.isFinite(moisture)||moisture<0||moisture>=100))throw Error('Check protein purity and moisture.');
 const generated=makeWheyRecipe({name:$('whey-name').value,proteinGL:n('protein'),proteinPercent:dry?purity*(1-moisture/100):purity,sodiumMg100:n('na'),calciumMg100:n('ca'),carbohydrateG100:n('carb'),glucoseGL:n('glucose'),sodiumMM:n('target-na')});
 return {generated,batch};
}
function previewWhey(){
 try{
  const {generated,batch}=wheyInput(),c=calculate(generated),w=generated.ingredients[0],rows=scaleRows(generated,batch);
  const intrinsic=w.amount*w.wpi.sodiumMg100/100/22.98976928;
  text('whey-preview',[
   format(batch,3)+' mL final volume',
   'Whey protein isolate: '+format(rows[0].amount,3)+' g',
   'Anhydrous glucose: '+format(rows[1].amount,3)+' g',
   'Table salt: '+format(rows[2].amount,3)+' g',
   '',
   'Protein: '+format(c.proteinGL,2)+' g/L (as-sold purity '+format(w.wpi.proteinPercent,2)+'%)',
   'Sodium: '+format(c.values.sodium,2)+' mmol/L (intrinsic '+format(intrinsic,2)+', added '+format(c.values.sodium-intrinsic,2)+')',
   'Calcium: '+format(c.values.calcium,2)+' mmol/L',
   'Other minerals and osmolality not established.'
  ].join('\n'));
  $('whey-error').hidden=true;$('whey-save').disabled=!booted;
 }catch(e){text('whey-preview','');text('whey-error',e.message);$('whey-error').hidden=false;$('whey-save').disabled=true;}
}
$('whey-form').addEventListener('input',previewWhey);
$('whey-form').addEventListener('change',e=>{if(e?.target?.id==='whey-basis')$('whey-purity').value=e.target.value==='dry'?'92':'90';previewWhey();});
$('whey-panel').addEventListener('toggle',previewWhey);
$('whey-form').onsubmit=e=>{
 e.preventDefault();
 try{
  const {generated,batch}=wheyInput();
  const r={...generated,id:`local-${crypto.randomUUID()}`,name:customName(generated.name),version:'1',local:true,savedAt:new Date().toISOString().slice(0,10),group:'Custom recipes · this device',history:[]};
  validateRecipe(r);const next=[...local,r];if(!save(LOCAL_KEY,next))throw Error('Could not save to this device.');
  local=next;volume=batch;populateRecipes(r.id);$('whey-panel').open=false;text('save-result','Whey recipe saved on this device.');$('start-editor').focus?.();
 }catch(e){text('whey-error',e.message);$('whey-error').hidden=false;}
};
function renderEditor(){$('editor-rows').replaceChildren();draft.forEach((row,index)=>{const div=node('div',undefined,'editor-row'),line=node('div',undefined,'editor-line'),label=node('label',`${INGREDIENTS[row.id].name} (${INGREDIENTS[row.id].unit}/L)`);label.htmlFor=`amount-${index}`;const input=node('input');input.id=`amount-${index}`;input.type='number';input.min='0';input.max='1000';input.step='any';input.required=true;input.value=row.amount;input.oninput=()=>row.amount=input.valueAsNumber;const remove=node('button','×');remove.type='button';remove.setAttribute('aria-label',`Remove ${INGREDIENTS[row.id].name}`);remove.onclick=()=>{draft.splice(index,1);renderEditor();};line.append(label,input,remove);div.append(line);if(row.id==='losalt'){const ratios=node('div',undefined,'salt-ratios');for(const [key,labelText]of [['naclPercent','NaCl %'],['kclPercent','KCl %']]){const ratioLabel=node('label',labelText),field=node('input');field.type='number';field.min='0';field.max='100';field.step='any';field.required=true;field.value=row[key]??'';field.oninput=()=>row[key]=field.valueAsNumber;ratioLabel.append(field);ratios.append(ratioLabel);}div.append(ratios);}div.append(node('p',INGREDIENTS[row.id].note||'Check identity and purity.','small muted'));$('editor-rows').append(div);});$('add-ingredient').replaceChildren();for(const [id,def]of Object.entries(INGREDIENTS)){if(id==='wheyIsolate'||draft.some(r=>r.id===id)||id.startsWith('product')||['reliefCitrate','pedialyte','clinova'].includes(id))continue;const option=node('option',def.name);option.value=id;$('add-ingredient').append(option);}$('add-row').disabled=!$('add-ingredient').options.length;}
function customName(value){const suffix=' - custom recipe',name=value.trim();return name.toLowerCase().endsWith(suffix)?name:name.slice(0,100-suffix.length)+suffix;}
$('start-editor').onclick=()=>{interpolationUI.close();editingId=recipe.local?recipe.id:null;draft=structuredClone(activeRecipe().ingredients);$('custom-name').value=customName(recipe.name);$('editor').hidden=false;$('editor-error').hidden=true;renderEditor();$('custom-name').focus?.();};$('cancel-editor').onclick=()=>{$('editor').hidden=true;$('start-editor').focus?.();};$('add-row').onclick=()=>{const id=$('add-ingredient').value;if(id){draft.push({id,amount:0});renderEditor();}};$('editor').onsubmit=e=>{e.preventDefault();try{if(!draft.length||draft.every(r=>!r.amount))throw Error('Enter at least one non-zero ingredient.');if(draft.some(r=>r.id.startsWith('product')||['reliefCitrate','pedialyte','clinova'].includes(r.id)))throw Error('Replace product-specification ingredients with confirmed chemical forms before saving.');const previous=local.find(r=>r.id===editingId),r={id:editingId||`local-${crypto.randomUUID()}`,name:customName($('custom-name').value),version:String(Number(previous?.version||0)+1),local:true,savedAt:new Date().toISOString().slice(0,10),category:'Custom recipe',group:'Custom recipes · this device',carbohydrateForm:'Entered ingredients',volumeBasis:'final',compositionMode:'calculated',ingredients:structuredClone(draft),sources:structuredClone(recipe.sources),history:previous?[...(previous.history||[]),{version:previous.version,ingredients:previous.ingredients,savedAt:previous.savedAt}].slice(-20):[]};if(draft.some(x=>x.id==='wheyIsolate')){r.warning=recipe.warning||'Experimental whey formulation; contains milk. Not a replacement for prescribed high-sodium ORS.';r.category='Experimental whey formulation';r.basis=(recipe.basis||'')+' Manually edited; original targets may no longer match.';r.description='Manually edited whey formulation.';r.method=recipe.method;}if(recipe.interpolation){r.interpolation={...structuredClone(recipe.interpolation),manuallyEdited:true};r.warning=recipe.warning;r.basis=(recipe.basis||'')+' Manually edited; current ingredient amounts are no longer guaranteed to match the original interpolation.';r.description='Manually edited experimental calculated formulation.';r.method=recipe.method;}validateRecipe(r);const next=[...local.filter(x=>x.id!==r.id),r];if(!save(LOCAL_KEY,next))throw Error('Could not save to this device.');local=next;populateRecipes(r.id);text('save-result','Recipe saved on this device.');$('start-editor').focus?.();}catch(error){text('editor-error',error.message);$('editor-error').hidden=false;}};
$('export').onclick=()=>{if ($('export').disabled) return;const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),appVersion:APP_VERSION,packVersion:pack.version,volumeML:volume,recipe:activeRecipe(),ingredientsAreProductSpecification:wholeSachetReference(recipe)},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download=`${recipe.id}-${volume}ml-v${recipe.version}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
function closeShareLink() {
 $('share-link-panel').hidden = true;
 text('share-status', '');
}

async function copyLink(field) {
 try {
  await navigator.clipboard.writeText(field.value);
  return true;
 } catch {
  field.select?.();
  try {
   return document.execCommand?.('copy') === true;
  } catch {
   return false;
  }
 }
}

$('share').onclick = async () => {
 if ($('share').disabled) return;
 syncUrl();
 const field = $('share-link-field');
 field.value = location.href;
 $('share-link-panel').hidden = false;
 $('send-link').hidden = !navigator.share;
 const copied = await copyLink(field);
 if (!$('share-link-panel').hidden) text('share-status', copied ? 'Recipe link copied.' : 'Select and copy the recipe link below.');
};

$('send-link').onclick = async () => {
 try {
  await navigator.share({title:displayName(recipe), url:$('share-link-field').value});
 } catch (error) {
  if (error.name !== 'AbortError') text('share-status', 'Device sharing was unavailable. You can copy the recipe link below.');
 }
};

$('print').onclick=()=>{if (!$('print').disabled) window.print();};
function showUpdate(){const shell=registration?.waiting,parts=[];if(pendingPack)parts.push(`Recipe pack ${pendingPack.version} available.`);if(shell)parts.push('App update available.');text('update-text',parts.join(' '));$('update-banner').hidden=!parts.length;}
async function checkUpdates(manual=false){if(manual){$('check-updates').disabled=true;text('check-result','Checking…');}try{const next=await fetchPack();networkState='Online · recipes checked';if(compareVersions(next.version,pack.version)>0){pendingPack=next;showUpdate();text('check-result',`Pack ${next.version} is ready to apply.`);}else if(compareVersions(next.version,pack.version)===0&&JSON.stringify(next)!==JSON.stringify(pack))text('check-result','The server changed a recipe without a version bump. Keeping the saved pack.');else text('check-result',compareVersions(next.version,pack.version)<0?'Server pack is older; keeping the newer saved pack.':'You have the latest available recipe pack.');}catch{networkState='Offline / unreachable · saved recipes';text('check-result','Could not check for updates. Your saved recipes remain available.');}finally{updateStatus();$('check-updates').disabled=false;}if(manual&&registration)registration.update().catch(()=>{});}
$('check-updates').onclick=()=>checkUpdates(true);$('apply-update').onclick=async()=>{if(pendingPack){const selected=recipe.id;pack=pendingPack;pendingPack=null;save(PACK_KEY,pack);await cachePack(pack);populateRecipes(selected);}if(registration?.waiting){registration.waiting.postMessage({type:'SKIP_WAITING'});navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});}showUpdate();};async function cachePack(data){try{const cache=await caches.open('ors-validated-recipes');await cache.put(new URL('./data/recipes-v3.json',location.href),new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}}));}catch{}}
window.addEventListener('online',()=>{if(pack)checkUpdates();});window.addEventListener('offline',updateStatus);
const standalone=matchMedia('(display-mode: standalone)');let installDismissed=read(INSTALL_KEY)===true;function updateInstallBar(){$('install-bar').hidden=standalone.matches||navigator.standalone===true||installDismissed;}updateInstallBar();standalone.addEventListener('change',updateInstallBar);window.addEventListener('appinstalled',()=>{installPrompt=null;$('install-bar').hidden=true;});window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;updateInstallBar();});$('dismiss-install').onclick=()=>{installDismissed=true;save(INSTALL_KEY,true);updateInstallBar();};$('install').onclick=async()=>{if(installPrompt){const prompt=installPrompt;installPrompt=null;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted'){$('install-bar').hidden=true;return;}}catch{}}const ua=navigator.userAgent,ios=/iPad|iPhone|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1),mac=/Macintosh/.test(ua);text('install-help',ios?'In Safari: Share → Add to Home Screen → Add.':mac?'In Safari: File → Add to Dock. In Chrome: menu → Cast, save and share → Install page as app.':'In Chrome: menu → Install app or Add to Home screen.');$('install-help').hidden=false;};
async function setupOffline(){if(!('serviceWorker'in navigator)){text('offline-ready','Offline storage unsupported');return;}try{registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});if(registration.waiting)showUpdate();registration.addEventListener('updatefound',()=>{const worker=registration.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)showUpdate();});});await navigator.serviceWorker.ready;const ready=await new Promise(resolve=>{const channel=new MessageChannel(),timer=setTimeout(()=>resolve(false),5000);channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data.ready);};registration.active.postMessage({type:'CHECK_READY'},[channel.port2]);});text('offline-ready',ready?'Ready offline':'Offline save incomplete');if(ready)$('offline-ready').classList.add('ready');text('storage-status',ready?'App and recipe pack are saved locally.':'Offline setup has not confirmed a complete copy.');}catch{text('offline-ready','Offline save failed');text('storage-status','Offline setup needs HTTPS or localhost and available browser storage.');}}
async function boot(){const cached=getCachedPack();try{const fresh=await fetchPack();pack=cached&&compareVersions(cached.version,fresh.version)>0?cached:fresh;if(cached&&compareVersions(fresh.version,cached.version)===0&&JSON.stringify(cached)!==JSON.stringify(fresh))pack=cached;networkState='Online · recipes checked';}catch(error){pack=cached||error.fallback;networkState='Offline / unreachable · saved recipes';}if(!pack){text('fatal','No valid recipe pack is available. Connect to the internet and reload.');$('fatal').hidden=false;updateStatus();return;}save(PACK_KEY,pack);await cachePack(pack);const stored=read(LOCAL_KEY);if(Array.isArray(stored))for(const r of stored){try{validateRecipe(r);if(r.local&&r.id.startsWith('local-')&&!local.some(x=>x.id===r.id))local.push(r);}catch{}}booted=true;previewWhey();if(!openSharedLink())populateRecipes();$('workspace').hidden=false;text('app-version',`ORS Recipes · app ${APP_VERSION}`);updateStatus();setupOffline();}
boot().catch(error => {
 console.error('Could not start ORS Recipes', error);
 text('fatal', 'The calculator could not open. Reload the page to try again.');
 $('fatal').hidden = false;
});
