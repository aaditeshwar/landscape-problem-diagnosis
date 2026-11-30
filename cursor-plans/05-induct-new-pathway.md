# Inducting a New Causal Pathway — Generic Playbook

**Date:** 2026-06-07 · **Updated:** 2026-06-20  
**Scope:** Repeatable workflow for adding any **production system → observed stress → causal pathway** branch  
**Prerequisites (complete):** [06-variable-naming-normalization.md](./06-variable-naming-normalization.md), [07-reasoning-prompt-signal-evaluation.md](./07-reasoning-prompt-signal-evaluation.md), [08-mws-multi-tehsil-membership.md](./08-mws-multi-tehsil-membership.md), [09-excel-source-update.md](./09-excel-source-update.md), [13-confirmation-policy-and-schema.md](./13-confirmation-policy-and-schema.md)  
**Related docs:** `PREPROCESS.md`, `02-preprocessing-checklist.md`, `04-artifact-relationships.md`, [11-diagnosis-feedback-signal-editor.md](./11-diagnosis-feedback-signal-editor.md) (read-only signal viewer), [15-claude-evidence-card-review.md](./15-claude-evidence-card-review.md), [19-evidence-card-prose-maintenance.md](./19-evidence-card-prose-maintenance.md), [**00-tooling-registry.md**](./00-tooling-registry.md)

---

## Script inventory (sync with tooling registry)

**Last verified:** 2026-06-20 — see [00-tooling-registry.md](./00-tooling-registry.md) before re-running this plan.

| Phase | Scripts |
|-------|---------|
| 0 — Data readiness | `verify/audit_variable_registry.py`, `verify/audit_excel_core_stack.py`, `ingest_excel.py`, `batch_ingest_excel.py` |
| 1–4 — Papers | `fetch_papers.py`, `chunk_and_embed.py`, `verify/verify_papers.py`, `verify/verify_chunks.py` |
| 5 — Cards | `generate_evidence_cards.py`, `maintenance/normalize_evidence_card_expressions.py`, `reload_evidence_cards.py` |
| 5c — Plan 13 | `maintenance/derive_confirmation_policy.py`, `verify/audit_confirmation_policy.py`, `verify/audit_follow_up_effects.py` |
| 5d — Prose | `maintenance/align_overall_reasoning_notes.py`, `maintenance/align_qualitative_descriptions.py`, `maintenance/audit_expression_prose.py` |
| 7 — Gates | `verify/evaluate_signal_matrix.py`, `maintenance/audit_aer_card_coverage.py`, `test/smoke_test_diagnosis.py` |

**Before go-live on existing corpus:** run [Plan 15](./15-claude-evidence-card-review.md) review if cards were hand-edited since last audit.

---

## Purpose

This is the repeatable playbook for extending the diagnosis stack with new evidence-backed pathways.

**Do not start here if CoRE Excel has new columns you intend to use.** Complete [09-excel-source-update.md](./09-excel-source-update.md) first so `data_dictionary_v2.json`, ingest, registry, and assembler expose canonical variable names. Then enrich the framework and build cards on top of a stable data layer.

The correct high-level order:

1. **Data layer ready** (Plan 09) — dictionary, ingest, registry, resolvers for any new Excel-backed fields
2. **Framework enrichment** — pathway + `diagnostic_variables` with `availability` and rationales
3. **Literature** — search, human review, chunk & embed
4. **Evidence cards** — Claude generation constrained by framework + dictionary
5. **Normalization** — expression rewrites, registry audit, reload
6. **Confirmation policy** — derive structured policy from signals + note; human corrections
7. **Prose alignment** — align `overall_reasoning_note` (and qual descriptions) to policy and expressions
8. **Prose refinement** — optional human polish of explanations, confounders, MCQ wording
9. **Runtime wiring + audit gates**

The **worked example** at the end covers the NTFP + Socio-Economic batch (five pathways; `land_degradation` removed).

---

## Knowledge lineage — what comes from where

Understanding provenance prevents reversing the pipeline (e.g. letting Claude invent variable names or confirmation rules).

| Artifact | Primary source | Role |
|----------|----------------|------|
| **`data_dictionary_v2.json`** | CoRE Excel audit + domain gap analysis | **Dual catalog:** `available` vars map to sheets/columns; `not_available` vars are diagnostic slots with no reliable ingest (user-elicited or future CoRE additions). See Plan 09. |
| **`diagnosis_framework.json`** | CSO case studies, literature, mechanistic reasoning | Defines production system → stress → pathway → **`diagnostic_variables`** with rationales and `availability`. References dictionary names only. |
| **`pathway_queries.json`** | Framework pathways + India-specific search terms | Drives paper acquisition; stratified across aquifer/AER context. |
| **`evidence_card_schema.json`** | Hand-authored schema | Structural contract for cards (signals, confounders, MCQs, sources). |
| **`evidence_card_example.json`** | Hand-crafted template (groundwater_stress) | Shows expected signal shapes and MCQ pattern before bulk generation. |
| **`diagnostic_signals[]`** | Claude + paper chunks, **constrained** by framework variable list | Quantitative/trend expressions use `available` vars; `not_available` vars may be qualitative-only. |
| **`missing_variable_questions[]`** | Claude, **only for framework `not_available` vars** | Prompt rule: do not ask about vars marked `available`. Wording and `how_answer_updates_diagnosis` from literature + pathway logic. |
| **`overall_reasoning_note`** | Claude (initial); revised in maintenance | Human-readable confirmation guidance. **Not authoritative at runtime** once `confirmation_policy` exists. |
| **`confirmation_policy`** | **`derive_confirmation_policy.py`** parses note + signal metadata → structured JSON; then **human corrections** via `apply_policy_corrections.py` / Revise Cards | **Runtime source of truth** for confirm vs uncertain vs confidence (`runtime/services/confirmation_policy.py`). Original card prompt did **not** require this field. |
| **`choices[].effects.signals`** | `wire_follow_up_signals.py` templates + human review | Structured MCQ → signal overlay; replaces excerpt guessing from prose. |
| **`variable_registry.json`** | Post-hoc normalization layer | Canonicalizes names, nested shapes, aliases — **not** the original gap-discovery mechanism. |

```mermaid
flowchart TD
  CSO[CSO case studies + literature] --> FW[diagnosis_framework.json]
  Excel[CoRE Excel audit — Plan 09] --> DD[data_dictionary_v2.json]
  FW -->|"diagnostic_variables + availability"| DD
  DD --> REG[variable_registry + assembler]
  FW --> PQ[pathway_queries.json]
  PQ --> Papers[Paper corpus]
  Papers --> EC[generate_evidence_cards.py]
  FW --> EC
  DD --> EC
  EC --> Norm[normalize expressions]
  Norm --> Pol[derive_confirmation_policy]
  Pol --> Align[align prose to policy]
  Align --> Refine[human prose refinement]
  Refine --> Runtime[reload + smoke test]
```

**Three kinds of `not_available` (dictionary + framework must agree):**

| Kind | Example | Meaning |
|------|---------|---------|
| **Truly absent from CoRE** | `borewell_density`, `ntfp_species_presence` | Needed for diagnosis; elicit via MCQ at runtime |
| **In Excel but not ingested** | `well_depth_m` (`source_policy: not_ingested_from_core`) | Column exists; pipeline excludes unreliable data |
| **Runtime-derived only** | `cumulative_g_mm` | Computed at eval time; not a follow-up target |

---

## Human curation map

Automated scripts handle bulk work; these steps **require human judgment** and should not be skipped.

| Step | What to curate | Why automation is insufficient |
|------|----------------|--------------------------------|
| **0.0** | Confirm Plan 09 complete for new Excel fields | Ingest mappings and availability flags need domain + data QA |
| **0.1** | Framework pathway: description, variables, rationales, solutions | Mechanistic hypotheses come from case studies and literature, not scripts |
| **0.1** | Mark `available` vs `not_available` per variable | Requires comparing pathway needs to dictionary/Excel audit |
| **0.2** | `pathway_queries.json` search strings | Keyword quality drives paper relevance |
| **2** | `fetch_manifest.json` → `include_in_corpus` | Title/abstract screening for causal mechanism fit |
| **5** | Spot-check generated cards per cluster | Signal thresholds, confounders, aquifer/AER tags |
| **5b** | Review normalizer dry-run diffs | Some expressions need hand rewrite, not regex |
| **5c** | `policy_corrections.json` / Revise Cards policy edits | Derived policy often mis-parses “≥2 of …” rules |
| **5c** | MCQ `effects.signals` and `normalized` shapes | Template wiring is a starting point; pathway-specific semantics need review |
| **5d** | Prose tail after policy-aligned opening | Contextual distinguish-from / intervention prose stays human-authored |
| **6c–6d** | Chart specs and panel trigger labels | UX and domain presentation |
| **7** | Smoke test queries and expected pathways | End-to-end retrieval and diagnosis sanity |

---

## Current architecture (post-normalization)

| Layer | Source of truth | Notes |
|-------|-----------------|-------|
| Variable names | `metadata/data_dictionary_v2.json` + `runtime/services/variable_registry.py` | Canonical names; legacy aliases rewritten at eval time |
| Framework variables | `metadata/diagnosis_framework.json` | `availability: available \| not_available` |
| Mongo paths | `scripts/ingest_excel.py` normalizers | Drought nested keys canonicalized on ingest/backfill |
| Assembly | `runtime/services/assembler.py` → `VARIABLE_RESOLVERS` | Exposes canonical keys in `present_variables` |
| Signal eval | `runtime/services/signal_evaluator.py` | Backend pre-eval before LLM; respects `active` and `confirmation_policy` |
| Reasoner | `runtime/services/reasoner.py` | Injects `[SIGNAL EVALUATION RESULTS]`; LLM interprets, does not re-run Python |
| Confirmation | `runtime/services/confirmation_policy.py` | Structured `confirm_when` / `confidence_when` on each card |
| Follow-ups | `runtime/services/diagnosis_revision.py` + `follow_up_effects.py` | MCQ `choices[].effects.signals` (primary); prose fallback |
| Retrieval | `runtime/services/retriever.py` | Pathway tags + AER tags + semantic embedding text |
| Tehsil context | `runtime/services/tehsil_refs.py` | Session tehsil + multi-tehsil `mws_data.tehsils[]` |
| Context clusters | `metadata/context_clusters.json` | 17 clusters (`001`–`017`); sync via `sync_context_clusters.py` |

**Rule:** Every new `availability: available` framework variable must resolve through Plan 09 → registry → ingest → assembler before expecting valid card expressions or good diagnosis.

---

## Naming convention (use everywhere)

| Layer | Format | Example |
|--------|--------|---------|
| Framework JSON | `ProductionSystem.observed_stresses.stress.causal_pathways.pathway` | `NTFP_Forest_Biodiversity.ntfp_decline.forest_degradation` |
| Pipeline keys | `{production}__{stress}__{pathway}` (lowercase) | `ntfp_forest_biodiversity__ntfp_decline__forest_degradation` |
| Evidence card ID | pipeline key + `__{cluster_suffix}` | `…__forest_degradation__001` |

**Framework note:** In `diagnosis_framework.json`, `low_income` is a separate **observed stress** under `Socio_Economic`, not a pathway under `economic_hardship`. Use:

- `socio_economic__economic_hardship__multi_sector_vulnerability`
- `socio_economic__low_income__small_landholding` (not `economic_hardship → low_income`)

---

## End-to-end flow

```mermaid
flowchart TD
  P09[Plan 09: dictionary + ingest + registry] --> A[Phase 0: Framework enrichment + data audit]
  A --> B[Phase 1: fetch_papers --dry-run]
  B --> C[Phase 2: Human review fetch_manifest]
  C --> D[Phase 3: Download PDFs]
  D --> E[Phase 4: chunk_and_embed]
  E --> F[Phase 5: generate_evidence_cards]
  F --> G[Phase 5b: Normalize expressions + reload]
  G --> H[Phase 5c: Derive confirmation_policy + follow-up effects]
  H --> I[Phase 5d: Align prose to policy + expressions]
  I --> J[Phase 5e: Human prose refinement optional]
  J --> K[Phase 6: Runtime + frontend wiring]
  K --> L[Phase 7: Audit gates + smoke test]
```

---

## Phase 0 — Framework enrichment & data readiness

**Goal:** The pathway exists in metadata with complete variable coverage; every `available` variable is ingestible and resolvable.

### 0.0 Prerequisite — data layer (Plan 09)

If the pathway will use **new or renamed CoRE Excel fields**, complete [09-excel-source-update.md](./09-excel-source-update.md) **before** editing the framework:

- `data_dictionary_v2.json` entry with `availability: available` and `source_sheet` / `source_column`
- Ingest parser + re-ingest affected tehsils
- Registry + assembler resolver
- `audit_variable_registry.py` clean

If the pathway needs **diagnostic variables not in CoRE**, add them to the dictionary first with `availability: not_available` (and `follow_up_eligible: true` when users should be asked), then reference them from the framework.

### 0.1 Add pathway to `metadata/diagnosis_framework.json` 👤

**Human curation — core step.**

- `description`, `diagnostic_variables` (each with `variable`, `rationale`, `availability`), `solutions`, optional `case_study_examples`
- Rationales should cite **why** the variable confirms or rules out the pathway (mechanism from case studies / literature)
- Mark `available` only when dictionary + ingest + assembler can supply the value
- Mark `not_available` for genuine gaps (see lineage table above) — these become MCQ targets in Phase 5
- Use **canonical variable names** from `data_dictionary_v2.json` (see plan 06)

### 0.2 Add search queries to `metadata/pathway_queries.json` 👤

- One entry per pipeline key, 8–12 India-specific queries stratified across aquifer types and agro-ecological contexts
- **Removed (2026-06):** `ntfp_forest_biodiversity__ntfp_decline__land_degradation`

### 0.3 Reload framework to MongoDB

```powershell
.\.venv\Scripts\python.exe scripts\load_metadata_to_mongo.py
```

### 0.4 Excel / ingest gate (if not already done in Plan 09)

```powershell
.\.venv\Scripts\python.exe scripts\verify\verify_ingest.py
.\.venv\Scripts\python.exe scripts\verify\audit_excel_core_stack.py --from-active
```

### 0.5 Variable registry audit (mandatory before card work)

```powershell
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py
```

**Output:** `data/audits/variable_naming_<date>.json`

| Severity | Action |
|----------|--------|
| **BLOCKER** | Unknown identifier in card expression → fix registry, ingest, assembler, or expression |
| **SHAPE** | Wrong type usage (`[-1]` on static var) → rewrite expression |
| **NESTED** | Wrong drought sub-field → use registry `source_key_map` / nested schema |
| **ALIAS** | Legacy name mappable → run normalizer or update card |

### 0.6 Resolver spot-check for the new pathway

```powershell
.\.venv\Scripts\python.exe scripts\verify\spot_check_resolvers.py --uid <mws_uid>
```

Add missing resolvers in `runtime/services/assembler.py` (or extend `variable_registry.py` helpers). Village aggregates and facility distances are enriched in `runtime/services/mws_enrich.py` at read time.

### 0.7 Optional: auto-add framework variables from card expressions

**Use only after Phase 5 if cards reference vars missing from framework** — not as a substitute for Phase 0.1:

```powershell
.\.venv\Scripts\python.exe scripts\patch_framework_expression_vars.py --dry-run
.\.venv\Scripts\python.exe scripts\patch_framework_expression_vars.py --apply
```

Review additions manually — do not blindly mark everything `available`.

---

## Phase 1 — Search for papers (metadata only)

**Script:** `scripts/fetch_papers.py`  
**Inputs:** `metadata/pathway_queries.json`, OpenAlex (+ optional Semantic Scholar)

```powershell
.\.venv\Scripts\python.exe scripts\fetch_papers.py `
  --pathway-prefix ntfp_forest_biodiversity__ntfp_decline --dry-run

.\.venv\Scripts\python.exe scripts\fetch_papers.py `
  --pathway-prefix socio_economic --dry-run

# Or one pathway at a time
.\.venv\Scripts\python.exe scripts\fetch_papers.py `
  --pathway ntfp_forest_biodiversity__ntfp_decline__forest_degradation --dry-run
```

**Defaults:** `--max-per-pathway 25` candidates per pathway.

**Outputs:**

- `data/papers/metadata/<paper_id>.json`
- `data/papers/fetch_manifest.json` (merges with existing corpus; **preserves** prior `include_in_corpus` flags)

**Expect noise:** Keyword search will surface tangentially related papers. Phase 2 is mandatory.

---

## Phase 2 — Human review (`include_in_corpus`) 👤

Open `data/papers/fetch_manifest.json`. For each new paper, check `title`, `abstract`, `discovered_via_query`, `pathway_tags`. Set **`include_in_corpus`: `true`** only if the paper supports the causal mechanism.

```powershell
.\.venv\Scripts\python.exe scripts\verify\verify_papers.py
.\.venv\Scripts\python.exe scripts\validate_manifest.py   # must pass before download
```

**Preserve decisions:** Back up exclusions to `data/papers/include_in_corpus_exclusions.json`. Re-apply after fetch re-runs:

```powershell
.\.venv\Scripts\python.exe scripts\restore_manifest_exclusions.py
```

**Do not proceed to download until validation is clean.**

---

## Phase 3 — Download PDFs

```powershell
.\.venv\Scripts\python.exe scripts\fetch_papers.py --download-selected
.\.venv\Scripts\python.exe scripts\sync_manifest_pdfs.py
```

Only papers with `include_in_corpus: true` are downloaded. Typical OA success ~60%.

---

## Phase 4 — Chunk & embed papers

```powershell
.\.venv\Scripts\python.exe scripts\chunk_and_embed.py --dry-run
.\.venv\Scripts\python.exe scripts\chunk_and_embed.py --limit 1
.\.venv\Scripts\python.exe scripts\chunk_and_embed.py
.\.venv\Scripts\python.exe scripts\verify\verify_chunks.py
.\.venv\Scripts\python.exe scripts\verify\audit_chunk_coverage.py
```

Upserts into MongoDB `paper_chunks` (resumable; skips existing `paper_id`s).

---

## Phase 5 — Generate evidence cards

Claude receives the framework pathway's `diagnostic_variables` list (with availability), the data dictionary, paper chunks, and schema. It does **not** invent the gap list — `missing_variable_questions` are required only for vars marked `not_available` in the framework.

```powershell
.\.venv\Scripts\python.exe scripts\generate_evidence_cards.py `
  --pathway-prefix ntfp_forest_biodiversity__ntfp_decline --dry-run

.\.venv\Scripts\python.exe scripts\generate_evidence_cards.py `
  --pathway-prefix ntfp_forest_biodiversity__ntfp_decline --limit 1

.\.venv\Scripts\python.exe scripts\generate_evidence_cards.py `
  --pathway-prefix ntfp_forest_biodiversity__ntfp_decline

.\.venv\Scripts\python.exe scripts\generate_evidence_cards.py `
  --pathway-prefix socio_economic
```

**Semantic aliases:** Card embeddings use alias-augmented text from `metadata/semantic_aliases.json` (`scripts/lib/card_embedding_text.py`).

**Produces:** one card per **pathway × context cluster** (**17 clusters** in `CONTEXT_CLUSTERS` / `metadata/context_clusters.json`); raw JSON under `data/evidence_cards/raw/`; MongoDB `evidence_cards` with embeddings.

**Current corpus:** 8 pathways × 17 clusters = **136 cards** (agriculture water-scarcity ×4, NTFP ×2, socio-economic ×2).

**Spot-check each card** 👤:

- `causal_pathway` matches pipeline key
- `diagnostic_signals[].condition.expression` uses **registry-canonical** names
- `missing_variable_questions` only for `not_available` framework variables (not for `available` vars)
- `aer_tags` / aquifer tags sensible for retrieval
- `overall_reasoning_note` states confirm-when rules in prose (policy field may be absent until Phase 5c)
- MCQ choices have `question_mode`, `normalized`, and `effects.signals` where applicable

### Phase 5b — Expression normalization & reload (mandatory)

Cards from Claude often need deterministic rewrites before production:

```powershell
# Preview rewrites
.\.venv\Scripts\python.exe scripts\maintenance\normalize_evidence_card_expressions.py --dry-run

# Apply to raw JSON
.\.venv\Scripts\python.exe scripts\maintenance\normalize_evidence_card_expressions.py --apply

# Reload Mongo + re-embed
.\.venv\Scripts\python.exe scripts\reload_evidence_cards.py

# Re-run registry audit
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py
```

**Prompt QA:**

```powershell
.\.venv\Scripts\python.exe scripts\maintenance\audit_evidence_card_prompts.py
```

**After alias / embedding text changes:**

```powershell
.\.venv\Scripts\python.exe scripts\maintenance\preview_card_embedding_text.py --prefix <pathway> --show-legacy
.\.venv\Scripts\python.exe scripts\reembed_evidence_cards.py --apply
```

Review normalizer dry-run output 👤 before `--apply` when expressions are novel for the pathway.

### Phase 5c — Confirmation policy & follow-up effects (Plan 13 — mandatory for new cards)

**How `confirmation_policy` is built:** The original generation prompt does not require this field. Claude writes **`overall_reasoning_note`** prose (“confirm when ≥2 of …”). `derive_confirmation_policy.py` regex-parses that note plus signal metadata into structured `confirm_when` / `confidence_when` JSON. Human reviewers then correct misparses via Revise Cards, `metadata/policy_corrections.json`, and `apply_policy_corrections.py`. At runtime, **`confirmation_policy` is authoritative** — not the note.

```powershell
# Derive confirmation_policy from signals + overall_reasoning_note
.\.venv\Scripts\python.exe scripts\maintenance\derive_confirmation_policy.py --prefix <pathway>

# Wire MCQ choice → signal effects (pathway-specific template)
.\.venv\Scripts\python.exe scripts\maintenance\wire_follow_up_signals.py --prefix <pathway> --dry-run
.\.venv\Scripts\python.exe scripts\maintenance\wire_follow_up_signals.py --prefix <pathway> --apply

# Sync cluster metadata for signal viewer / API
.\.venv\Scripts\python.exe scripts\maintenance\sync_context_clusters.py

# Audits
.\.venv\Scripts\python.exe scripts\verify\audit_confirmation_policy.py --write-report
.\.venv\Scripts\python.exe scripts\verify\audit_follow_up_effects.py --write-report
.\.venv\Scripts\python.exe scripts\verify\audit_mcq_normalized.py

.\.venv\Scripts\python.exe scripts\reload_evidence_cards.py
```

**Bulk policy review** 👤 (optional, local): `scripts/verify/generate_review_catalog.py` → edit gitignored `reports/review_unique_*.csv` → `apply_policy_corrections.py` / `propagate_follow_up_templates.py` per local `reports/REVIEW_WORKFLOW.md`.

**Signal editor:** `/signals` is **read-only** (Plan 11). Use raw JSON, Revise Cards, or CSV fingerprint workflow for edits — not the browser save UI.

### Phase 5d — Align prose to policy & expressions (mandatory before go-live)

**Order matters:** Align prose **after** policy is derived and corrected, not before. Default: **policy is authoritative**; note opening is rebuilt to match (see Plan 19).

```powershell
# Rebuild note opening from confirmation_policy; preserve contextual tail
.\.venv\Scripts\python.exe scripts\maintenance\align_overall_reasoning_notes.py --prefix <pathway>

# Optional: align qualitative_description to expressions where drifted
.\.venv\Scripts\python.exe scripts\maintenance\align_qualitative_descriptions.py

# Audit prose vs expressions
.\.venv\Scripts\python.exe scripts\maintenance\audit_expression_prose.py
.\.venv\Scripts\python.exe scripts\verify\audit_confirmation_policy.py --write-report

# If user-edit patches exist
.\.venv\Scripts\python.exe scripts\maintenance\sync_user_edit_patches_from_raw.py
.\.venv\Scripts\python.exe scripts\reload_evidence_cards.py
```

### Phase 5e — Human prose refinement (optional) 👤

After alignment, domain experts may polish:

- `diagnostic_signals[].explanation` and confounder distinguish-from text
- MCQ `question_to_user` wording for steward-facing clarity
- Contextual tail of `overall_reasoning_note` (interventions, local caveats)

Do **not** change confirm-when logic in prose without updating `confirmation_policy` first, then re-run Phase 5d.

---

## Phase 6 — Runtime & frontend wiring

### 6a. Variable assembly (`runtime/services/assembler.py`)

For each new pathway, ensure every `availability: available` variable has a resolver keyed by **canonical name**. Common families:

| Pathway family | Key variables |
|----------------|---------------|
| NTFP / forest | `lulc_tree_forest_ha`, `cd_total_deforestation_ha`, `cd_forest_to_farm_ha`, `cd_total_degradation_ha`, restoration ha fields, `organization_domains` |
| Socio-economic | `drought_weeks_severe`, NREGA counts, `cropping_intensity`, village aggregates, `dist_*_km` facility distances |
| Water / ag | SOGE, SWB, hydrological annual/seasonal, aquifer class |

Run `spot_check_resolvers.py` after changes.

### 6b. Follow-up signal wiring

See Phase 5c. Use `wire_follow_up_signals.py` as a **template** when adding new `missing_variable_questions` — adapt variable renames for your pathway rather than re-running the NTFP/socio batch blindly.

### 6c. Visualization spec (`metadata/reference_standards.json`) 👤

Add **`query_triggered_panel_updates`** entries so diagnosis highlights relevant charts. Add **`single_variable`** / **`variable_pairs`** chart specs if new chart types are needed.

### 6d. Frontend (`frontend/`) 👤

| File | Change |
|------|--------|
| `src/utils/panelUpdates.ts` | Human-readable labels for new `panel_updates` keys |
| `src/components/charts/MwsCharts.tsx` | Charts for new variables |
| `src/components/InfoPanel.tsx` | Wire charts into default or query-triggered sections |

Map UX (frozen diagnosis panel, cross-tehsil browse/restore) lives in `frontend/src/routes/DiagnosisApp.tsx` — no per-pathway changes usually needed.

**Feedback / signal viewer:** `frontend/src/routes/FeedbackPage.tsx`, `SignalEditorPage.tsx` — no per-pathway wiring unless adding new panel chart keys.

### 6e. Reasoner / signal evaluation (plan 07 — already in runtime)

- Backend evaluates bundle signals before LLM call (`evaluate_bundle_signals`)
- Follow-ups inject user answers into eval context (`diagnosis_revision.py`)
- Do **not** ask the LLM to re-run Python for signals with `status: ok`

After adding resolvers, re-test that follow-ups target genuinely missing fields only.

### 6f. AER retrieval coverage

After tagging cards with `aer_tags`:

```powershell
.\.venv\Scripts\python.exe scripts\maintenance\audit_aer_card_coverage.py
```

Set AER tags at generation time; use `scripts/maintenance/fetch_aer_geojson.py` + `backfill_mws_aer.py` when refreshing NBSS-LUP boundaries.

---

## Phase 7 — Verification checklist

### Corpus & cards

```powershell
.\.venv\Scripts\python.exe scripts\validate_manifest.py
.\.venv\Scripts\python.exe scripts\verify\verify_chunks.py
.\.venv\Scripts\python.exe scripts\verify\verify_evidence_cards.py
```

### Variable & signal gates (mandatory)

```powershell
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py
.\.venv\Scripts\python.exe scripts\verify\evaluate_signal_matrix.py
.\.venv\Scripts\python.exe scripts\verify\spot_check_resolvers.py --uid <mws_uid>
.\.venv\Scripts\python.exe scripts\verify\audit_confirmation_policy.py
.\.venv\Scripts\python.exe scripts\verify\audit_follow_up_effects.py
.\.venv\Scripts\python.exe scripts\verify\audit_mcq_normalized.py
```

**Signal matrix baseline:** 32 case-study MWS × all cards — **0 hard runtime errors** (see plan 07).

### Unit tests

```powershell
.\.venv\Scripts\python.exe scripts\test\test_variable_registry.py
.\.venv\Scripts\python.exe scripts\test\test_derived_variables.py
.\.venv\Scripts\python.exe scripts\test\test_signal_evaluator.py
.\.venv\Scripts\python.exe scripts\test\test_signal_evaluator_matrix.py
.\.venv\Scripts\python.exe scripts\test\test_expression_audit.py
.\.venv\Scripts\python.exe scripts\test\test_follow_up_effects.py
.\.venv\Scripts\python.exe scripts\test\test_confirmation_policy.py
.\.venv\Scripts\python.exe scripts\test\test_diagnosis_revision.py
.\.venv\Scripts\python.exe scripts\test\test_prompt_builder.py
.\.venv\Scripts\python.exe scripts\test\test_retrieval_and_followup.py
.\.venv\Scripts\python.exe scripts\test\test_retriever_aer.py
.\.venv\Scripts\python.exe scripts\test\test_panel_updates.py
.\.venv\Scripts\python.exe scripts\test\test_parse_json_response.py
```

### UI smoke test 👤

```powershell
cd runtime
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
# separate terminal:
..\.venv\Scripts\python.exe scripts\test\smoke_test_diagnosis.py
```

In the UI:

1. Select an MWS with relevant data
2. Run a problem description that should retrieve the new pathway
3. Confirm: correct pathways ranked, charts activate via `panel_updates`, follow-ups only for genuinely missing fields
4. Browse another tehsil/MWS during a run — left panel stays frozen; map restores after query/follow-up

---

## Worked example: five pathways (NTFP + Socio-Economic)

| # | Framework path | Pipeline key |
|---|----------------|--------------|
| 1 | NTFP → ntfp_decline → forest_degradation | `ntfp_forest_biodiversity__ntfp_decline__forest_degradation` |
| 2 | NTFP → ntfp_decline → encroachment | `ntfp_forest_biodiversity__ntfp_decline__encroachment` |
| 3 | ~~NTFP → ntfp_decline → land_degradation~~ | **Removed** |
| 4 | Socio → economic_hardship → multi_sector_vulnerability | `socio_economic__economic_hardship__multi_sector_vulnerability` |
| 5 | Socio → low_income → small_landholding | `socio_economic__low_income__small_landholding` |

**Suggested command sequence:**

```powershell
# 0. Data layer + framework (Plan 09 first if new Excel fields)
.\.venv\Scripts\python.exe scripts\load_metadata_to_mongo.py
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py

# 1–2. Fetch + human review
.\.venv\Scripts\python.exe scripts\fetch_papers.py --pathway-prefix ntfp_forest_biodiversity__ntfp_decline --dry-run
.\.venv\Scripts\python.exe scripts\fetch_papers.py --pathway-prefix socio_economic --dry-run
.\.venv\Scripts\python.exe scripts\validate_manifest.py

# 3–5c. Download → chunk → cards → normalize → policy + follow-ups
.\.venv\Scripts\python.exe scripts\fetch_papers.py --download-selected
.\.venv\Scripts\python.exe scripts\chunk_and_embed.py
.\.venv\Scripts\python.exe scripts\generate_evidence_cards.py --pathway-prefix ntfp_forest_biodiversity__ntfp_decline
.\.venv\Scripts\python.exe scripts\generate_evidence_cards.py --pathway-prefix socio_economic
.\.venv\Scripts\python.exe scripts\maintenance\normalize_evidence_card_expressions.py --apply
.\.venv\Scripts\python.exe scripts\reload_evidence_cards.py
.\.venv\Scripts\python.exe scripts\maintenance\derive_confirmation_policy.py
.\.venv\Scripts\python.exe scripts\maintenance\sync_context_clusters.py
.\.venv\Scripts\python.exe scripts\maintenance\wire_follow_up_signals.py --prefix socio_economic --apply

# 5d. Align prose to policy
.\.venv\Scripts\python.exe scripts\maintenance\align_overall_reasoning_notes.py
.\.venv\Scripts\python.exe scripts\verify\audit_confirmation_policy.py --write-report

# 6–7. Gates + smoke
.\.venv\Scripts\python.exe scripts\verify\audit_variable_registry.py
.\.venv\Scripts\python.exe scripts\verify\evaluate_signal_matrix.py
.\.venv\Scripts\python.exe scripts\verify\audit_confirmation_policy.py
.\.venv\Scripts\python.exe scripts\verify\audit_follow_up_effects.py
.\.venv\Scripts\python.exe scripts\maintenance\audit_aer_card_coverage.py
.\.venv\Scripts\python.exe scripts\test\smoke_test_diagnosis.py
```

---

## What stays unchanged vs what you touch each time

| Artifact | Every new pathway? | When |
|----------|-------------------|------|
| Plan 09 (dictionary, ingest, registry) | If new Excel fields | **Before** framework (Phase 0.0) |
| `diagnosis_framework.json` | Yes | Phase 0.1 — pathway + variables |
| `pathway_queries.json` | Yes | Phase 0.2 |
| `data_dictionary_v2.json` | If new Excel fields **or** new gap slots | Plan 09 or Phase 0.0 |
| `variable_registry.py` / resolvers | If new `available` variables | Plan 09 or Phase 0.6 |
| `fetch_manifest.json` | Grows; human review | Phase 2 |
| `paper_chunks` | Grows via scripts | Phase 4 |
| `evidence_cards` | Grows via scripts | Phase 5; **136** cards today (8 pathways × 17 clusters) |
| `confirmation_policy` | Per new card batch | Phase 5c derive + human corrections |
| `overall_reasoning_note` | Aligned then optionally refined | Phase 5d–5e |
| `reference_standards.json` | If new charts needed | Phase 6c |
| Frontend charts / InfoPanel | If new variables need visualization | Phase 6d |
| `wire_follow_up_signals.py` | Template — adapt per pathway | Phase 5c |
| `PREPROCESS.md` | Update when a production system is fully onboarded | After Phase 7 |

---

## Script inventory (maintained)

### Keep — verification gates

| Script | Role |
|--------|------|
| `verify/audit_variable_registry.py` | Registry ↔ framework ↔ assembler ↔ cards |
| `verify/evaluate_signal_matrix.py` | Full signal eval matrix (0 hard errors) |
| `verify/audit_confirmation_policy.py` | Policy vs signals / prose (Plan 13) |
| `verify/audit_follow_up_effects.py` | MCQ `effects.signals` coverage |
| `verify/audit_mcq_normalized.py` | MCQ `normalized` shape consistency |
| `verify/generate_review_catalog.py` | Local CSV catalogs + `REVIEW_WORKFLOW.md` (outputs gitignored) |
| `verify/audit_excel_core_stack.py` | Excel vs CoRE Stack API |
| `verify/spot_check_resolvers.py` | Per-MWS resolver spot check |
| `verify/verify_ingest.py` | Post-ingest sanity |
| `verify/verify_papers.py` | Manifest / PDF status |
| `verify/verify_chunks.py` | Chunk collection summary |
| `verify/audit_chunk_coverage.py` | Corpus chunk completeness |
| `verify/verify_evidence_cards.py` | Card counts / embeddings |

### Keep — maintenance

| Script | Role |
|--------|------|
| `maintenance/normalize_evidence_card_expressions.py` | Deterministic expression rewrites |
| `maintenance/audit_evidence_card_prompts.py` | Prompt / JSON staleness audit |
| `maintenance/audit_aer_card_coverage.py` | AER tag coverage |
| `maintenance/wire_follow_up_signals.py` | **Pathway induction** — bespoke follow-up → signal wiring |
| `maintenance/propagate_follow_up_templates.py` | **Bulk review** — fingerprint CSV → all matching cards |
| `maintenance/apply_policy_corrections.py` | **Bulk review** — `policy_corrections.json` → cards |
| `maintenance/derive_confirmation_policy.py` | Auto-generate `confirmation_policy` from signals + note |
| `maintenance/align_overall_reasoning_notes.py` | Align note opening to policy (Plan 19 Track B) |
| `maintenance/align_qualitative_descriptions.py` | Align qual prose to expressions (Plan 19 Track A) |
| `maintenance/audit_expression_prose.py` | Expression vs qual prose audit |
| `maintenance/sync_context_clusters.py` | Export `CONTEXT_CLUSTERS` → `metadata/context_clusters.json` |
| `maintenance/preview_card_embedding_text.py` | Pre-flight embed preview |
| `maintenance/backfill_mws_variable_names.py` | Drought key backfill (idempotent) |
| `maintenance/backfill_mws_tehsils.py` | Multi-tehsil membership backfill |
| `maintenance/backfill_mws_aer.py` | AER code point-in-polygon |
| `maintenance/fetch_aer_geojson.py` | Refresh NBSS-LUP GeoJSON |
| `maintenance/purge_pathway_from_mongo.py` | Retire a pathway |
| `maintenance/purge_excluded_chunks.py` | Drop excluded paper chunks |

### Archived (applied one-offs — `scripts/archive/maintenance/`)

| Script | Notes |
|--------|-------|
| `archive/maintenance/add_signal_active_flag.py` | Plan 11 — `active: true` on all signals (already applied) |
| `archive/maintenance/migrate_plan13_follow_ups.py` | Plan 13 S5d — re-run only if re-importing pre-Plan-13 card JSON |

### Removed (2026-06-19 cleanup)

| Script | Reason |
|--------|--------|
| `maintenance/strip_legacy_signal_fields.py` | Plan 13 Part D — already applied |
| `maintenance/apply_follow_up_mcq_templates.py` | Superseded by `propagate_follow_up_templates.py` |
| `maintenance/propagate_confirmation_policies.py` | Superseded by `apply_policy_corrections.py` |
| `maintenance/write_policy_review_doc.py` | One-shot doc generator |
| `scripts/mapwiki/` | Foreign tooling folder |

### Removed (obsolete one-offs)

| Script | Reason |
|--------|--------|
| `maintenance/patch_deccan_aer_tags.py` | Applied AER-3 patch for two card suffixes; superseded by generation-time tagging + `audit_aer_card_coverage.py` |
| `test/test_bundle_signal_eval.py` | Single-sample duplicate of `test_follow_up_signals.py` / `test_signal_evaluator.py` |

---

## Default script scopes (watch out)

`fetch_papers.py` and `generate_evidence_cards.py` default to `--pathway-prefix agriculture__water_scarcity`. Always pass an explicit `--pathway-prefix` or `--pathway` when inducting NTFP, socio, or other systems.

---

## Practical scope estimate (NTFP + Socio batch)

| Step | NTFP (2 pathways) + Socio (2) |
|------|-------------------------------|
| Paper metadata fetch | ~100 candidate records (25 × 4) |
| After review | ~30–50 included papers (typical) |
| Evidence cards | 4 pathways × **17 clusters** = **68 cards** |
| Claude API cost | Similar order to water-scarcity batch (~$3–8 depending on chunk volume) |
