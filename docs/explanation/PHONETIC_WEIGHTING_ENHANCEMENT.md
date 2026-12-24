# Phonetic Feature-Based Distance Weighting (IPA+)

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

> **This is the one home for IPA+.** `docs/archive/IMPLEMENTATION_SUMMARY.md` used to
> restate the same feature, the same four accuracy tables and the same cognate counts; it was
> reduced to a pointer and then archived on 2026-09-03, and its one unique section (the
> remaining items from the original ten recommendations) was moved here under *Future
> enhancements*. Two copies of one
> fact is the same defect as two implementations of one behaviour.

> **Corrected 2026-09-03.** Every module path below named the Express implementation, which
> the 80-cutover deleted. The live code is `services/api/src/pinakes/distance/phonetic.py`
> (352 lines, 83 IPA symbols), reached through `distance/calculator.py` and
> `routers/linguistic_distance.py`. **The two `test-*.ts` scripts this document listed as its
> validation no longer exist** — they were never collected by any runner and went in
> 900-dead-code-paydown US-2; the live grading is `services/api/tests/test_linguistic_distance.py`
> (40 tests). The measured numbers below are **left exactly as recorded** on the 2025-12-24
> run: they were not re-measured against the port, and re-dating a number nobody re-took is
> the failure mode this sweep exists to remove.

## Summary

Enhanced the linguistic distance calculator with phonetic feature-based weighting, providing 10-21% improvement in accuracy for closely related languages by recognizing that phonetically similar sound changes (like p→b) should cost less than dissimilar ones (like p→s).

## Implementation

### Core module: `services/api/src/pinakes/distance/phonetic.py`

*(Was `server/services/phonetic-features.ts`. The port transcribes the tables and weights rather than rederiving them, so the costs below are unchanged.)*

**Phonetic Feature Database:**

- 80+ IPA phonemes with full articulatory descriptions
- Consonants: manner, place, voicing
- Vowels: height, backness, roundness

**Weighted Distance Calculation:**

```python
phonetic_distance(phoneme1, phoneme2) -> float
  - Voicing difference: 0.2
  - Place of articulation: 0.3-0.7 (based on distance)
  - Manner of articulation: 0.4-1.0
  - Vowel height steps: 0.2 per step
  - Vowel backness: 0.3
  - Vowel roundness: 0.2

phonetic_levenshtein(text1, text2) -> float
  - Modified Levenshtein using weighted substitution costs

normalized_phonetic_levenshtein(text1, text2) -> float
  - Normalized by maximum string length
```

**Example Substitution Costs:**

| Substitution | Features Changed | Cost |
|--------------|------------------|------|
| p → b | voicing only | 0.2 |
| p → t | place (bilabial→alveolar) | 0.3 |
| p → k | place (bilabial→velar) | 0.5 |
| p → f | voicing + manner | 0.6 |
| p → s | manner + place | 0.8 |
| p → m | manner (plosive→nasal) | 0.4 |
| i → e | height (close→close-mid) | 0.2 |
| i → a | height (3 steps) + backness | 0.8 |

### Integration: `services/api/src/pinakes/distance/calculator.py`

**New Phonetic Mode:**

- Added `'ipa-weighted'` as 4th phonetic encoding option
- Uses `normalized_phonetic_levenshtein()` instead of standard `normalized_levenshtein()`
- Applied to both same-meaning and different-meaning distance calculations for consistency

**Updated Function Signatures:**

```python
calculate_ldnd(lang1_forms, lang2_forms, phonetic_mode="asjp") -> Record
calculate_pairwise_distance(lexicon, lang1, lang2, phonetic_mode="ipa") -> Record
calculate_distance_matrix(lexicon, languages, metric="ldnd", phonetic_mode="ipa") -> Record
```

`PHONETIC_MODES = ("asjp", "ipa", "ipa-weighted", "wordform")` is the single valid-mode
tuple; the port threads an explicit `lexicon` where the TypeScript closed over a module-level
loader, which is the only signature change.

### API: `services/api/src/pinakes/routers/linguistic_distance.py`

**Updated Matrix Endpoint:**

```
POST /api/linguistic-distance/matrix
Body: {
  languageIds: string[],
  metric: 'ldnd' | 'levenshtein',
  phoneticMode: 'asjp' | 'ipa' | 'ipa-weighted' | 'wordform'
}
```

Validation updated to include `'ipa-weighted'` in valid modes.

### UI Enhancement: `web/src/components/linguistic-distance-analyzer.tsx`

**New Button in Phonetic Encoding Selector:**

```tsx
<button onClick={() => setPhoneticMode('ipa-weighted')}>
  <div className="font-medium">IPA+</div>
  <div className="text-xs">Most accurate</div>
</button>
```

Changed grid from 3 columns to 4 columns (responsive: 2 on mobile, 4 on desktop).

## Test Results

### Swedish ↔ Danish

| Mode | LDND | Cognates | Improvement |
|------|------|----------|-------------|
| IPA (unweighted) | 0.7403 | 164 | baseline |
| **IPA+ (weighted)** | **0.6392** | **608** | **13.6% closer, +444 cognates** |

### Spanish ↔ Portuguese

| Mode | LDND | Cognates | Improvement |
|------|------|----------|-------------|
| IPA (unweighted) | 0.7118 | 195 | baseline |
| **IPA+ (weighted)** | **0.5614** | **672** | **21.1% closer, +477 cognates** |

### Russian ↔ Ukrainian

| Mode | LDND | Cognates | Improvement |
|------|------|----------|-------------|
| IPA (unweighted) | 0.7070 | 199 | baseline |
| **IPA+ (weighted)** | **0.6360** | **576** | **10.0% closer, +377 cognates** |

### Dutch ↔ German

| Mode | LDND | Cognates | Improvement |
|------|------|----------|-------------|
| IPA (unweighted) | 0.7484 | 201 | baseline |
| **IPA+ (weighted)** | **0.6450** | **621** | **13.8% closer, +420 cognates** |

### All Four Modes Comparison (Swedish ↔ Danish)

| Mode | LDND | Cognates | Description |
|------|------|----------|-------------|
| ASJP | 0.5785 | 430 | Simplified phonetic (standard) |
| IPA | 0.7263 | 164 | Precise phonetic (unweighted) |
| **IPA+** | **0.6383** | **608** | **Feature-weighted (best)** |
| Spelling | 0.4555 | 601 | Orthographic (misleading) |

## Why This Matters

**Linguistic Accuracy:**

Related languages undergo systematic sound changes. For example, Germanic languages show Grimm's Law shifts (p→f, t→θ, k→h). The weighted algorithm recognizes that these are small articulatory changes, not random substitutions.

**Better Cognate Detection:**

By reducing the cost of phonetically similar substitutions, the algorithm identifies 2-3× more cognates, which is critical for:

- Historical linguistics research
- Language family classification
- Etymology studies
- Automated cognate detection

**Interpretability:**

The weights correspond to actual phonetic processes documented in the linguistics literature:

- Voicing/devoicing (very common): 0.2
- Lenition (weakening): 0.4-0.6
- Complete manner changes (rare): 0.8-1.0

## Usage

### In the UI

1. Open the Linguistic Distance Analyzer (Network icon)
2. Select 2+ languages
3. Click the **IPA+** button (labeled "Most accurate")
4. Click "Analyze Distances"

### Via API

```bash
curl -X POST http://localhost:3050/api/linguistic-distance/matrix \
  -H "Content-Type: application/json" \
  -d '{
    "languageIds": ["swe", "dan", "nor"],
    "metric": "ldnd",
    "phoneticMode": "ipa-weighted"
  }'
```

### Programmatically

```python
from pinakes.distance.calculator import calculate_pairwise_distance

result = calculate_pairwise_distance(lexicon, swedish, danish, phonetic_mode="ipa-weighted")

print(result["lexical"]["ldnd"])
print(result["lexical"]["sharedCognates"])
```

## Technical Notes

**Performance:**

- IPA+ is ~20-30% slower than standard Levenshtein due to feature lookups
- Still fast enough for real-time UI (<200ms for typical language pair)
- No caching implemented yet

**Phoneme Coverage:**

- Covers ~80 IPA phonemes (most common ones)
- Unknown phonemes fall back to distance 1.0
- Could be extended to full IPA chart (~160 phonemes)

**Future enhancements:**

- Add language-specific phoneme inventories
- Implement context-sensitive weighting (e.g., word-initial vs word-final)
- Use machine learning to learn optimal weights from known language families
- Extend to suprasegmental features (tone, stress, length)

From the original ten recommendations, IPA+ was #1; these remain open (moved here from
`IMPLEMENTATION_SUMMARY.md`, now `docs/archive/`, on 2026-09-03, and **not** re-assessed — this is the list as it
stood, not a current plan):

- \#2 Borrowing filter using the etymologies table
- \#3 Word-stability weighting (Swadesh list)
- \#4 Sound-correspondence detection (LexStat)
- \#5 Cognate-set integration
- \#6 Sequence alignment (Needleman–Wunsch)
- \#7 Genealogical bootstrapping
- \#8 Temporal-depth estimation
- \#9 Phonological-complexity normalization
- \#10 Semantic-shift detection

## References

**Phonetic Feature Theory:**

- Chomsky & Halle (1968) - The Sound Pattern of English
- Clements & Hume (1995) - The Internal Organization of Speech Sounds
- IPA (2015) - International Phonetic Alphabet chart

**Distance Metrics in Linguistics:**

- Kondrak (2003) - Phonetic Alignment and Similarity
- List (2012) - LexStat: Automatic Detection of Cognates in Multilingual Wordlists
- Jäger (2013) - Phylogenetic Inference from Word Lists Using Weighted Alignment

**Applications:**

- Automated cognate detection
- Historical reconstruction
- Language family classification
- Measuring linguistic diversity

## Files

**Today:**

- `services/api/src/pinakes/distance/phonetic.py` (352 lines, 83 IPA symbols)
- `services/api/src/pinakes/distance/calculator.py` — the `ipa-weighted` branch
- `services/api/src/pinakes/routers/linguistic_distance.py` — `phoneticMode` validation
- `web/src/components/linguistic-distance-analyzer.tsx` — the 4-button layout
- `services/api/tests/test_linguistic_distance.py` — 40 tests, the live grading

**As shipped in 2025-12-24 (all deleted since):** `server/services/phonetic-features.ts`
(350 lines), `server/services/linguistic-distance-calculator.ts`, `server/routes.ts`, and the
uncollected scripts `test-phonetic-weighting.ts` / `test-all-phonetic-modes.ts`.

## What was verified, and when

The 10–21% improvement and the cognate counts were validated on four language pairs **on
2025-12-24, against the TypeScript implementation**. They have not been re-measured against
the Python port. The port transcribes the feature tables, the weights and both normalising
divisors rather than rederiving them, and `services/api/tests/test_linguistic_distance.py`
grades the behaviour — but "the port agrees with its spec" is a weaker claim than "the numbers
were re-taken", and only the first one has been made.
