"""Import reviewed browser captures without changing catalog availability.

Usage: python3 scripts/import-archive-captures.py CAPTURE_DIRECTORY [--apply]
Captures contain id, url, title, specs grouped as {group, rows}, featuresText,
and photos as {src, alt}. The default reports identity conflicts without writes.
"""
import hashlib
import io
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / 'data/enrichment/best-buy.json'
def normalize(value):
    return re.sub(r'[^a-z0-9]', '', str(value or '').lower())

products = {row['id']: row for row in json.loads((ROOT / 'data/inventory/stock-products.json').read_text())}
contents = json.loads(CONTENT.read_text())
by_id = {row['productId']: row for row in contents}
apply = '--apply' in sys.argv
in_stock = set(json.loads((ROOT / 'data/inventory/current-stock.json').read_text())['ids'])
reviews = []


def photo_asset(url):
    if not url.startswith('https://pisces.bbystatic.com/image2/BestBuy_US/images/products/'):
        return None
    return url.split(';')[0].split('?')[0]


def save_photo(job):
    product_id, asset, title = job
    suffix = hashlib.sha256(asset.encode()).hexdigest()[:16]
    folder = ROOT / 'public/images/catalog' / product_id
    existing = list(folder.glob('source-' + suffix + '.*'))
    try:
        if existing:
            target = existing[0]
        else:
            with urlopen(asset + ';maxHeight=2400;maxWidth=2400?format=webp', timeout=20) as response:
                data = response.read()
            with Image.open(io.BytesIO(data)) as image:
                image.verify()
            with Image.open(io.BytesIO(data)) as image:
                if min(image.size) < 100:
                    raise ValueError('Image dimensions below 100 pixels')
                extension = {'JPEG': '.jpg', 'PNG': '.png', 'WEBP': '.webp'}.get(image.format)
                if not extension:
                    raise ValueError('Unsupported image format')
            folder.mkdir(parents=True, exist_ok=True)
            target = folder / ('source-' + suffix + extension)
            target.write_bytes(data)
        return dict(src='/' + str(target.relative_to(ROOT / 'public')), alt=title), None
    except Exception as error:
        return None, dict(url=asset, error=str(error))


for capture_path in sorted(Path(sys.argv[1]).glob('*.json')):
    capture = json.loads(capture_path.read_text())
    product_id = capture['id']
    product = products[product_id]
    content = by_id[product_id]
    groups = capture.get('specs', [])
    specs = {row['label']: row['value'] for group in groups for row in group['rows'] if row['label'] and row['value']}
    model = specs.get('Model Number', '')
    upc = specs.get('UPC', '')
    sku = specs.get('SKU', '')
    title = capture.get('title') or specs.get('Product Name') or product['name']
    conflicts = []
    if product_id in in_stock:
        conflicts.append('Active listing excluded from archive import')
    expected_upc = product.get('upc')
    expected_model = content.get('sourceModel') or product.get('model')
    if upc and expected_upc and normalize(upc) != normalize(expected_upc):
        conflicts.append('UPC conflict')
    matches = [normalize(upc) == normalize(expected_upc) if upc and expected_upc else False,
               normalize(model) == normalize(expected_model) if model and expected_model else False]
    if not any(matches):
        conflicts.append('Exact UPC or model requires review')
    if re.search(r'refurbished|pre-owned|open.box', title, re.I) and not re.search(r'refurbished|pre-owned|open.box', product['name'], re.I):
        conflicts.append('Retailer condition differs from inventory')
    if not capture.get('url', '').startswith('https://www.bestbuy.com/'):
        conflicts.append('Exact Best Buy page requires research')
    if 'Bundle Case' in capture.get('featuresText', '') and not re.search(r'bundle|case bundle', product['name'], re.I):
        conflicts.append('Retailer bundle requires review')
    review = dict(productId=product_id, sourceUrl=capture.get('url') or capture.get('requestedUrl'),
                  checkedAt=capture.get('checkedAt'), sourceModel=model, sourceUpc=upc, sourceSku=sku,
                  conflicts=conflicts, captureError=capture.get('error'), missing=[])
    if conflicts:
        if apply and any(reason in conflicts for reason in ('UPC conflict', 'Retailer condition differs from inventory', 'Retailer bundle requires review')):
            content['matchStatus'] = 'pending_review'
        reviews.append(review)
        continue
    # Specifications are factual values from the exact product panel.
    new_specs = [dict(label=key, value=value) for key, value in specs.items() if key not in ('BSIN', 'SKU')]
    if sku:
        new_specs.insert(0, dict(label='Best Buy SKU', value=sku))
    # Write factual feature summaries in original wording using the confirmed specs.
    features = []
    for group in groups:
        if group['group'] in ('Key Specs', 'General', 'Warranty', 'Other', 'Included'):
            continue
        values = [row for row in group['rows'] if row['label'] and row['value']]
        if values:
            sentence = ' '.join(f"{row['label']} is {row['value'].rstrip('.')}." for row in values)
            features.append(dict(label=group['group'], value=sentence))
    included = []
    feature_text = capture.get('featuresText', '')
    if "What's Included" in feature_text:
        box = feature_text.rsplit("What's Included", 1)[1]
        box = re.split(r'\n(?:Energy Ratings|Notices|Manuals & Guides|Disclaimers|\[|¹|\*|Intel,|This product does not include)', box)[0]
        included = [line.strip() for line in box.splitlines() if line.strip()]
    if not included:
        review['missing'].append('Box contents unavailable in captured source')
    assets = list(dict.fromkeys(filter(None, (photo_asset(photo['src']) for photo in capture.get('photos', [])))))
    review['sourcePhotoCount'] = len(assets)
    gallery = []
    if apply:
        with ThreadPoolExecutor(max_workers=5) as executor:
            for asset, (photo, error) in zip(assets, executor.map(save_photo, [(product_id, asset, title) for asset in assets])):
                if photo:
                    gallery.append(photo)
                    review.setdefault('savedPhotos', []).append(dict(sourceUrl=asset, src=photo['src']))
                else:
                    review.setdefault('photoErrors', []).append(error)
        content.update(specs=new_specs, matchStatus='verified', sourceUrl=capture['url'], sourceModel=model or content.get('sourceModel'),
                       sourceSku=sku or content.get('sourceSku'), sourceUpc=upc or content.get('sourceUpc'),
                       verifiedAt=capture['checkedAt'][:10])
        if features:
            content['features'] = features
        if included:
            content['included'] = included
        if gallery:
            # Preserve earlier saved photos as well as every distinct new source photo.
            old_gallery = content.get('gallery', [])
            seen = set()
            merged = []
            for photo in gallery + old_gallery:
                file = ROOT / 'public' / photo['src'].lstrip('/')
                if not file.exists():
                    continue
                digest = hashlib.sha256(file.read_bytes()).hexdigest()
                if digest not in seen:
                    seen.add(digest)
                    merged.append(photo)
            content['gallery'] = merged
    if len(assets) < 2:
        review['missing'].append('Full gallery unavailable in captured source')
    reviews.append(review)

if apply:
    # Replace only changed JSON objects to keep unrelated catalog content stable.
    original = CONTENT.read_text()
    chunks = {json.loads(match.group())['productId']: match.group() for match in re.finditer(r'^  \{\n.*?^  \}', original, re.M | re.S)}
    rendered = []
    for content in contents:
        old = chunks.get(content['productId'])
        rendered.append(old if old and json.loads(old) == content else '\n'.join('  ' + line for line in json.dumps(content, indent=2, ensure_ascii=False).splitlines()))
    staged = CONTENT.with_suffix('.json.tmp')
    staged.write_text('[\n' + ',\n'.join(rendered) + '\n]\n')
    staged.replace(CONTENT)
    (ROOT / 'data/catalog/archive-source-review.json').write_text(json.dumps(reviews, indent=2, ensure_ascii=False) + '\n')
print(json.dumps(dict(captures=len(reviews), identityVerified=sum(not row['conflicts'] for row in reviews),
                      conflicts=[dict(id=row['productId'], reasons=row['conflicts']) for row in reviews if row['conflicts']],
                      sourceGaps=sum(bool(row['missing']) for row in reviews)), indent=2))
