import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureCodeLanguagesLoadedForMarkdown,
  highlightCodeToHtml,
  loadCodeLanguage,
  normalizeCodeInfoToken,
  resolveCodeLanguage,
  transformRenderedCodeBlocksHtml,
} from './codeHighlighting';
import { buildStandaloneHtml, buildStandaloneHtmlAsync } from './exportUtils';
import { THEME_LIST } from './themePresets';

test('normalizeCodeInfoToken and resolveCodeLanguage handle common Markdown aliases', () => {
  assert.equal(normalizeCodeInfoToken('  python {highlight: [1]} '), 'python');
  assert.equal(normalizeCodeInfoToken('language-ts'), 'ts');
  assert.equal(normalizeCodeInfoToken(''), '');

  assert.equal(resolveCodeLanguage('py').label, 'Python');
  assert.equal(resolveCodeLanguage('sql').label, 'SQL');
  assert.equal(resolveCodeLanguage('postgres').label, 'PostgreSQL');
  assert.equal(resolveCodeLanguage('json').label, 'JSON');
  assert.equal(resolveCodeLanguage('ts').label, 'TypeScript');
  assert.equal(resolveCodeLanguage('svg').label, 'SVG');
  assert.equal(resolveCodeLanguage('sh').label, 'Shell');
  assert.equal(resolveCodeLanguage('').label, 'text');
  assert.equal(resolveCodeLanguage('').language, null);
});

test('highlightCodeToHtml produces semantic tokens across standard web and scripting languages', async () => {
  const samples: Array<[string, string, string[]]> = [
    [
      'python',
      'def greet(name: str) -> str:\n    return f"Hello {name}"',
      ['tok-keyword', 'tok-string'],
    ],
    ['sql', "SELECT id, name FROM tasks WHERE status = 'open';", ['tok-keyword', 'tok-string']],
    [
      'json',
      '{"title":"Roadmap","items":[{"id":1,"done":true}]}',
      ['tok-property', 'tok-string', 'tok-number'],
    ],
    [
      'javascript',
      'const item = { title: "Notes", count: 12 };',
      ['tok-keyword', 'tok-property', 'tok-number'],
    ],
    [
      'tsx',
      'export const Badge = ({ count }: { count: number }) => <span>{count}</span>;',
      ['tok-keyword', 'tok-tag', 'tok-type'],
    ],
    [
      'xml',
      '<svg viewBox="0 0 24 24"><path d="M0 0" /></svg>',
      ['tok-tag', 'tok-attr', 'tok-string'],
    ],
    ['css', '.note-panel { background: #1e1e2e; padding: 12px; }', ['tok-property', 'tok-number']],
    [
      'yaml',
      'workspace:\n  name: "yapto"\n  snapshots: 25',
      ['tok-property', 'tok-string', 'tok-punctuation'],
    ],
    [
      'bash',
      '# Check status\nexport APP_ENV=prod\necho "$APP_ENV"',
      ['tok-comment', 'tok-keyword', 'tok-string'],
    ],
  ];

  for (const [lang, code, expectedClasses] of samples) {
    await loadCodeLanguage(lang);
    const html = highlightCodeToHtml(code, lang);
    for (const cls of expectedClasses) {
      assert.ok(html.includes(cls), `Expected ${lang} output to contain class ${cls}; got ${html}`);
    }
  }
});

test('transformRenderedCodeBlocksHtml wraps interactive preview blocks with Copy button and escapes HTML safely', async () => {
  await loadCodeLanguage('ts');
  const markedHtml =
    '<p>Example</p><pre><code class="language-ts">const x: string = &quot;&lt;script&gt;alert(1)&lt;/script&gt;&quot;;\nconsole.log(x);</code></pre><pre><code>plain text</code></pre>';

  const interactiveHtml = transformRenderedCodeBlocksHtml(markedHtml, { interactive: true });
  assert.ok(interactiveHtml.includes('<div class="md-code-block" data-code-lang="typescript">'));
  assert.ok(interactiveHtml.includes('<span class="md-code-block-lang">TypeScript</span>'));
  assert.ok(interactiveHtml.includes('class="md-code-copy-btn" data-copy-code="true"'));
  assert.ok(interactiveHtml.includes('<span class="tok-keyword">const</span>'));
  assert.ok(interactiveHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(interactiveHtml.includes('<script>alert(1)</script>'), false);

  // Untagged block renders quiet 'text' label with Copy button
  assert.ok(interactiveHtml.includes('<div class="md-code-block" data-code-lang="text">'));
  assert.ok(interactiveHtml.includes('<span class="md-code-block-lang">text</span>'));

  // Non-interactive mode omits copy buttons while preserving syntax classes and label
  const staticHtml = transformRenderedCodeBlocksHtml(markedHtml, { interactive: false });
  assert.ok(staticHtml.includes('<span class="md-code-block-lang">TypeScript</span>'));
  assert.equal(staticHtml.includes('md-code-copy-btn'), false);
});

test('buildStandaloneHtmlAsync embeds fenced code syntax highlighting styles and omits Copy buttons', async () => {
  const note = {
    id: 'code-export',
    name: 'Code-Notes.md',
    path: '/',
    content: [
      '# Code Snippets',
      '',
      '```python',
      'def add(a: int, b: int) -> int:',
      '    return a + b',
      '```',
    ].join('\n'),
    createdAt: 1,
    modifiedAt: 1,
  };

  await ensureCodeLanguagesLoadedForMarkdown(note.content);
  const theme = THEME_LIST[0];
  const syncHtml = buildStandaloneHtml(note, theme);
  const html = await buildStandaloneHtmlAsync(note, theme);
  assert.equal(syncHtml, html);
  assert.ok(html.includes(`--syntax-keyword: ${theme.syntax.keyword};`));
  assert.ok(html.includes('<span class="md-code-block-lang">Python</span>'));
  assert.ok(html.includes('<span class="tok-keyword">def</span>'));
  assert.ok(html.includes('<span class="tok-keyword">return</span>'));
  assert.equal(html.includes('md-code-copy-btn'), false);
});

test('ArcGIS Arcade resolves synchronously and highlights expressions across preview and export', () => {
  for (const tag of ['arcade', ' arcgis-arcade', 'language-esri-arcade']) {
    const resolved = resolveCodeLanguage(tag);
    assert.equal(resolved.id, 'arcade');
    assert.equal(resolved.label, 'ArcGIS Arcade');
    assert.ok(resolved.language, `Expected ${tag} to resolve synchronously without lazy load`);
  }

  const arcadeCode = [
    '// Compute population density',
    '/* Multi-line',
    '   comment */',
    'if (IsEmpty($feature.POPULATION)) {',
    '  return "Unavailable";',
    '}',
    'var areaSqMi = AreaGeodetic($feature, "square-miles");',
    'var pt = Point({ x: -122.4, y: 37.7 });',
    'return `Density: ${Round($feature.POPULATION / areaSqMi, 2)} (${TypeOf(pt)})`;',
  ].join('\n');

  const innerHtml = highlightCodeToHtml(arcadeCode, 'arcade');
  for (const expectedCls of [
    'tok-comment',
    'tok-keyword',
    'tok-special',
    'tok-property',
    'tok-function',
    'tok-type',
    'tok-string',
    'tok-number',
  ]) {
    assert.ok(
      innerHtml.includes(expectedCls),
      `Expected Arcade HTML to contain ${expectedCls}; got ${innerHtml}`
    );
  }

  const previewHtml = transformRenderedCodeBlocksHtml(
    `<pre><code class="language-arcade">${arcadeCode}</code></pre>`,
    { interactive: true }
  );
  assert.ok(previewHtml.includes('<div class="md-code-block" data-code-lang="arcade">'));
  assert.ok(previewHtml.includes('<span class="md-code-block-lang">ArcGIS Arcade</span>'));
  assert.ok(previewHtml.includes('<span class="tok-special">$feature</span>'));

  const standalone = buildStandaloneHtml(
    {
      id: 'arcade-note',
      name: 'Arcade-Expressions.md',
      path: '/',
      content: '```arcade\nvar val = IIf(true, $feature.NAME, "N/A");\nreturn val;\n```',
      createdAt: 1,
      modifiedAt: 1,
    },
    THEME_LIST[0]
  );
  assert.ok(standalone.includes('<span class="md-code-block-lang">ArcGIS Arcade</span>'));
  assert.ok(standalone.includes('<span class="tok-keyword">var</span>'));
  assert.ok(standalone.includes('<span class="tok-special">$feature</span>'));
});

test('ArcGIS Arcade resolves synchronously and highlights expressions across preview and export', () => {
  for (const tag of ['arcade', ' arcgis-arcade', 'language-esri-arcade']) {
    const resolved = resolveCodeLanguage(tag);
    assert.equal(resolved.id, 'arcade');
    assert.equal(resolved.label, 'ArcGIS Arcade');
    assert.ok(resolved.language, `Expected ${tag} to resolve synchronously without lazy load`);
  }

  const arcadeCode = [
    '// Compute population density',
    '/* Multi-line',
    '   comment */',
    'if (IsEmpty($feature.POPULATION)) {',
    '  return "Unavailable";',
    '}',
    'var areaSqMi = AreaGeodetic($feature, "square-miles");',
    'var pt = Point({ x: -122.4, y: 37.7 });',
    'return `Density: ${Round($feature.POPULATION / areaSqMi, 2)} (${TypeOf(pt)})`;',
  ].join('\n');

  const innerHtml = highlightCodeToHtml(arcadeCode, 'arcade');
  for (const expectedCls of [
    'tok-comment',
    'tok-keyword',
    'tok-special',
    'tok-property',
    'tok-function',
    'tok-type',
    'tok-string',
    'tok-number',
  ]) {
    assert.ok(
      innerHtml.includes(expectedCls),
      `Expected Arcade HTML to contain ${expectedCls}; got ${innerHtml}`
    );
  }

  const previewHtml = transformRenderedCodeBlocksHtml(
    `<pre><code class="language-arcade">${arcadeCode}</code></pre>`,
    { interactive: true }
  );
  assert.ok(previewHtml.includes('<div class="md-code-block" data-code-lang="arcade">'));
  assert.ok(previewHtml.includes('<span class="md-code-block-lang">ArcGIS Arcade</span>'));
  assert.ok(previewHtml.includes('<span class="tok-special">$feature</span>'));

  const standalone = buildStandaloneHtml(
    {
      id: 'arcade-note',
      name: 'Arcade-Expressions.md',
      path: '/',
      content: '```arcade\nvar val = IIf(true, $feature.NAME, "N/A");\nreturn val;\n```',
      createdAt: 1,
      modifiedAt: 1,
    },
    THEME_LIST[0]
  );
  assert.ok(standalone.includes('<span class="md-code-block-lang">ArcGIS Arcade</span>'));
  assert.ok(standalone.includes('<span class="tok-keyword">var</span>'));
  assert.ok(standalone.includes('<span class="tok-special">$feature</span>'));
});

test('standalone HTML export matches preview with flush top-level and 2rem nested list indentation', () => {
  const standalone = buildStandaloneHtml(
    {
      id: 'nested-list-note',
      name: 'Outline.md',
      path: '/',
      content: '- Parent\n  - Child\n    - [ ] Grandchild task\n',
      createdAt: 1,
      modifiedAt: 1,
    },
    THEME_LIST[0]
  );
  assert.match(standalone, /ul,\s*ol\s*\{\s*padding-left:\s*1\.25rem;/);
  assert.match(standalone, /li\s*>\s*ul,\s*li\s*>\s*ol\s*\{\s*padding-left:\s*2rem;/);
  assert.match(
    standalone,
    /li\s*>\s*ul\s*>\s*li\.task-list-item,\s*li\s*>\s*ol\s*>\s*li\.task-list-item\s*\{\s*margin-left:\s*0;/
  );
});

test('standalone HTML export uses uniform 1.15rem size for plain and extended checkboxes', () => {
  const standalone = buildStandaloneHtml(
    {
      id: 'checkbox-size-note',
      name: 'Checklist.md',
      path: '/',
      content: '- [ ] Open\n- [x] Done\n- [/] In progress\n',
      createdAt: 1,
      modifiedAt: 1,
    },
    THEME_LIST[0]
  );
  assert.match(
    standalone,
    /li\.task-list-item input\.task-checkbox\s*\{[^}]*width:\s*1\.15rem;[^}]*height:\s*1\.15rem;/
  );
  assert.match(
    standalone,
    /\.task-state-badge\s*\{[^}]*box-sizing:\s*border-box;[^}]*width:\s*1\.15rem;[^}]*height:\s*1\.15rem;[^}]*border-radius:\s*4px;/
  );
});

test('TOML, INI, and Log grammars highlight both standalone code and fenced blocks', async () => {
  assert.equal(resolveCodeLanguage('toml').id, 'toml');
  assert.equal(resolveCodeLanguage('ini').id, 'ini');
  for (const alias of ['cfg', 'conf', 'properties', 'env']) {
    assert.equal(resolveCodeLanguage(alias).id, 'ini');
  }
  assert.equal(resolveCodeLanguage('log').id, 'log');
  assert.ok(resolveCodeLanguage('log').language);

  await loadCodeLanguage('toml');
  const tomlHtml = highlightCodeToHtml('[server]\nhost = "localhost"\nport = 8080', 'toml');
  assert.ok(tomlHtml.includes('tok-string'), `Expected TOML string token; got ${tomlHtml}`);
  assert.ok(tomlHtml.includes('tok-number'), `Expected TOML number token; got ${tomlHtml}`);

  await loadCodeLanguage('ini');
  const iniHtml = highlightCodeToHtml('; comment\n[db]\nuser=admin\n', 'ini');
  assert.ok(iniHtml.includes('tok-comment'), `Expected INI comment token; got ${iniHtml}`);
  assert.ok(
    iniHtml.includes('tok-keyword') ||
      iniHtml.includes('tok-property') ||
      iniHtml.includes('tok-tag'),
    `Expected INI key/section token; got ${iniHtml}`
  );

  const logSample = [
    '2026-05-01T10:15:00Z INFO [auth] user="ada" status=200 https://example.com',
    '2026-05-01T10:15:01Z WARN [cache] retry=1',
    '2026-05-01T10:15:02Z ERROR [db] timeout',
    '2026-05-01T10:15:03Z DEBUG [trace] ok',
  ].join('\n');
  const logHtml = highlightCodeToHtml(logSample, 'log');
  for (const cls of [
    'tok-number',
    'tok-keyword',
    'tok-invalid',
    'tok-comment',
    'tok-tag',
    'tok-string',
    'tok-property',
    'tok-link',
  ]) {
    assert.ok(logHtml.includes(cls), `Expected log HTML to contain ${cls}; got ${logHtml}`);
  }
});
