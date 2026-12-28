# Linguistic Distance Analysis Feature

> **Status:** Current · **Updated:** 2026-09-03 · **Owner:** pinakes

> **Corrected 2026-09-03.** Every implementation path here named the Express tree the
> 80-cutover deleted; they are repointed at `services/api/src/pinakes/distance/` and
> `routers/linguistic_distance.py`. Three claims were wrong beyond the path: the route
> catalog listed **three** endpoints where the service serves **six**; the "Running Tests"
> command invoked `test-distance-calculation.ts`, a file that no longer exists (the
> uncollected `test-*.ts` scripts went in 900-dead-code-paydown US-2); and the UI section
> described dashboard wiring that has not been re-verified since the client was reorganised
> — see the note there. The **IPA+ subsection was reduced to a summary and a pointer**: it
> restated [`PHONETIC_WEIGHTING_ENHANCEMENT.md`](PHONETIC_WEIGHTING_ENHANCEMENT.md) weight
> for weight and number for number, and that document is the one home for it.

## Overview

A new feature has been added to pinakes that enables computational analysis of linguistic similarity between languages using the ASJP-based LDND (Levenshtein Distance Normalized Divided) algorithm with phonetic feature-based weighting for improved accuracy.

## What Was Implemented

### 1. Backend Service (`services/api/src/pinakes/distance/calculator.py`)

**Core Algorithms:**

- **Levenshtein Edit Distance** - Calculates the minimum number of insertions, deletions, and substitutions needed to transform one word into another
- **Normalized Levenshtein Distance (LDN)** - Levenshtein distance divided by the length of the longer string
- **LDND (Levenshtein Distance Normalized Divided)** - The gold standard from ASJP research that corrects for chance similarity by comparing same-meaning distances against different-meaning baselines
- **Phonetic Feature-Based Weighting** - Advanced distance calculation using articulatory phonetics to weight substitutions by phonetic similarity (e.g., p→b costs 0.2 vs p→s costs 0.8)

**Key Functions:**
- `calculate_pairwise_distance()` - Computes distance between two languages
- `calculate_distance_matrix()` - Generates a symmetric distance matrix for multiple languages
- `find_nearest_languages()` - Finds k most similar languages to a target
- `calculate_geographic_distance()` - Haversine formula for geographic distance
- `calculate_genealogy_distance()` - Tree distance through family hierarchy

The "enhanced" pairwise/nearest variants live beside it in
`services/api/src/pinakes/distance/enhanced.py`.

**Data Sources:**
- Uses ASJP phonetic encodings from your existing TSV lexicon data
- Falls back to raw word forms when ASJP not available
- Processes individual language files or main words.tsv

### 2. API Routes (`services/api/src/pinakes/routers/linguistic_distance.py`)

**Six endpoints** (the original three, plus `available-languages` and the two `enhanced`
variants):

```
POST /api/linguistic-distance/pairwise
Body: { language1Id: string, language2Id: string }
Returns: Detailed distance metrics including lexical, genealogical, and geographic

POST /api/linguistic-distance/matrix
Body: { languageIds: string[], metric: 'ldnd' | 'levenshtein', phoneticMode: 'asjp' | 'ipa' | 'ipa-weighted' | 'wordform' }
Returns: Symmetric distance matrix for visualization. 2–50 languages
         (MAX_MATRIX_LANGUAGES); more is a 400.

GET  /api/linguistic-distance/nearest/{languageId}?k=10
Returns: Top k most similar languages to target

GET  /api/linguistic-distance/available-languages
Returns: The languages with enough lexicon coverage to be compared

POST /api/linguistic-distance/enhanced/pairwise
GET  /api/linguistic-distance/enhanced/nearest/{languageId}
Returns: The same shapes over `pinakes.distance.enhanced`
```

### 3. UI Component (`web/src/components/linguistic-distance-analyzer.tsx`)

*The component is present and the four encoding modes below are the ones the API accepts.
The dashboard wiring described in §4 was **not** re-verified in the 2026-09-03 sweep — a
UI claim is a browser claim, and nothing here was opened in a browser.*

**Features:**

- Multi-select language picker with search
- Real-time distance calculation
- Four phonetic encoding modes:
  - **ASJP**: Simplified phonetic encoding (standard, balanced)
  - **IPA**: Precise phonetic transcription (unweighted)
  - **IPA+**: Phonetic feature-based weighting (most accurate for related languages)
  - **Spelling**: Orthographic similarity
- Two visualization modes:
  - **Matrix View**: Color-coded heatmap (green = similar, red = different)
  - **List View**: Sorted pairwise distances with interpretations
- CSV export functionality
- Educational info box explaining LDND
- Responsive design matching existing UI patterns

**User Experience:**
- Select 2+ languages from searchable list
- Click "Analyze Distances" to compute matrix
- View results as heatmap or sorted list
- Export to CSV for further analysis
- Tooltip interpretations on hover

### 4. Dashboard Integration

Added a new button in the header toolbar (Network icon) to launch the analyzer panel, positioned between the Word Comparison and Settings buttons.

## Test Results

The feature was validated with known language pairs:

| Language Pair | LDND Score | Interpretation | Result |
|---------------|------------|----------------|--------|
| **Spanish ↔ Portuguese** | 0.549 | Moderately Different | ✅ Expected (both Romance) |
| **Finnish ↔ Karelian** | 0.442 | Similar | ✅ Expected (both Finnic) |
| **English ↔ German** | 0.876 | Very Different | ⚠️ Higher than expected (both Germanic, but diverged significantly) |
| **Japanese ↔ Finnish** | 1.004 | Very Different | ✅ Expected (unrelated families) |

**Coverage:** All tested pairs had 100% concept coverage (1,016 compared words)

## How to Use

### In the UI:

1. Click the **Network icon** in the top-right header
2. Select 2 or more languages from the searchable list
3. Click **"Analyze Distances"**
4. View results in Matrix or List view
5. Export to CSV if needed

### Via API:

```bash
# Pairwise distance
curl -X POST http://localhost:3050/api/linguistic-distance/pairwise \
  -H "Content-Type: application/json" \
  -d '{"language1Id": "spa", "language2Id": "por"}'

# Distance matrix
curl -X POST http://localhost:3050/api/linguistic-distance/matrix \
  -H "Content-Type: application/json" \
  -d '{"languageIds": ["spa", "por", "fra", "ita"], "metric": "ldnd"}'

# Find nearest languages
curl http://localhost:3050/api/linguistic-distance/nearest/eng?k=10
```

### Running Tests:

```bash
uv run --all-packages pytest -q services/api/tests/test_linguistic_distance.py
```

*(The original `npx tsx test-distance-calculation.ts` named an uncollected script that
900-dead-code-paydown US-2 removed.)*

## Interpreting LDND Scores

| LDND Range | Interpretation | Example |
|------------|----------------|---------|
| 0.00 - 0.20 | Very Similar | Dialects or recently diverged |
| 0.20 - 0.40 | Similar | Closely related languages |
| 0.40 - 0.60 | Moderately Different | Same family, different branches |
| 0.60 - 0.80 | Different | Distant relatives |
| 0.80 - 1.00+ | Very Different | Unrelated or very divergent |

**Note:** LDND can exceed 1.0 when languages are more different than random chance would predict.

## Technical Details

### Algorithm Explanation

The LDND algorithm works in three steps:

1. **Same-Meaning Distances**: Calculate normalized Levenshtein distance for all word pairs that share the same meaning (e.g., "dog" in Language A vs "dog" in Language B)

2. **Different-Meaning Baseline**: Calculate normalized Levenshtein distance for random word pairs with different meanings to establish a baseline for chance similarity

3. **Normalization**: Divide same-meaning average by different-meaning average to correct for chance

This normalization is crucial because some languages might appear similar by chance (e.g., both have short words), and LDND corrects for this.

### Phonetic Feature-Based Weighting (IPA+)

The `ipa-weighted` mode replaces Levenshtein's flat substitution cost with an articulatory
one: consonants are described by manner, place and voicing, vowels by height, backness and
roundness, and a substitution costs how far apart the two descriptions are — so p→b (voicing
only) is cheap and p→s (manner *and* place) is not. It lives in
`services/api/src/pinakes/distance/phonetic.py`.

**The weight table, the four measured language pairs and the 10–21% accuracy claim are
documented once, in [`PHONETIC_WEIGHTING_ENHANCEMENT.md`](PHONETIC_WEIGHTING_ENHANCEMENT.md)**
— including when those numbers were taken and what they were taken against. This section used
to restate them, which is how two copies of one number drift apart.

### Performance Considerations

- **Pairwise calculations**: ~50-200ms per pair (depends on vocabulary size)
- **Matrix calculations**: O(n²) complexity, limited to 50 languages max
  (`MAX_MATRIX_LANGUAGES`; over the bound is a 400, not a truncation)
- **Caching**: Not yet implemented, but recommended for frequently-compared pairs
- **Parallel processing**: Not yet implemented, but would improve matrix calculation

### Data Quality Factors

**Confidence Score** is calculated based on:
- **Coverage**: Percentage of concepts with translations in both languages
- Higher coverage = higher confidence
- Formula: `min(1.0, coverage × 1.5)`

**Estimated Cognates**: Simple heuristic counting word pairs with LDN < 0.5

## Future Enhancements

### Potential Improvements (Not Implemented in MVP):

1. **Advanced Cognate Detection**
   - Implement LexStat algorithm for sound correspondence patterns
   - Use permutation tests to verify statistical significance

2. **~~Phonetic Distance~~** ✓ **IMPLEMENTED** (2025-12-24)
   - ✓ Weight edit operations by phonetic similarity
   - ✓ Use IPA transcriptions with phonetic features
   - Implemented as IPA+ mode with articulatory feature-based weighting

3. **Composite Distance Metric**
   - Combine lexical, genealogical, geographic, and temporal distances
   - User-adjustable weights

4. **Clustering & Visualization**
   - Hierarchical clustering dendrogram
   - Network graph with force-directed layout
   - Geographic map overlay with similarity links

5. **Performance Optimizations**
   - Cache precomputed distances in database
   - Parallel processing for matrix calculations
   - Progressive loading for large language sets

6. **Statistical Analysis**
   - Confidence intervals for distance estimates
   - Significance testing
   - Comparison with expert classifications

## Files Modified/Created

### Where it lives today:

- `services/api/src/pinakes/distance/calculator.py` - Core algorithm implementation
- `services/api/src/pinakes/distance/phonetic.py` - Phonetic feature database and weighted distance calculation
- `services/api/src/pinakes/distance/enhanced.py` - The `enhanced/*` variants
- `services/api/src/pinakes/routers/linguistic_distance.py` - the six endpoints
- `services/api/tests/test_linguistic_distance.py` - the live grading
- `web/src/components/linguistic-distance-analyzer.tsx` - UI component
- `web/src/pages/dashboard.tsx` - Integrated analyzer into UI

### As shipped, all since deleted:

`server/services/linguistic-distance-calculator.ts`, `server/services/phonetic-features.ts`,
`server/routes.ts`, and the uncollected scripts `test-distance-calculation.ts`,
`test-phonetic-weighting.ts`, `test-all-phonetic-modes.ts`.

### No Database Changes Required:
The feature uses existing TSV lexicon data with no schema modifications needed.

## References

- [Automated Similarity Judgment Program (ASJP)](https://en.wikipedia.org/wiki/Automated_Similarity_Judgment_Program)
- [Evaluating Linguistic Distance Measures (ScienceDirect)](https://www.sciencedirect.com/science/article/abs/pii/S0378437110003997)
- [Global-scale phylogenetic linguistic inference (Nature)](https://www.nature.com/articles/sdata2018189)
- [Sequence comparison in computational historical linguistics (Oxford Academic)](https://academic.oup.com/jole/article/3/2/130/5050100)

## License & Attribution

This implementation is based on published computational linguistics research from the ASJP consortium and uses established algorithms from the field. The LDND metric was developed by Holman et al. (2008) and has been widely validated in comparative linguistics research.

## Words of one origin

`GET /api/linguistic-distance/shared/{first}/{second}` (`pinakes/distance/correspondence.py`) says why two
languages are near. It learns which sound of one answers to which of the other from their shared meanings,
after LexStat (List 2012), and counts the words that then fit. The same is done with the meanings shuffled,
100 times, so the count for chance is measured. More than four times chance is asked for before two languages are said to share words: of 100 pairs with no known
contact 3 pass that, and with the most of the shufflings 13 did. Kinship is read from the record and never
concluded from the count. Set beside this are the 100 most basic and the 100 least
basic meanings of the NorthEuraLex ranking: kin share most in the first, neighbors in the second.

It gives likely origins and not proven ones, and does not mark single words as borrowed: hardly any word of
these lists has a borrowing on record. The page is `/?panel=distance`.
