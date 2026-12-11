/** Prep state is deliberately kept only for the current page session. */
export function buildPrepRows(recipe, scaled, definitions) {
  if (recipe.volumeBasis === 'ready' || recipe.waterPerSachet || recipe.wholeUnit) return [];
  return scaled.flatMap(({id, amount}) =>
    Number.isFinite(amount) && amount > 0 && definitions[id]
      ? [{id, amount, unit:definitions[id].unit, name:definitions[id].name}]
      : []);
}

export function dryWeight(rows) {
  return rows.length && rows.every(({amount,unit}) => unit === 'g' && Number.isFinite(amount) && amount > 0)
    ? rows.reduce((sum,{amount}) => sum + amount, 0)
    : null;
}

export function createPrepTracker() {
  let key = null, tubes = 1, marked = [];
  return {
    get tubes(){return tubes;},
    get count(){return marked.reduce((total, row) => total + row.filter(Boolean).length, 0);},
    sync(nextKey, rowCount){
      if(key === nextKey) return false;
      key = nextKey;
      marked = Array.from({length:rowCount}, () => Array(tubes).fill(false));
      return true;
    },
    resize(n){
      if(!Number.isInteger(n) || n < 1 || n > 10) return;
      marked = marked.map(row => Array.from({length:n}, (_, i) => row[i] ?? false));
      tubes = n;
    },
    isMarked(row,tube){return marked[row]?.[tube] === true;},
    set(row,tube,value){if(marked[row] && tube >= 0 && tube < tubes) marked[row][tube] = value === true;},
    clear(){marked.forEach(row => row.fill(false));}
  };
}

export function createPrepView({get, node, definitions, format}) {
  const tracker = createPrepTracker();
  let rows = [], volume = 0, currentItems = [], invalid = false;
  const select = get('prep-tubes'), table = get('prep-grid'), ingredients = get('ingredients');
  for(let i=1;i<=10;i++){
    const option = node('option', String(i)); option.value = String(i); select.append(option);
  }
  const weightText = amount => `${format(amount,3)} g`;
  const updateProgress = () => {
    const all = rows.length * tracker.tubes;
    get('prep-progress').textContent = tracker.count === all && all
      ? `All ${all} ingredient checks marked.`
      : `${tracker.count} of ${all} ingredient checks marked.`;
    get('prep-reset').disabled = invalid || tracker.count === 0;
  };
  const checkbox = (row,tube) => {
    const input = node('input'); input.type = 'checkbox';
    input.checked = tracker.isMarked(row,tube);
    input.disabled = invalid;
    input.setAttribute('aria-label', tracker.tubes === 1
      ? `Added ${rows[row].name}` : `Added ${rows[row].name} to tube ${tube+1}`);
    input.addEventListener('change', () => {tracker.set(row,tube,input.checked);updateProgress();});
    return input;
  };
  function redraw(){
    ingredients.querySelectorAll('.prep-inline').forEach(input => {input.parentElement.classList.remove('prep-line');input.remove();});
    select.disabled = invalid;
    table.replaceChildren();
    const multiple = tracker.tubes > 1;
    get('prep-grid-wrap').hidden = !multiple;
    if(multiple){
      const head = table.createTHead().insertRow();
      const col = node('th','Ingredient per tube'); col.scope = 'col'; head.append(col);
      for(let t=0;t<tracker.tubes;t++){
        const th = node('th',`Tube ${t+1}`); th.scope = 'col'; head.append(th);
      }
      const body = table.createTBody();
      rows.forEach((row,i) => {
        const tr = body.insertRow(), th = node('th', row.name);
        th.scope = 'row';
        th.append(node('small', `${format(row.amount,3)} ${row.unit}`));
        tr.append(th);
        for(let t=0;t<tracker.tubes;t++) tr.insertCell().append(checkbox(i,t));
      });
    }else{
      currentItems.forEach((item,i) => {
        const input = checkbox(i,0); input.classList.add('prep-inline'); item.classList.add('prep-line'); item.prepend(input);
      });
    }
    const mass = dryWeight(rows);
    get('prep-weight').textContent = mass === null
      ? 'Expected dry weight unavailable: not all ingredients are measured in grams.'
      : multiple
        ? `Expected dry weight: ${weightText(mass)} per tube · ${weightText(mass*tracker.tubes)} across ${tracker.tubes} tubes.`
        : `Expected dry weight: ${weightText(mass)}.`;
    get('prep-weight-note').hidden = mass === null;
    get('prep-volume').textContent = `${format(volume)} mL per tube. Changing the formula or volume clears the checks.`;
    updateProgress();
  }
  select.addEventListener('change', () => {tracker.resize(Number(select.value));redraw();});
  get('prep-reset').addEventListener('click', () => {
    if(window.confirm('Clear all ingredient checks for this batch?')){tracker.clear();redraw();}
  });
  return {
    setInvalid(value){invalid = value; if(rows.length) redraw();},
    render(recipe, scaled, nextVolume){
      volume = nextVolume;
      invalid = false;
      rows = buildPrepRows(recipe, scaled, definitions);
      // Include actual selected chemical forms and label percentages, not just recipe name.
      tracker.sync(JSON.stringify([recipe.id,recipe.version,volume,scaled]),rows.length);
      get('prep-tools').hidden = rows.length === 0;
      currentItems = [...ingredients.children].filter((_,i) => scaled[i]?.amount > 0);
      if(rows.length) redraw();
    }
  };
}
