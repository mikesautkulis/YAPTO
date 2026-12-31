import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkSteMarkdown, parseSteGlossary } from '../src/utils/steChecker';

const GLOSSARY_PATH = 'Projects/STE-Glossary.md';
const DOC_FILES = [
  'Quick-Start.md',
  'README.md',
  'CHANGELOG.md',
  'Projects/Roadmap.md',
  GLOSSARY_PATH,
];

function main(): void {
  const root = process.cwd();
  const glossaryText = readFileSync(resolve(root, GLOSSARY_PATH), 'utf8');
  const glossary = parseSteGlossary(glossaryText);

  const allViolations = [];
  for (const relPath of DOC_FILES) {
    const content = readFileSync(resolve(root, relPath), 'utf8');
    const violations = checkSteMarkdown(content, glossary, {
      filePath: relPath,
      isGlossary: relPath === GLOSSARY_PATH,
    });
    allViolations.push(...violations);
  }

  if (allViolations.length > 0) {
    console.error(`ASD-STE100 check failed (${allViolations.length} issue(s)):\n`);
    for (const v of allViolations) {
      console.error(`  ${v.filePath}:${v.line} [${v.rule}] ${v.message}`);
      console.error(`    "${v.excerpt}"`);
    }
    process.exit(1);
  }

  console.log(`ASD-STE100 check passed across ${DOC_FILES.length} documentation files.`);
}

main();
