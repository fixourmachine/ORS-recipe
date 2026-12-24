# ORS Recipes

A compact, offline-ready calculator for scaling and adapting oral rehydration solution recipes using the ingredients and volume you have.

**[Open ORS Recipes](https://fixourmachine.github.io/ORS-recipe/)**

## Features

- Works offline after the first successful load
- Installable as a lightweight app
- Scales supported formulas from 50 mL to 5 L, with whole sachet and tablet checks
- Fixed one-litre household fallback with level measuring spoons
- Grams or source-listed spoon measures at 1 L
- Ingredient checklist, screen wake lock where supported, and a local discard time for the household fallback and standard St Mark’s recipe
- Ingredient checks for one tube, a batch grid for up to ten, and an expected dry mass for recipes measured entirely in grams
- Composition displayed in mmol/L
- Shareable recipe URLs
- Clean printable recipes
- Locally saved custom recipes
- Versioned recipe updates

## Included recipes

- Household sugar and salt solution for when ORS sachets are unavailable
- St Mark’s solution
- WHO reduced-osmolarity ORS
- Dioralyte sachet preparation and reference composition (standard, 8 and 10 sachets/L, and Relief)
- Clinova O.R.S. tablet preparation and reference composition
- Pedialyte ready-to-use reference composition
- Home-made "Pocari Sweat" style glucose drink

Supported ingredient choices include:

- Sodium bicarbonate and source-supported trisodium citrate dihydrate variants, as availability varies across geographies
- Anhydrous glucose and glucose monohydrate
- Potassium chloride and LoSalt Original, with table salt adjusted automatically, for people who can't access potassium chloride

## Protein-based ORS research

The separate **Whey & caseinate research** panel links to the published crossover trial and the patent-reported pilot. These are reference formulations, not preparation presets. The saved powder-label calculator shows protein, lactose and known mineral contributions from the powder alone; blank values stay unknown. It does not combine them with a regular recipe or calculate a total osmolality. Existing recipes and batch preparation are unchanged.

## Install

Open the app and select **Install app** when your browser offers it.

On iPhone or iPad, open it in Safari and choose **Share → Add to Home Screen**.

Load the app successfully once before relying on it without a connection.

## Sharing and printing

The selected recipe, volume and ingredient choices are encoded in the URL. Use **Share** to send a recipe or save it as a bookmark.

Use **Print** to make a copy with the selected amounts, preparation instructions and sources. Checklist marks and discard times stay on this device.

The redesigned app uses `data/recipes-v3.json`. The previous pack remains available at its original URL so older installed versions never open the fixed-volume household recipe with scaling controls.

## Privacy

The app has no analytics, advertising, accounts or upload service. Recipes and preferences are stored locally in the browser.

Shared links intentionally contain the selected recipe data in the URL. Anyone receiving a shared link can read that recipe.

## Running locally

```sh
python3 -m http.server 4173
```

Then open:

```text
http://127.0.0.1:4173
```

## Validation

```sh
node --test
```

These tests cover the formulation model and share-key compatibility.

## Sources and calculation notes

Formulae include links to their primary references, including BIFA, NHS Specialist Pharmacy Service, WHO, electronic Medicines Compendium, Guy’s and St Thomas’, Abbott and Otsuka.

### Commercial references and raw-powder models

Standard Dioralyte, 8 sachets/L and double strength have a **Model from raw powders** view. Use the glucose, base and potassium salt selectors to compare specified powders. These models target the nominal published electrolyte and glucose figures and inferred potential alkali, not the manufacturer’s exact formulation. The display shows citrate differences explicitly. Dioralyte Relief, tablets and ready-to-drink products remain reference-only here.

### What the substitutions match

- “Match alkali” exchanges the modelled sodium citrate/bicarbonate ingredients while preserving total modelled sodium, potassium, chloride, and potential alkali. The app reports changes in citrate and bicarbonate. Separately sourced WHO/St Mark’s variants retain their published ingredient amounts and show any calculated differences.
- Potential alkali from these sodium buffer salts is a stoichiometric estimate in mEq/L, assuming complete citrate metabolism; it is **not** the drink’s pH or titratable alkalinity, nor a clinical equivalence claim. Sodium dihydrogen citrate is specified as the anhydrous form ([FAO/JECFA](https://www.fao.org/fileadmin/user_upload/jecfa_additives/docs/Monograph1/Additive-402.pdf)).
- LoSalt Original uses the specified UK label values and inferred chloride. A swap is refused if its sodium and chloride cannot be offset by the available table salt. A commercial sachet reference is not a raw-powder recipe.

Published product composition is kept separate from calculated raw-ingredient composition. Unknown pH values remain unreported, and osmotic values are identified as reported, declared or calculated.

### Experimental formulation tools (app 1.5.7)

The Custom recipes disclosure includes arithmetic interpolation between supported nominal electrolyte/glucose models. The calculated result retains each parent, the fraction and the warning that clinical equivalence and suitability are unverified. Water-added and final-volume conventions are not physically identical. The formulation reference button links to the original product, specialist dilution guidance, or inherited sources, as appropriate. Existing published recipe data and the ordinary preparation workflow are unchanged.

Regression tests: `node --test test/*.test.mjs tests/*.test.mjs test-interpolation.mjs test-recipe-source.mjs`. These test arithmetic/stoichiometry, existing raw-powder substitutions and preparation checklists, the new source disclosure and saved interpolation provenance, and the offline asset manifest. They do not establish clinical safety or measured osmolality.
