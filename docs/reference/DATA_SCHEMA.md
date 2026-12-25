# pinakes corpus tables

> **Status:** Current · **Updated:** 2026-12-24 · **Owner:** pinakes

The files in `data/source/lexicons/` and the columns each one has. They are an import and
export of Wikibase, which is canonical, so nothing is edited here by hand. The node and edge
schema built from them is in [`canonical-schema.md`](canonical-schema.md).

`test/data-schema-doc.test.ts` compares the column lists below with the files.

Row counts are in the generated [coverage report](../explanation/coverage-report.md), and
sources and licences in [`ATTRIBUTION.md`](../explanation/ATTRIBUTION.md).

## Format

- Tab-separated UTF-8 with a header row. The first column is the row's id.
- An empty cell means nothing is recorded. It is never zero.
- Years are whole numbers, negative for BCE.
- Lists and objects are JSON inside the cell. A point is `{"lat": …, "lng": …}` or a
  pair, and the order of a pair depends on the table: `material-culture.tsv` puts latitude
  first and `foodway-events.tsv` longitude. Outlines are GeoJSON, longitude first.

## Links between tables

- Languages: columns such as `language_id`, `language_ids`, `associated_language_ids` and
  `associated_languages` point to `languages.tsv`. Some rows hold an ISO code or an English
  name in place of the id. The service resolves those in
  `services/api/src/pinakes/analytics/tsv.py`, and leaves a value as written when it is not
  certain which language is meant.
- Families: `family_id` and `associated_language_family_ids` point to `families.tsv`.
- Civilizations: `civilization_id` and `associated_civilization_ids` point to
  `civilizations.tsv`.
- Trees: `parent_id` points to another row of the same table.

## Provenance

Acquired rows carry some or all of `wikidata_qid`, `source_url`, `sources`, `retrieved_at`,
`confidence`, `license` and `curation_status`. The convergence check enforces attribution.

## Tables

### `archaeological-cultures.tsv`

Archaeological cultures.

`id`, `name`, `region`, `coordinates`, `boundary_geometry`, `time_period_start`, `time_period_end`, `time_period_label`, `subsistence_pattern`, `pottery_style`, `burial_practices`, `material_culture_traits`, `probable_language_family`, `probable_haplogroups`, `predecessor_culture_ids`, `successor_culture_ids`, `confidence`, `sources`, `description`, `wikidata_qid`, `source_url`, `retrieved_at`, `license`

### `archaeological-sites.tsv`

Excavated sites.

`id`, `name`, `coordinates`, `site_type`, `time_period_start`, `time_period_end`, `time_period_label`, `associated_language_ids`, `associated_culture_ids`, `associated_civilization_ids`, `excavation_status`, `findings`, `importance`, `confidence`, `sources`, `description`, `wikidata_qid`, `source_url`, `retrieved_at`, `license`

### `architectural-styles.tsv`

Architectural styles.

`id`, `name`, `style_period`, `origin_date`, `end_date`, `origin_coordinates`, `region`, `description`, `associated_civilizations`, `associated_languages`, `key_features`, `notable_examples`, `building_types`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`

### `art-style-evolutions.tsv`

How one art style led to another.

`id`, `from_tradition_id`, `to_tradition_id`, `transition_type`, `transition_date`, `description`, `key_changes`, `catalysts`, `license`

### `art-traditions.tsv`

Art traditions.

`id`, `name`, `category`, `style_period`, `origin_date`, `end_date`, `origin_coordinates`, `description`, `associated_civilizations`, `associated_languages`, `key_features`, `notable_examples`, `license`

### `battles.tsv`

Battles.

`id`, `name`, `date`, `coordinates`, `belligerents`, `outcome`, `casualties_estimate`, `significance`, `associated_language_changes`, `war_name`, `license`

### `building-types.tsv`

Building types.

`id`, `name`, `category`, `parent_type_id`, `description`, `historical_period`, `regions`, `associated_styles`, `structural_features`, `cultural_function`, `license`

### `city-layouts.tsv`

City plans.

`id`, `settlement_id`, `culture_profile_id`, `layout_type`, `key_features`, `street_pattern`, `water_management`, `fortification_type`, `estimated_area_hectares`, `description`, `reconstruction_notes`, `sources`, `license`

### `civilization-boundaries.tsv`

Dated outlines of civilizations.

`id`, `civilization_id`, `geometry`, `time_period_start`, `time_period_end`, `time_period_label`, `boundary_type`, `confidence`, `sources`, `notes`, `license`

### `civilizations.tsv`

Civilizations and states.

`id`, `name`, `native_name`, `time_period_start`, `time_period_end`, `time_period_label`, `associated_language_ids`, `writing_systems`, `political_structure`, `capital`, `population`, `haplogroup_ids`, `cuisine_id`, `sources`, `description`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `license`

### `cooking-techniques.tsv`

Cooking techniques.

`id`, `name`, `cuisine_id`, `category`, `coordinates`, `time_origin`, `time_end`, `description`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`

### `cuisine-items.tsv`

Dishes.

`id`, `cuisine_id`, `name`, `food_type`, `time_origin`, `time_end`, `license`

### `cuisines.tsv`

Cuisines.

`id`, `name`, `native_name`, `region`, `coordinates`, `associated_language_ids`, `time_origin`, `time_end`, `description`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`

### `cultural-lineages.tsv`

Links from one culture to another across domains.

`id`, `source_id`, `source_name`, `target_id`, `target_name`, `relationship_type`, `time_start`, `time_end`, `confidence`, `evidence_types`, `description`, `sources`, `license`

### `culture-events.tsv`

Dated events in a culture's history.

`id`, `culture_profile_id`, `year`, `lane`, `event_type`, `title`, `description`, `magnitude`, `sources`, `license`

### `culture-profiles.tsv`

Summary profile of a culture.

`id`, `name`, `alternate_names`, `civilization_id`, `archaeological_culture_id`, `time_period_start`, `time_period_end`, `region`, `summary_description`, `social_organization`, `subsistence_type`, `urbanism_level`, `population_estimate`, `technology_level`, `associated_language_ids`, `associated_religion_ids`, `associated_writing_system_ids`, `associated_art_tradition_ids`, `associated_music_tradition_ids`, `associated_cuisine_id`, `associated_architectural_style_ids`, `associated_literary_tradition_ids`, `notable_settlements`, `image_gallery_tags`, `sources`, `license`

### `daily-life.tsv`

Daily life.

`id`, `culture_profile_id`, `category`, `title`, `description`, `social_class`, `gender_context`, `age_group`, `season`, `time_period_start`, `time_period_end`, `sources`, `license`

### `dance-traditions.tsv`

Dance traditions.

`id`, `name`, `native_name`, `region`, `coordinates`, `time_origin`, `time_end`, `associated_language_ids`, `dance_type`, `associated_music_tradition_ids`, `costumes`, `key_movements`, `cultural_significance`, `description`, `sources`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `license`

### `deities.tsv`

Deities.

`id`, `name`, `native_name`, `pantheon`, `domain`, `gender`, `syncretism_links`, `associated_religion_ids`, `associated_language_ids`, `time_origin`, `time_end`, `coordinates`, `description`, `sources`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `license`

### `empire-phases.tsv`

Dated phases of an empire.

`id`, `empire_id`, `name`, `phase`, `time_start`, `time_end`, `time_label`, `geometry`, `capital`, `territory_km2`, `population`, `key_event`, `successor_id`, `predecessor_id`, `associated_language_ids`, `sources`, `notes`, `license`

### `empires-timeline.tsv`

Empires on the timeline.

`id`, `empire_id`, `empire_name`, `year`, `event_type`, `territory_change`, `capital`, `population_estimate`, `ruler`, `government_type`, `vassal_states`, `rival_empires`, `associated_language_ids`, `description`, `license`

### `etymology-relations.tsv`

Links between word forms. A row reads older to newer: the source word is the one the target word came from (`modor` ang → `mother` eng). `cognate` rows have no older side, and some `calque` rows are the wrong way round (`petit déjeuner` fra → `breakfast` eng), so nothing reads a direction from those.

`id`, `source_word`, `source_language`, `target_word`, `target_language`, `relation_type`, `license`

### `families.tsv`

Language families and their tree.

`id`, `name`, `parent_id`, `description`, `taxonomic_level`, `region`, `total_speakers`, `language_count`, `license`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `glottocode`, `curation_status`

### `foodway-events.tsv`

Dated events in food history.

`id`, `name`, `food_item`, `origin_region`, `origin_coordinates`, `destination_region`, `destination_coordinates`, `date`, `mechanism`, `associated_route_id`, `description`, `cultural_impact`, `license`

### `genai-prompts.tsv`

Stored prompts. Empty.

`id`, `entity_type`, `entity_id`, `prompt_text`, `scene_type`, `style`, `generated_at`, `status`, `license`

### `grammar-features.tsv`

Grammar profile of a language.

`id`, `language_id`, `word_order`, `morphological_type`, `case_system`, `gender_system`, `number_system`, `tense_aspect_mood`, `agreement_system`, `negation_strategy`, `question_formation`, `relative_clause_strategy`, `noun_class_count`, `verb_valency_changes`, `evidentiality`, `ergativity`, `license`

### `haplogroups.tsv`

Haplogroups and their tree.

`id`, `name`, `parent_id`, `haplogroup_type`, `description`, `associated_language_family_ids`, `associated_civilization_ids`, `geographic_origin`, `time_origin`, `sources`, `license`

### `ingredient-origins.tsv`

Where an ingredient was domesticated.

`id`, `name`, `cuisine_id`, `origin_region`, `coordinates`, `time_origin`, `time_end`, `native_name`, `description`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`

### `innovations.tsv`

Inventions and techniques.

`id`, `name`, `category`, `culture_profile_ids`, `year_invented`, `region_of_origin`, `description`, `diffusion_path`, `related_innovations`, `associated_languages`, `sources`, `license`

### `kinship-systems.tsv`

Kinship systems.

`id`, `system_type`, `language_ids`, `terminology`, `descent_rule`, `residence_rule`, `associated_civilizations`, `license`

### `language-contacts.tsv`

Contact between two languages.

`id`, `source_language_id`, `target_language_id`, `contact_type`, `time_period`, `region`, `features_transferred`, `example_features`, `intensity`, `license`

### `language-range-polygons.tsv`

Published outlines of where a language is spoken.

`id`, `language_id`, `family_id`, `geometry`, `range_type`, `time_period_start`, `time_period_end`, `time_period_label`, `confidence`, `sources`, `notes`, `license`, `wikidata_qid`, `source_url`, `retrieved_at`

### `language-ranges.tsv`

Hand-drawn, approximate language ranges.

`id`, `language_id`, `family_id`, `geometry`, `range_type`, `time_period_start`, `time_period_end`, `time_period_label`, `confidence`, `sources`, `notes`, `license`

### `languages.tsv`

Languages.

`id`, `name`, `native_name`, `iso639_1`, `iso639_2`, `family_id`, `parent_language_id`, `region`, `countries`, `native_speakers`, `total_speakers`, `status`, `time_origin`, `time_end`, `classification`, `writing_system`, `is_historical_variant`, `is_dialect`, `chronological_order`, `historical_context`, `latitude`, `longitude`, `confidence`, `endangerment_status`, `retrieved_at`, `source_url`, `sources`, `wikidata_qid`, `glottocode`, `license`, `curation_status`

### `literary-traditions.tsv`

Literary traditions.

`id`, `name`, `region`, `origin_date`, `end_date`, `origin_coordinates`, `associated_language_ids`, `genre_focus`, `key_themes`, `description`, `notable_authors`, `influences`, `sources`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `license`

### `literary-works.tsv`

Literary works.

`id`, `title`, `author`, `tradition_id`, `language_id`, `date_composed`, `date_published`, `genre`, `form`, `description`, `significance`, `original_script`, `coordinates`, `license`

### `material-culture.tsv`

Artefacts and artefact types.

`id`, `name`, `category`, `origin_date`, `origin_coordinates`, `spread_data`, `description`, `associated_languages`, `significance`, `license`

### `media-assets.tsv`

Images and other media.

`id`, `entity_type`, `entity_id`, `media_type`, `url`, `title`, `description`, `source`, `license`, `attribution`, `mime_type`, `width`, `height`, `tags`, `date_added`

### `migration-routes.tsv`

Migrations.

`id`, `name`, `route_type`, `waypoints`, `start_date`, `end_date`, `peoples`, `associated_languages`, `description`, `consequences`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`

### `music-traditions.tsv`

Music traditions.

`id`, `name`, `native_name`, `region`, `coordinates`, `time_origin`, `time_end`, `associated_language_ids`, `instruments`, `scales`, `rhythmic_patterns`, `related_traditions`, `description`, `sources`, `license`

### `musical-instruments.tsv`

Musical instruments.

`id`, `name`, `native_name`, `instrument_family`, `origin_region`, `coordinates`, `time_origin`, `construction_materials`, `playing_technique`, `associated_tradition_ids`, `associated_language_ids`, `description`, `sources`, `license`

### `myth-motifs.tsv`

Myth motifs.

`id`, `name`, `motif_type`, `atu_index`, `description`, `examples`, `associated_religion_ids`, `associated_deity_ids`, `geographic_distribution`, `time_depth`, `sources`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `license`

### `narratives.tsv`

Guided stories.

`id`, `title`, `description`, `steps`, `license`

### `phonological-inventories.tsv`

Sound inventory of a language.

`id`, `language_id`, `consonants`, `vowels`, `tones`, `phonotactic_patterns`, `syllable_structure`, `stress_system`, `license`

### `religions.tsv`

Religions.

`id`, `name`, `native_name`, `religion_type`, `origin_region`, `coordinates`, `time_origin`, `time_end`, `sacred_texts`, `associated_language_ids`, `deity_pantheon`, `ritual_practices`, `description`, `sources`, `license`

### `rivers-and-waters.tsv`

Rivers, lakes and seas.

`id`, `name`, `alternate_names`, `water_type`, `coordinates`, `length_km`, `region`, `time_start`, `time_end`, `historical_importance`, `associated_civilizations`, `associated_languages`, `modern_name`, `description`, `license`

### `sample-texts.tsv`

Sample texts.

`id`, `language_id`, `title`, `text`, `transliteration`, `translation_en`, `source`, `date_composed`, `genre`, `script`, `license`

### `settlements.tsv`

Settlements.

`id`, `name`, `alternate_names`, `latitude`, `longitude`, `type`, `culture_id`, `civilization_id`, `founded_year`, `abandoned_year`, `peak_population`, `notable_features`, `associated_languages`, `modern_name`, `region`, `license`

### `social-organization.tsv`

Social organization.

`id`, `name`, `culture_or_language`, `region`, `political_structure`, `stratification_type`, `subsistence_pattern`, `marriage_system`, `descent_system`, `residence_pattern`, `kinship_terminology`, `property_inheritance`, `gender_roles`, `age_grades`, `clan_or_moiety_system`, `time_origin`, `time_end`, `notes`, `license`

### `social-structures.tsv`

Social structures.

`id`, `culture_profile_id`, `structure_type`, `name`, `description`, `key_roles`, `inheritance_pattern`, `decision_making`, `related_kinship_system_id`, `time_period_start`, `time_period_end`, `sources`, `license`

### `sound-changes.tsv`

Sound changes.

`id`, `name`, `family_id`, `source_language_id`, `target_language_id`, `change_rule`, `environment`, `date_range`, `examples`, `related_changes`, `license`

### `trade-goods.tsv`

Trade goods.

`id`, `name`, `category`, `origin_region`, `origin_coordinates`, `trade_routes`, `time_period`, `economic_significance`, `associated_languages`, `license`

### `trade-routes.tsv`

Trade routes.

`id`, `name`, `route_type`, `waypoints`, `start_date`, `end_date`, `traded_goods`, `key_cities`, `controlling_powers`, `associated_languages`, `description`, `economic_impact`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`

### `urheimat-hypotheses.tsv`

Proposed homelands of a family.

`id`, `language_family_id`, `hypothesis_name`, `proposed_region`, `proposed_coordinates`, `proposed_boundary`, `time_range_start`, `time_range_end`, `supporting_evidence`, `competing_hypotheses`, `scholarly_consensus_level`, `key_proponents`, `sources`, `license`

### `verb-paradigms.tsv`

Verb conjugations.

`id`, `language_id`, `verb_concept`, `infinitive_form`, `conjugation_table`, `irregular`, `complexity_score`, `notes`, `license`

### `words.tsv`

Word lists.

`Language_ID`, `Glottocode`, `Concept_ID`, `Word_Form`, `rawIPA`, `IPA`, `ASJP`, `List`, `Dolgo`, `Next_Step`, `license`

### `words-base.tsv`

Basic word list.

`number`, `position_in_ranking`, `ranking_value`, `id_nelex`, `gloss_en`, `gloss_ru`, `annotation_en`, `annotation_en`, `annotation_ru`, `concepticon`, `concepticon_id`, `concepticon_proposed`, `comments`, `license`

### `writing-systems.tsv`

Writing systems.

`id`, `name`, `type`, `direction`, `parent_system_id`, `language_ids`, `origin_date`, `origin_region`, `character_count`, `sample_characters`, `unicode_block`, `is_active`, `wikidata_qid`, `source_url`, `retrieved_at`, `confidence`, `sources`, `license`
