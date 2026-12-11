/** Checklist data is stored locally for the current batch. */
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
    snapshot(){return {tubes, marked:marked.map(row => [...row])};},
    restore(saved, rowCount){
      if (!saved || !Number.isInteger(saved.tubes) || saved.tubes < 1 || saved.tubes > 10 ||
          !Array.isArray(saved.marked) || saved.marked.length !== rowCount ||
          !saved.marked.every(row => Array.isArray(row) && row.length === saved.tubes &&
            row.every(value => typeof value === 'boolean'))) return false;
      tubes = saved.tubes;
      marked = saved.marked.map(row => [...row]);
      return true;
    },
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

export function createPrepView({get, node, definitions, format, onChange = () => {}}) {
  const tracker = createPrepTracker();
  let rows = [], volume = 0, currentItems = [], invalid = false, single = false, batchTubes = 1, verificationInputs = [];
  const water = get('water-check');
  const select = get('prep-tubes'), table = get('prep-grid'), ingredients = get('ingredients');
  for(let i=1;i<=10;i++){
    const option = node('option', String(i)); option.value = String(i); select.append(option);
  }
  const weightText = amount => `${format(amount,3)} g`;
  const updateProgress = () => {
    const waterIncluded = !!water && tracker.tubes === 1;
    const marked = tracker.count + Number(waterIncluded && water.checked);
    get('prep-reset').disabled = invalid || (!marked && !water?.checked);
  };
  const checkbox = (row,tube) => {
    const input = node('input'); input.type = 'checkbox';
    input.checked = tracker.isMarked(row,tube);
    input.disabled = invalid;
    const isDryCheck = row === rows.length;
    input.setAttribute('aria-label', isDryCheck
      ? (tracker.tubes === 1 ? 'Verify total dry weight' : `Verify total dry weight for tube ${tube+1}`)
      : (tracker.tubes === 1 ? `Added ${rows[row].name}` : `Added ${rows[row].name} to tube ${tube+1}`));
    input.addEventListener('change', () => {
      tracker.set(row,tube,input.checked);
      if (!isDryCheck && dryWeight(rows) !== null) {
        tracker.set(rows.length,tube,false);
        if (verificationInputs[tube]) verificationInputs[tube].checked = false;
      }
      updateProgress();
      onChange();
    });
    return input;
  };
  function redraw(){
    ingredients.querySelectorAll('.prep-inline').forEach(input => {input.parentElement.classList.remove('prep-line');input.parentElement.onclick = null;input.remove();});
    select.disabled = invalid;
    table.replaceChildren();
    verificationInputs = [];
    get('dry-check')?.replaceChildren();
    select.value = String(tracker.tubes);
    const multiple = tracker.tubes > 1;
    get('prep-grid-wrap').hidden = !multiple;
    const mass = dryWeight(rows);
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
      if (mass !== null) {
        const tr = body.insertRow(), th = node('th', 'Verify total dry weight');
        th.scope = 'row';
        th.append(node('small', weightText(mass)));
        tr.append(th);
        for (let t=0;t<tracker.tubes;t++) {
          const input = checkbox(rows.length,t);
          verificationInputs[t] = input;
          tr.insertCell().append(input);
        }
      }
    }else{
      currentItems.forEach((item,i) => {
        const input = checkbox(i,0);
        input.classList.add('prep-inline');
        item.classList.add('prep-line');
        item.prepend(input);
        item.onclick = event => { if (event.target !== input && !input.disabled) input.click(); };
      });
      if (mass !== null && get('dry-check')) {
        const line = node('label', undefined, 'ingredient prep-line dry-check');
        verificationInputs[0] = checkbox(rows.length,0);
        line.append(verificationInputs[0],node('span','Verify total dry weight'),node('strong',weightText(mass),'ingredient-amount'));
        get('dry-check').append(line);
      }
    }
    get('prep-weight').textContent = mass === null
      ? 'Expected dry weight unavailable: not all ingredients are measured in grams.'
      : multiple ? `Total for ${tracker.tubes} tubes: ${weightText(mass*tracker.tubes)}.` : '';
    get('prep-weight-note').hidden = mass === null;
    get('prep-volume').textContent = `${format(volume)} mL per tube. Changing the formula or volume clears the checks.`;
    updateProgress();
  }
  water?.addEventListener('change', () => {updateProgress();onChange();});
  select.addEventListener('change', () => {
    if (single) return;
    batchTubes = Number(select.value);
    tracker.resize(batchTubes);
    redraw();
    onChange();
  });
  get('prep-reset').addEventListener('click', () => {
    if (window.confirm('Clear all ingredient checks for this batch?')) {
      tracker.clear();
      if (water) water.checked = false;
      redraw();
      onChange();
    }
  });
  return {
    setInvalid(value){invalid = value; if(rows.length) redraw();},
    snapshot(){return tracker.snapshot();},
    render(recipe, scaled, nextVolume, options = {}){
      single = !!options.single;
      tracker.resize(single ? 1 : batchTubes);
      volume = nextVolume;
      invalid = false;
      rows = buildPrepRows(recipe, scaled, definitions);
      // Include actual selected chemical forms and label percentages, not just recipe name.
      const rowCount = rows.length + Number(dryWeight(rows) !== null);
      const changed = tracker.sync(JSON.stringify([recipe.id,recipe.version,volume,scaled]),rowCount);
      if (changed && rows.length && tracker.restore(options.saved, rowCount)) {
        batchTubes = tracker.tubes;
        if (single && tracker.tubes !== 1) {
          batchTubes = 1;
          tracker.resize(1);
        }
        if (tracker.tubes > 1 && get('tube-options')) get('tube-options').open = true;
      }
      get('prep-tools').hidden = rows.length === 0;
      currentItems = [...ingredients.children].filter((_,i) => scaled[i]?.amount > 0);
      if(rows.length) redraw();
      else get('dry-check')?.replaceChildren();
    }
  };
}
