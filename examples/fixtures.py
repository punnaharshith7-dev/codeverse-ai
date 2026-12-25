"""Rebuild both comparison archives with the Python standard library."""

from pathlib import Path
import json
from zipfile import ZipFile, ZIP_DEFLATED

folder = Path(__file__).resolve().parent
sample = json.loads((folder.parent / "web/preview/sample.json").read_text())
for name, key in [("Storefront-Before", "reference"), ("Storefront-After", "project")]:
    sources = {
        **sample[key]["sources"],
        "tests/pricing.test.ts": """import { quote } from '../services/pricing'
import { strictEqual } from 'node:assert'
import { test } from 'node:test'

test('applies a quantity discount', () => {
  const order = { id: 'A', sku: 'book', quantity: 5, price: 10 }
  strictEqual(quote(order, { id: 'B', role: 'customer' }), 47.5)
})
""",
        "tests/validation.test.ts": """import { valid } from '../core/validate'
import { strictEqual } from 'node:assert'
import { test } from 'node:test'

test('rejects zero quantity', () => {
  strictEqual(valid({ id: 'C', sku: 'book', quantity: 0, price: 4 }), false)
})
""",
    }
    with ZipFile(folder / (name + ".zip"), "w", ZIP_DEFLATED) as archive:
        for path, code in sorted(sources.items()):
            archive.writestr(path, code)
