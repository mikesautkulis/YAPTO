import test from 'node:test';
import assert from 'node:assert/strict';
import {
  highlightCodeToHtml,
  normalizeCodeInfoToken,
  resolveCodeLanguage,
  transformRenderedCodeBlocksHtml,
} from './codeHighlighting';
import { buildStandaloneHtml } from './exportUtils';
import { THEME_LIST } from './themePresets';

test('normalizeCodeInfoToken and resolveCodeLanguage handle ArcGIS and common aliases', () => {
  assert.equal(normalizeCodeInfoToken('  arcade {highlight: [1]} '), 'arcade');
  assert.equal(normalizeCodeInfoToken('language-geojson'), 'geojson');
  assert.equal(normalizeCodeInfoToken(''), '');

  assert.equal(resolveCodeLanguage('arcade').label, 'Arcade');
  assert.equal(resolveCodeLanguage('arcgis-arcade').label, 'Arcade');
  assert.equal(resolveCodeLanguage('arcpy').label, 'ArcPy');
  assert.equal(resolveCodeLanguage('geojson').label, 'GeoJSON');
  assert.equal(resolveCodeLanguage('kml').label, 'KML');
  assert.equal(resolveCodeLanguage('powershell').label, 'PowerShell');
  assert.equal(resolveCodeLanguage('csharp').label, 'C#');
  assert.equal(resolveCodeLanguage('').label, 'text');
  assert.equal(resolveCodeLanguage('').language, null);
});

test('ArcGIS Arcade parser highlights keywords, profile globals, built-ins, comments, and template literals', () => {
  const arcadeSample = [
    '/* Calculate polygon area in ArcGIS Arcade */',
    'var geom = Geometry($feature);',
    'var parcels = FeatureSetByName($map, "Parcels");',
    'if (IsEmpty(geom)) {',
    '  return null;',
    '}',
    '// Multi-line template literal with interpolation',
    'var area = AreaGeodetic(geom, "square-meters");',
    'return `Parcel ${$feature.PARCEL_ID}: ${Round(area, 2)} sq m`;',
  ].join('\n');

  const html = highlightCodeToHtml(arcadeSample, 'arcade');
  assert.ok(
    html.includes('<span class="tok-comment">/* Calculate polygon area in ArcGIS Arcade */</span>')
  );
  assert.ok(html.includes('<span class="tok-keyword">var</span>'));
  assert.ok(html.includes('<span class="tok-keyword">if</span>'));
  assert.ok(html.includes('<span class="tok-keyword">return</span>'));
  assert.ok(html.includes('<span class="tok-function">Geometry</span>'));
  assert.ok(html.includes('<span class="tok-function">FeatureSetByName</span>'));
  assert.ok(html.includes('<span class="tok-function">AreaGeodetic</span>'));
  assert.ok(html.includes('<span class="tok-function">Round</span>'));
  assert.ok(html.includes('<span class="tok-special">$feature</span>'));
  assert.ok(html.includes('<span class="tok-special">$map</span>'));
  assert.ok(html.includes('<span class="tok-property">PARCEL_ID</span>'));
  assert.ok(html.includes('<span class="tok-number">null</span>'));
  assert.ok(html.includes('<span class="tok-number">2</span>'));
  assert.ok(html.includes('<span class="tok-string">&quot;Parcels&quot;</span>'));
});

test('highlightCodeToHtml produces semantic tokens across ArcGIS and common web/scripting languages', () => {
  const samples: Array<[string, string, string[]]> = [
    [
      'arcpy',
      'import arcpy\narcpy.management.Buffer("roads", "out", "50 Meters")',
      ['tok-keyword', 'tok-string'],
    ],
    [
      'sql',
      "SELECT OBJECTID, ST_Area(SHAPE) FROM parcels WHERE ZONE_TYPE = 'R1';",
      ['tok-keyword', 'tok-string'],
    ],
    [
      'geojson',
      '{"type":"FeatureCollection","features":[{"id":1,"active":true}]}',
      ['tok-property', 'tok-string', 'tok-number'],
    ],
    [
      'esri-js',
      'const view = new MapView({ container: "viewDiv", zoom: 12 });',
      ['tok-keyword', 'tok-property', 'tok-number'],
    ],
    [
      'tsx',
      'export const Badge = ({ count }: { count: number }) => <span>{count}</span>;',
      ['tok-keyword', 'tok-tag', 'tok-type'],
    ],
    [
      'kml',
      '<Placemark id="p1"><name>Station</name></Placemark>',
      ['tok-tag', 'tok-attr', 'tok-string'],
    ],
    ['css', '.map-panel { background: #1e1e2e; padding: 12px; }', ['tok-property', 'tok-number']],
    [
      'yaml',
      'environment:\n  name: "arcgis-env"\n  workers: 4',
      ['tok-property', 'tok-string', 'tok-punctuation'],
    ],
    [
      'bash',
      '# Deploy service\nexport GIS_ENV=prod\necho "$GIS_ENV"',
      ['tok-comment', 'tok-keyword', 'tok-string'],
    ],
    ['powershell', '$layer = "Roads"\nWrite-Host $layer', ['tok-special', 'tok-string']],
    [
      'csharp',
      'public sealed class MapTool { public int Count { get; } = 3; }',
      ['tok-keyword', 'tok-type', 'tok-number'],
    ],
  ];

  for (const [lang, code, expectedClasses] of samples) {
    const html = highlightCodeToHtml(code, lang);
    for (const cls of expectedClasses) {
      assert.ok(html.includes(cls), `Expected ${lang} output to contain class ${cls}; got ${html}`);
    }
  }
});

test('transformRenderedCodeBlocksHtml wraps interactive preview blocks with Copy button and escapes HTML safely', () => {
  const markedHtml =
    '<p>Example</p><pre><code class="language-arcade">var x = &quot;&lt;script&gt;alert(1)&lt;/script&gt;&quot;;\nreturn $feature.NAME;</code></pre><pre><code>plain text</code></pre>';

  const interactiveHtml = transformRenderedCodeBlocksHtml(markedHtml, { interactive: true });
  assert.ok(interactiveHtml.includes('<div class="md-code-block" data-code-lang="arcade">'));
  assert.ok(interactiveHtml.includes('<span class="md-code-block-lang">Arcade</span>'));
  assert.ok(interactiveHtml.includes('class="md-code-copy-btn" data-copy-code="true"'));
  assert.ok(interactiveHtml.includes('<span class="tok-special">$feature</span>'));
  assert.ok(interactiveHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(interactiveHtml.includes('<script>alert(1)</script>'), false);

  // Untagged block renders quiet 'text' label with Copy button
  assert.ok(interactiveHtml.includes('<div class="md-code-block" data-code-lang="text">'));
  assert.ok(interactiveHtml.includes('<span class="md-code-block-lang">text</span>'));

  // Non-interactive mode omits copy buttons while preserving syntax classes and label
  const staticHtml = transformRenderedCodeBlocksHtml(markedHtml, { interactive: false });
  assert.ok(staticHtml.includes('<span class="md-code-block-lang">Arcade</span>'));
  assert.equal(staticHtml.includes('md-code-copy-btn'), false);
});

test('buildStandaloneHtml embeds fenced code syntax highlighting styles and omits Copy buttons', () => {
  const note = {
    id: 'code-export',
    name: 'ArcGIS-Notes.md',
    path: '/',
    content: [
      '# ArcGIS Snippets',
      '',
      '```arcade',
      'var geom = Geometry($feature);',
      'return AreaGeodetic(geom, "acres");',
      '```',
    ].join('\n'),
    createdAt: 1,
    modifiedAt: 1,
  };

  const theme = THEME_LIST[0];
  const html = buildStandaloneHtml(note, theme);
  assert.ok(html.includes(`--syntax-keyword: ${theme.syntax.keyword};`));
  assert.ok(html.includes('<span class="md-code-block-lang">Arcade</span>'));
  assert.ok(html.includes('<span class="tok-keyword">var</span>'));
  assert.ok(html.includes('<span class="tok-special">$feature</span>'));
  assert.equal(html.includes('md-code-copy-btn'), false);
});
