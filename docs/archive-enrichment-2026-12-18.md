# Archived catalog enrichment, December 18, 2026

The archive contains 543 canonical products. This update researched 51 saved retailer sources and imported 31 records that matched the inventory model or UPC. It saved 76 source images, with successful decoding and visual contact-sheet review. Seven sources with conflicting UPCs, different product conditions or uncertain bundles now require review.

All 549 saved source URLs were also checked against cached pages. There were 479 exact model-string matches, 32 model strings requiring review, 32 sources without a readable cached identity, and six alternate retailer sources. Combined model strings and manufacturer part numbers can cause a review flag even for the same product. This check does not establish full listing completeness. The results are in `data/catalog/archive-cached-source-checks.json`.

The archive remains incomplete. The current audit shows 231 listings with the basic content fields populated. There are 289 missing feature descriptions, 290 missing box contents, 306 with fewer than two saved photos, 102 missing specifications, and seven requiring an exact source match. These counts overlap. Basic field coverage does not prove that every retailer photo or every feature has been captured.

Best Buy began returning HTTP/2 connection errors during this pass. Direct HTTP requests also timed out. Several discontinued pages previously opened successfully and exposed full specifications and features but only one product image. Further source research and recovery of unavailable galleries are pending.

## Saved records and continuation

- `data/enrichment/best-buy.json` contains the imported facts, source identifiers, box contents and local gallery references. Existing database initialization imports these records for archived products.
- `public/images/catalog/<id>/source-<hash>.*` contains the downloaded images. Original saved galleries are preserved and identical file contents are deduplicated.
- `data/catalog/archive-source-review.json` records the 51 source checks, identifier conflicts, capture errors, observed photo counts and the mapping from source URLs to saved photo files.
- `data/catalog/archive-content-status.json` records the coverage and remaining gaps for all 543 archived products.

The public selection remains the 115 IDs in `data/inventory/current-stock.json`. Only confirmed returning inventory should restore an archived listing.

## Importing additional source captures

Use `python3 scripts/import-archive-captures.py CAPTURE_DIRECTORY` to review captured records without writing. Python 3 and Pillow are required. Add `--apply` after reviewing the identity report to save the accepted facts and download images. Keep the capture directory cumulative so the source review retains earlier checks.

Each input JSON contains `id`, `url`, `requestedUrl`, `checkedAt`, `title`, `specs`, `featuresText` and `photos`. Specifications use an array of groups with a `group` name and `rows` containing `label` and `value`. Photos contain the observed source `src` and `alt`. Capture the exact product's visible full specifications and features panels. Collect its product gallery, excluding customer photos and unrelated products. Raw temporary captures contain retailer prose and should stay outside Git.

The importer accepts an exact model or UPC match, rejects conflicting UPCs, and flags refurbished or pre-owned sources when the inventory has no corresponding condition. A retailer SKU can change between marketplace offers, so it records the observed SKU after identity verification. Review bundles, memory, storage, color and condition before accepting a source. A matching base model alone can still represent a different bundle.

Feature summaries in this pass are original factual descriptions generated from verified specification groups. LEGO 10696 also has original summaries from the product's feature panel. Unavailable box contents remain empty. Every photo exposed by the captured gallery is attempted, and failed downloads are retained in the source review.

Run `node scripts/audit-catalog-content.mjs --json` after each import and regenerate the archive coverage file. Check the database import, a restored product, the active product count and image decoding before deployment. Completion requires source and variant review plus all requested fields and available media for every archived listing.
