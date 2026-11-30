# Excel Source Update — New Columns, Sheets & Time Series

**Date:** 2026-06-15 · **Updated:** 2026-06-20  
**Scope:** Process CoRE Stack Excel changes so new or extended data flows into diagnosis (ingest → dictionary → registry → assembler) **before** pathway induction  
**Related:** [05-induct-new-pathway.md](./05-induct-new-pathway.md), [06-variable-naming-normalization.md](./06-variable-naming-normalization.md), [13-confirmation-policy-and-schema.md](./13-confirmation-policy-and-schema.md), `PREPROCESS.md`, [**00-tooling-registry.md**](./00-tooling-registry.md)

---

## Script inventory (sync with tooling registry)

**Last verified:** 2026-06-20 — see [00-tooling-registry.md](./00-tooling-registry.md) before re-running this plan.

| Step | Scripts |
|------|---------|
| 0 — Sync | `sync_active_excels.py` |
| 1 — Audit | `verify/audit_excel_core_stack.py` |
| 2–3 — Metadata | `data_dictionary_v2.json`, `load_metadata_to_mongo.py` |
| 4–5 — Ingest | `ingest_excel.py`, `batch_ingest_excel.py`, `verify/verify_ingest.py` |
| 6 — Backfill | `maintenance/backfill_mws_variable_names.py`, `maintenance/backfill_mws_tehsils.py`, `maintenance/backfill_mws_aer.py` |
| 7 — Registry | `assembler.py`, `variable_registry.py`, `verify/audit_variable_registry.py` |
| Spot checks | `verify/spot_check_drought_ingest.py`, `verify/spot_check_resolvers.py` |
| Post-ingest cards (if needed) | Plan 05 pathway induction; Plan 15 `review/run_preflight.py` if expressions change |

---

## Purpose

CoRE Stack tehsil Excel exports evolve: new indicator columns, new worksheets, or additional years in time-series sheets. This plan defines the checks and code touchpoints so:

1. MongoDB `mws_data` / `village_data` reflect the new fields
2. **`data_dictionary_v2.json`** records each variable with correct `availability`
3. The **variable registry** and **assembler** expose canonical names resolvable at runtime
4. **Plan 05 (pathway induction)** can reference new variables as `available` in the framework
5. Evidence card expressions remain valid (or are updated deliberately in Plan 05)
6. Time-series year extensions do not silently break trend / `[-1]` logic

**Run this plan first when CoRE introduces data you want in diagnosis.** Only after the data layer is stable should you enrich `diagnosis_framework.json` and generate evidence cards (Plan 05).

**Local review artifacts (not on GitHub):** `reports/` CSVs and `metadata/policy_corrections.json` are gitignored. Regenerate catalogs with `scripts/verify/generate_review_catalog.py`; workflow doc lives locally at `reports/REVIEW_WORKFLOW.md`.

---

## Relationship to pathway induction (Plan 05)

| Order | Plan | What happens |
|-------|------|--------------|
| **1** | **This plan (09)** | Excel → dictionary (`available`) → ingest → registry → assembler |
| **2** | **Plan 05 Phase 0** | Framework pathway lists variables; marks `available` or `not_available` |
| **3** | **Plan 05 Phases 1–5** | Papers → evidence cards → normalize → policy → prose |

If you add a pathway variable that is **not** in the dictionary and ingest chain, card generation will hallucinate names or emit unblockable expression errors. If CoRE **already ships** a column but you skip Plan 09, the framework may incorrectly mark a variable `not_available` and generate unnecessary MCQs.

---

## Variable introduction paths

The data dictionary is a **dual catalog** — not a passive mirror of Excel.

| Path | Trigger | Dictionary entry | Framework `availability` | Card behavior |
|------|---------|------------------|--------------------------|---------------|
| **A — New CoRE column** | Excel audit finds new sheet/column | `availability: available`, `source_sheet`, `source_column` | `available` after Plan 09 complete | Use in signal expressions |
| **B — Excel column excluded** | Column exists but unreliable or out of scope | `availability: not_available`, `source_policy: not_ingested_from_core` | `not_available` | Qualitative signal or MCQ only (e.g. `well_depth_m`) |
| **C — Diagnostic gap** | Pathway needs data CoRE does not provide | `availability: not_available`, `follow_up_eligible: true` | `not_available` | `missing_variable_questions` in cards |
| **D — Runtime derived** | Computed at eval, not stored | `availability: not_available` or `derived`, `source_policy: runtime_derived_only` | Usually `available` if assembler exposes scalar | Expression uses derived scalar name |

**Gap variables (paths B–D) do not require ingest changes** but **do** require dictionary slots before Plan 05 Phase 0.1. Path A **always** requires Steps 3–7 here before the framework references the variable as `available`.

---

## Human curation map

| Step | What to curate | Why |
|------|----------------|-----|
| **1** | Excel audit report — missing sheets, header drift | Decide upstream fix vs ingest workaround |
| **2** | Change classification | Wrong branch wastes card rework |
| **3** | Dictionary entries: name, type, unit, description, availability | Canonical vocabulary for framework + cards |
| **3** | `source_policy` / `follow_up_eligible` for edge cases | Distinguish “not in Excel” from “in Excel but excluded” |
| **4** | Ingest mapping: header → Mongo path | Subtle nested-key bugs (drought, change detection) |
| **7** | New resolver semantics | Derived vs raw, village aggregate rules |
| **9** | Whether existing cards need expression updates | Year-only extension often needs no card edit |

---

## Source data flow

```mermaid
flowchart TD
  CS[CoRE Stack API / export] --> SYNC[sync_active_excels.py]
  SYNC --> RAW[data/raw_excel/*.xlsx]
  RAW --> AUDIT[audit_excel_core_stack.py]
  AUDIT --> DD[data_dictionary_v2.json]
  DD --> INGEST[ingest_excel.py]
  INGEST --> MONGO[(mws_data / village_data)]
  MONGO --> BACKFILL[maintenance backfills]
  DD --> REG[variable_registry.py]
  REG --> ASM[assembler.py]
  ASM --> FW[diagnosis_framework.json — Plan 05]
  FW --> CARDS[evidence_cards — Plan 05]
  CARDS --> SIG[signal_evaluator.py]
```

---

## Step 0 — Sync latest Excel files

```powershell
# Preview
.\.venv\Scripts\python.exe scripts\sync_active_excels.py --dry-run

# Copy active tehsil exports into data/raw_excel/
.\.venv\Scripts\python.exe scripts\sync_active_excels.py

# Scope to one tehsil
.\.venv\Scripts\python.exe scripts\sync_active_excels.py --state Maharashtra --district Yavatmal --tehsil Darwha --force
```

**Outputs:** copied files under `data/raw_excel/`, `data/raw_excel/sync_report.json`, optional `data/excel_core_stack_audit.json`.

---

## Step 1 — Audit Excel vs CoRE Stack (mandatory) 👤

```powershell
.\.venv\Scripts\python.exe scripts\verify\audit_excel_core_stack.py --from-active
# or legacy nine tehsils:
.\.venv\Scripts\python.exe scripts\verify\audit_excel_core_stack.py --legacy-nine
```

**Review report for:**

- Missing / renamed worksheets
- Column header drift vs last ingest
- **Columns in Excel not yet in `data_dictionary_v2.json`** — candidates for Step 3
- API geometry or stats mismatches
- Rows with null keys or duplicate UIDs

Fix upstream export issues before changing ingest code when possible.

---

## Step 2 — Classify the change 👤

| Change type | Typical action | Plan 05 needed? |
|-------------|----------------|-----------------|
| **New column on existing sheet** | Step 3–7: dictionary + ingest + resolver | Only if new variable enters a **new or updated** pathway |
| **Renamed column** | Update parser mapping; add registry alias if needed | Re-run expression audit; patch cards if rename breaks expressions |
| **New optional sheet** | Add `sheet_to_dict(..., optional=True)` parser | If variables enter diagnosis |
| **New required sheet** | Add parser; document in dictionary | When inducting pathways that need it |
| **Extra year in time-series sheet** | Re-ingest; verify `[-1]` / trend helpers | Usually **no** if expressions use latest year |
| **Corrected historical values** | Re-ingest affected tehsils | Re-run signal matrix if values shift materially |
| **New diagnostic gap (no Excel column)** | Dictionary `not_available` slot only | Plan 05 Phase 0.1 — no ingest |

---

## Step 3 — Update metadata (`data_dictionary_v2.json`) 👤

For each **new or renamed Excel-backed field**:

```json
"new_variable_name": {
  "type": "static | time_series | nested_time_series | derived",
  "unit": "...",
  "description": "...",
  "source_sheet": "sheet_name",
  "source_column": "Header As In Excel",
  "availability": "available"
}
```

For **diagnostic gaps** (no reliable Excel source) added ahead of a new pathway:

```json
"borewell_density": {
  "type": "static",
  "unit": "count/km²",
  "description": "Number of borewells/dug-wells per unit area",
  "availability": "not_available",
  "follow_up_eligible": true
}
```

For **Excel columns deliberately excluded**:

```json
"well_depth_m": {
  "type": "time_series",
  "unit": "metres",
  "description": "Mean well depth within MWS per agricultural year. CoRE Excel values are unreliable; supplied by user follow-up only.",
  "source_sheet": "hydrological_annual",
  "source_column": "WellDepth_in_m_<YYYY-YYYY>",
  "availability": "not_available",
  "source_policy": "not_ingested_from_core",
  "follow_up_eligible": true
}
```

**Naming policy (plan 06):** Canonical names = dictionary names. Assembler resolvers, framework entries, and card expressions must use these names.

Reload metadata after dictionary changes:

```powershell
.\.venv\Scripts\python.exe scripts\load_metadata_to_mongo.py
```

**Gate before Plan 05:** Every variable you intend to mark `available` in the framework must exist in the dictionary with ingest/resolver coverage (Steps 4–7).

---

## Step 4 — Update ingest (`scripts/ingest_excel.py`)

### Existing sheet, new column

1. Locate the parser (e.g. `parse_hydrological_annual`, `parse_change_detection`, `parse_village_socio`)
2. Map Excel header → Mongo sub-document path
3. For drought nested fields, route through `normalize_drought_causality()` / `source_key_map` in registry
4. For static change-detection scalars, align with `STATIC_CD_VARIABLES` in registry

### New sheet

1. Add `parse_<sheet>(rows, docs, ...)` following neighboring parsers
2. Call from `ingest_tehsil()` with `optional=True` if not all tehsils have it yet
3. Document sheet in `data_dictionary_v2.json`

### Known sheet inventory (reference)

| Sheet | Parser area |
|-------|-------------|
| `mws` | Core MWS identity + tehsils[] |
| `stream_order`, `mws_connectivity`, `terrain`, `dem` | MWS physical |
| `aquifer_vector`, `soge_vector`, `river`, `canal` | MWS vectors |
| `change_detection_*` | Static CD scalars |
| `hydrological_annual`, `hydrological_seasonal` | Water balance |
| `surfaceWaterBodies_annual`, `lulc_vector`, `croppingIntensity_annual` | Land / water use |
| `croppingDrought_kharif`, drought causality sheets | Drought nested series |
| `social_economic_indicator` | Village socio |
| `facilities_proximity`, `nrega_assets_village` | Village optional |

---

## Step 5 — Re-ingest affected tehsils

```powershell
# Single tehsil (force overwrite complete manifest)
.\.venv\Scripts\python.exe scripts\ingest_excel.py `
  --excel data/raw_excel/Maharashtra__Yavatmal__Darwha_data.xlsx `
  --state Maharashtra --district Yavatmal --tehsil Darwha --force

# Batch (synced catalog)
.\.venv\Scripts\python.exe scripts\batch_ingest_excel.py --from-active --force
```

**Post-ingest checks:**

```powershell
.\.venv\Scripts\python.exe scripts\verify\verify_ingest.py
.\.venv\Scripts\python.exe scripts\verify\spot_check_resolvers.py --uid <mws_uid>
```

---

## Step 6 — Backfill existing Mongo docs (if normalizers changed)

When ingest logic changes but full re-ingest of all tehsils is impractical:

```powershell
# Drought nested key normalization
.\.venv\Scripts\python.exe scripts\maintenance\backfill_mws_variable_names.py

# Multi-tehsil tehsils[] array (if mws sheet membership changed)
.\.venv\Scripts\python.exe scripts\maintenance\backfill_mws_tehsils.py
```

Scripts are idempotent — safe to re-run.

---

## Step 7 — Assembler & registry

1. Add resolver in `runtime/services/assembler.py` (canonical key)
2. If nested or derived, extend `runtime/services/variable_registry.py` helpers
3. Update `runtime/services/mws_enrich.py` if village aggregation or facility distances need new fields
4. Run registry audit — **must pass before Plan 05 card work:**

```powershell
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py
```

5. Export case-study snapshots if used in audits:

```powershell
.\.venv\Scripts\python.exe scripts\export_case_study_mws_variables.py
```

---

## Step 8 — Time-series year extension checks

Most card expressions use **latest year** (`variable[-1]`, trend helpers in `derived_variables.py`). An extra Excel year usually:

- Extends Mongo year keys automatically on re-ingest
- Shifts `[-1]` to the new latest year — **intended behavior**
- May change trend slopes (`trend_*` derived variables)

**Mandatory checks after year extension:**

```powershell
# Registry + expression shape audit
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py

# Full signal eval on case-study MWS exports
.\.venv\Scripts\python.exe scripts\verify\evaluate_signal_matrix.py

# Derived variable unit tests
.\.venv\Scripts\python.exe scripts\test\test_derived_variables.py
.\.venv\Scripts\python.exe scripts\test\test_variable_registry.py
```

**Manual spot-check** 👤:

- Pick 2–3 MWS with long series; confirm latest-year values in UI info panel match Excel
- Confirm drought nested latest-year scores in `present_variables` eval context

If cards hard-code a year literal (rare), update expressions via `normalize_evidence_card_expressions.py`.

---

## Step 9 — Downstream: framework & evidence cards (Plan 05)

**This plan ends at a stable data layer.** Card work belongs in Plan 05 unless you are patching **existing** cards for expression fixes only.

### When to start Plan 05

| Situation | Action |
|-----------|--------|
| New CoRE columns now resolvable | Add pathway or extend framework variables as `available` → full Plan 05 |
| New `not_available` gap slots added | Plan 05 Phase 0.1 references them → cards get MCQs |
| Year extension only | Steps 0–8 sufficient; re-run signal matrix |
| Column rename with registry alias | Re-run audits; patch cards if alias insufficient |

### When existing cards need updates (without full pathway induction)

Required when **new variables** appear in existing card expressions, or framework `availability` flips from `not_available` → `available`:

**Option A — expression fixes only:**

```powershell
.\.venv\Scripts\python.exe scripts\maintenance\normalize_evidence_card_expressions.py --dry-run
.\.venv\Scripts\python.exe scripts\maintenance\normalize_evidence_card_expressions.py --apply
.\.venv\Scripts\python.exe scripts\reload_evidence_cards.py
```

**Option B — new pathway or major new signals:** run full [05-induct-new-pathway.md](./05-induct-new-pathway.md) for that prefix (includes normalize → policy → prose alignment).

### 9a. Framework alignment (if cards already exist)

```powershell
.\.venv\Scripts\python.exe scripts\patch_framework_expression_vars.py --dry-run
```

Update framework `availability` from `not_available` to `available` when Plan 09 completes ingest for that variable 👤.

### 9b. Follow-up wiring (if availability flips or new MCQs)

When a variable moves to `available`, **remove** obsolete `missing_variable_questions` from cards 👤. When adding new gap variables, use Plan 05 Phase 5c:

```powershell
.\.venv\Scripts\python.exe scripts\maintenance\wire_follow_up_signals.py --prefix <pathway> --dry-run
.\.venv\Scripts\python.exe scripts\maintenance\wire_follow_up_signals.py --prefix <pathway> --apply
```

### 9c. Gates

```powershell
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py
.\.venv\Scripts\python.exe scripts\verify\evaluate_signal_matrix.py
.\.venv\Scripts\python.exe scripts\maintenance\audit_evidence_card_prompts.py
.\.venv\Scripts\python.exe scripts\test\test_signal_evaluator_matrix.py
```

**Baseline:** 0 hard runtime errors on the signal matrix.

### 9d. Confirmation policy & prose (Plan 05 Phase 5c–5d — after expression/card changes)

When cards change materially (new signals, new follow-ups, or regenerated pathway batch):

```powershell
.\.venv\Scripts\python.exe scripts\maintenance\derive_confirmation_policy.py --prefix <pathway>
.\.venv\Scripts\python.exe scripts\maintenance\align_overall_reasoning_notes.py --prefix <pathway>

# Optional: review unique rows locally (gitignored outputs)
.\.venv\Scripts\python.exe scripts\verify\generate_review_catalog.py

# After editing local policy_corrections.json or follow-up CSV fingerprints:
.\.venv\Scripts\python.exe scripts\maintenance\apply_policy_corrections.py
.\.venv\Scripts\python.exe scripts\maintenance\propagate_follow_up_templates.py

# Audits
.\.venv\Scripts\python.exe scripts\verify\audit_confirmation_policy.py --write-report
.\.venv\Scripts\python.exe scripts\verify\audit_follow_up_effects.py --write-report
.\.venv\Scripts\python.exe scripts\verify\audit_mcq_normalized.py

.\.venv\Scripts\python.exe scripts\reload_evidence_cards.py
```

See local `reports/REVIEW_WORKFLOW.md` for CSV fingerprint workflow.

---

## Step 10 — Frontend / panel updates (if new charts)

When new **available** variables need visualization:

1. Add chart spec to `metadata/reference_standards.json`
2. Add panel trigger keys for confirmed pathways (Plan 05 Phase 6c)
3. Wire charts in `frontend/src/components/charts/MwsCharts.tsx` and `InfoPanel.tsx`
4. Add labels in `frontend/src/utils/panelUpdates.ts`

Run `scripts/test/test_panel_updates.py` after adding mappings.

---

## Checklist summary

| # | Step | Command / artifact | Human? |
|---|------|-------------------|--------|
| 0 | Sync Excel | `sync_active_excels.py` | |
| 1 | Audit source | `verify/audit_excel_core_stack.py` | 👤 |
| 2 | Classify change | (this doc § Step 2) | 👤 |
| 3 | Update dictionary | `metadata/data_dictionary_v2.json` | 👤 |
| 4 | Update ingest | `scripts/ingest_excel.py` | |
| 5 | Re-ingest | `ingest_excel.py` / `batch_ingest_excel.py` | |
| 6 | Backfill | `maintenance/backfill_*.py` if needed | |
| 7 | Resolvers + registry audit | `assembler.py`, `variable_registry.py`, `audit_variable_registry.py` | 👤 |
| 8 | Year extension QA | `audit_variable_registry.py`, `evaluate_signal_matrix.py` | 👤 spot-check |
| — | **Plan 05 starts here** | Framework → papers → cards | See Plan 05 |
| 9 | Patch existing cards (if needed) | normalize → reload → Plan 05 5c–5d | 👤 |
| 10 | Frontend (if needed) | reference_standards + charts | 👤 |

---

## Audit artifacts

| Path | Produced by | In git? |
|------|-------------|---------|
| `data/excel_core_stack_audit.json` | `audit_excel_core_stack.py` | Optional (often local) |
| `data/raw_excel/sync_report.json` | `sync_active_excels.py` | Optional |
| `data/audits/variable_naming_<date>.json` | `audit_variable_registry.py` | Optional |
| `data/audits/` (signal matrix reports) | `evaluate_signal_matrix.py` | Optional |
| `reports/*.csv`, `reports/REVIEW_WORKFLOW.md` | `generate_review_catalog.py`, verify audits | **No** — gitignored (local review only) |
| `metadata/policy_corrections.json`, `metadata/reviewed_*_by_fingerprint.json` | policy/follow-up propagation scripts | **No** — gitignored |

Review audit JSON in PRs when Excel or ingest changes land. Policy/follow-up review stays local unless you choose to share artifacts separately.

---

## When *not* to change evidence cards

- Excel adds a new year to existing hydrological / LULC / drought sheets and expressions already use latest-index or trend helpers
- Column rename handled entirely by ingest alias → canonical registry name (re-run audits only)
- Variable remains `not_available` in framework (no Excel backing expected)
- Plan 09 completes but no pathway references the new variable yet (data ready; defer Plan 05)

Always re-run **signal matrix** and **registry audit** anyway — cheap regression gates.

---

## Quick reference: data-ready gate for Plan 05

Before opening [05-induct-new-pathway.md](./05-induct-new-pathway.md) Phase 0.1, confirm:

- [ ] Every intended `available` variable is in `data_dictionary_v2.json` with `source_sheet` / `source_column`
- [ ] Ingest populates Mongo for affected tehsils (`verify_ingest.py` clean)
- [ ] `audit_variable_registry.py` reports no **BLOCKER** for those names
- [ ] `spot_check_resolvers.py` returns values for a representative MWS
- [ ] Every intended `not_available` gap has a dictionary slot with `follow_up_eligible` set appropriately

Then proceed to framework enrichment and card generation.
