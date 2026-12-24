const FIELDS = [["protein","g/L",100],["lactose","g/L",100],["sodium","mmol/L",100000,22.989769],["potassium","mmol/L",100000,39.0983],["chloride","mmol/L",100000,35.45],["calcium","mmol/L",100000,40.078],["magnesium","mmol/L",100000,24.305],["phosphorus","mmol/L",100000,30.973762]];
const NAMES = ["Protein","Lactose","Sodium","Potassium","Chloride","Calcium","Magnesium","Phosphorus"];
export function labelNumber(raw,max=Infinity) {
 const cleaned=String(raw??'').trim();
 if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(cleaned)) return null;
 const n=Number(cleaned);
 return Number.isFinite(n)&&n>=0&&n<=max?n:null;
}
export function powderContributions({grams,volume,values}) {
 const g=labelNumber(grams,10000),ml=labelNumber(volume,1000000);
 if(g===null||g<=0||ml===null||ml<=0)return null;
 const calculated={};
 for(const [key,unit,limit,molarMass] of FIELDS){
  const label=labelNumber(values?.[key],limit);
  const scaled=label===null?null:label*(g/100)*(1000/ml)/(molarMass||1);
  calculated[key]=Number.isFinite(scaled)?scaled:null;
 }
 return calculated;
}

const panel=typeof document==='undefined'?null:document.getElementById('protein-powder-panel');
if(panel){
 const el=id=>document.getElementById(id);
 const storageKey=()=> 'ors-protein-label-v1-'+el('protein-powder-type').value;
 const labelInputs=Object.fromEntries(FIELDS.map(([key])=>[key,el('protein-label-'+key)]));
 const values=()=>Object.fromEntries(FIELDS.map(([key,,max])=>[key,labelNumber(labelInputs[key].value,max)]));
 const format=new Intl.NumberFormat('en-GB',{maximumSignificantDigits:4});
 const render=()=>{
  const result=powderContributions({grams:el('protein-grams').value,volume:el('protein-volume').value,values:values()});
  el('protein-result').replaceChildren();
  el('protein-result-note').textContent=result?'Powder contribution only. Total osmolality: unknown.':'Enter a positive powder mass and volume to compare contributions.';
  if(!result)return;
  FIELDS.forEach(([key,unit],i)=>{
   const row=document.createElement('li'), value=result[key];
   row.textContent=NAMES[i]+': '+(value===null?'unknown':format.format(value)+' '+unit);
   el('protein-result').append(row);
  });
 };
 const load=()=>{
  let saved;
  try{saved=JSON.parse(localStorage.getItem(storageKey())||'null');}catch{}
  FIELDS.forEach(([key,,max])=>{labelInputs[key].value=labelNumber(saved?.[key],max)??'';});
  el('protein-profile-status').textContent='';
  render();
 };
 el('protein-powder-type').addEventListener('change',load);
 el('protein-profile-save').addEventListener('click',()=>{
  try{
   localStorage.setItem(storageKey(),JSON.stringify(values()));
   el('protein-profile-status').textContent='Label saved on this device.';
  }catch{el('protein-profile-status').textContent='Could not save the label. You can still compare it here.';}
 });
 panel.addEventListener('input',render);
 load();
 panel.hidden=false;
}
