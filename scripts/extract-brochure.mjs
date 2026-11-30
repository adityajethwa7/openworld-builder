#!/usr/bin/env node
// Standalone: extract text + amenities from any PDF brochure file.
// usage: node scripts/extract-brochure.mjs <file.pdf>
import * as ExtractionAgent from '../agents/ExtractionAgent.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node scripts/extract-brochure.mjs <file.pdf>'); process.exit(1); }
const r = await ExtractionAgent.extractPdf(file);
console.log(JSON.stringify({
  numPages: r.numPages,
  embeddedImageCount: r.embeddedImageCount,
  amenities: ExtractionAgent.extractAmenities(r.text),
  unitTypes: ExtractionAgent.extractUnitTypes(r.text),
  numbers: ExtractionAgent.extractNumbers(r.text),
  textExcerpt: r.text.slice(0, 3000),
}, null, 2));
