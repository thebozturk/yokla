import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Results, RESULTS_SCHEMA_ID } from '@yokla/core';
import { ProxyControl } from '@yokla/runtime';
import { startTestServer, type TestServer } from '@yokla/runtime/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { LoadError, loadCases, loadProfile } from './load.ts';
import { baselineCommand } from './commands/baseline.ts';
import { gateCommand } from './commands/gate.ts';
import { planCommand } from './commands/plan.ts';
import { proxyCommand } from './commands/proxy.ts';
import { selectByTags } from './api.ts';
import { printSummary } from './commands/run.ts';
import { main } from './main.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) },
    out,
    err,
  };
}

function workspace(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'yokla-cli-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

const PROFILE = `version: 1
target:
  name: t
  adapter: http
  request: { url: 'http://127.0.0.1:1/chat', body: { message: '{{message}}' } }
  response: { text: $.answer }
languages: [tr]
domain: ecommerce
`;

const CASES = `version: 1
cases:
  - id: a
    suite: quality
    language: tr
    turns: [{ user: merhaba }]
`;

describe('loading', () => {
  it('loads a profile and hashes the file', () => {
    const dir = workspace({ 'yokla.profile.yaml': PROFILE });
    const loaded = loadProfile(join(dir, 'yokla.profile.yaml'));
    expect(loaded.profile.target.name).toBe('t');
    expect(loaded.sha256).toBe(sha256(PROFILE));
    expect(loaded.dir).toBe(dir);
  });

  it('reports profile problems with their position', () => {
    const dir = workspace({ 'p.yaml': PROFILE.replace('adapter: http', 'adaptr: http') });
    expect(() => loadProfile(join(dir, 'p.yaml'))).toThrow(
      /p\.yaml:4:3: target\.adaptr: unknown key/u,
    );
  });

  it('loads every case file of a directory, in name order', () => {
    const dir = workspace({
      'cases/b.yaml': CASES.replace('id: a', 'id: b'),
      'cases/a.yml': CASES,
      'cases/notes.txt': 'ignored',
    });
    expect(loadCases([join(dir, 'cases')]).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('collects the problems of every case file', () => {
    const dir = workspace({
      'cases/a.yaml': CASES.replace('suite: quality', 'suite: vibes'),
      'cases/b.yaml': CASES.replace('language: tr', 'language: de'),
    });
    expect(() => loadCases([join(dir, 'cases')])).toThrow(
      /a\.yaml:4:12: cases\[0\]\.suite[\s\S]*b\.yaml:5:15: cases\[0\]\.language/u,
    );
  });

  it('reads each schemaFile relative to the file that names it (ADR-0030)', () => {
    const dir = workspace({
      'yokla.profile.yaml': PROFILE.replace(
        'response: { text: $.answer }',
        // A function, so the $' in the replacement is taken as it is.
        () => "response: { text: $.answer, schema: { at: '$', schemaFile: schemas/reply.yaml } }",
      ),
      'schemas/reply.yaml': 'type: object\nrequired: [answer]\n',
      'cases/a.yaml':
        `${CASES}        expect:\n          schema: [{ schemaFile: ../schemas/turn.json }]\n`.replace(
          'turns: [{ user: merhaba }]',
          'turns:\n      - user: merhaba',
        ),
      'schemas/turn.json': '{ "properties": { "answer": { "type": "string" } } }',
    });
    const { profile } = loadProfile(join(dir, 'yokla.profile.yaml'));
    expect(profile.target.response.schema).toEqual({
      at: '$',
      schema: { type: 'object', required: ['answer'] },
    });
    const [loaded] = loadCases([join(dir, 'cases')]);
    expect(loaded?.turns[0]?.expect?.['schema']).toEqual([
      { at: '$', schema: { properties: { answer: { type: 'string' } } } },
    ]);
    // A simulated customer's expectations, for every answer, too.
    writeFileSync(
      join(dir, 'cases/b.yaml'),
      [
        'version: 1',
        'cases:',
        '  - id: b',
        '    suite: quality',
        '    language: tr',
        '    customer:',
        '      persona: p',
        '      goal: g',
        '      maxTurns: 2',
        '      reached: { route: cart }',
        "      expect: { schema: [{ at: '$.data', schemaFile: ../schemas/turn.json }] }",
        '',
      ].join('\n'),
    );
    const customer = loadCases([join(dir, 'cases/b.yaml')])[0]?.customer;
    expect(customer?.expect?.['schema']).toEqual([
      { at: '$.data', schema: { properties: { answer: { type: 'string' } } } },
    ]);
  });

  it('refuses a schema file yokla cannot check, naming the file and the keyword', () => {
    const dir = workspace({
      'yokla.profile.yaml': PROFILE.replace(
        'response: { text: $.answer }',
        'response: { text: $.answer, schema: { schemaFile: reply.json } }',
      ),
      'reply.json': '{ "patternProperties": {} }',
    });
    expect(() => loadProfile(join(dir, 'yokla.profile.yaml'))).toThrow(
      /reply\.json[\s\S]*the schema is refused: #\/patternProperties: the keyword "patternProperties" isn't checked/u,
    );
    const missing = workspace({
      'yokla.profile.yaml': PROFILE.replace(
        'response: { text: $.answer }',
        'response: { text: $.answer, schema: { schemaFile: nowhere.json } }',
      ),
    });
    expect(() => loadProfile(join(missing, 'yokla.profile.yaml'))).toThrow(
      /nowhere\.json: ENOENT/u,
    );
  });

  it('fails clearly on a missing path or an empty directory', () => {
    expect(() => loadCases(['/no/such/yokla/cases'])).toThrow(LoadError);
    const dir = workspace({ 'cases/readme.md': '' });
    expect(() => loadCases([join(dir, 'cases')])).toThrow(/no case files/u);
  });
});

/** A cassette file of this schema, with no calls (ADR-0040). */
const cassette = (schema: string) =>
  `{"schema":"${schema}","profileSha256":"${'a'.repeat(64)}","recordedAt":"2026-11-15T12:00:00.000Z","calls":[]}`;

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** The profile with its response contract in a file of its own (ADR-0030). */
const WITH_CONTRACT_FILE = PROFILE.replace(
  'response: { text: $.answer }',
  'response: { text: $.answer, schema: { schemaFile: reply.json } }',
);
const CONTRACT = '{ "type": "object", "required": ["answer"] }';
const STRICTER =
  '{ "type": "object", "required": ["answer"], "properties": { "answer": { "type": "string" } } }';

describe("the profile's hash (ADR-0125)", () => {
  it('is the SHA-256 of the profile file, with the contract inline or with none', () => {
    const inline = PROFILE.replace(
      'response: { text: $.answer }',
      // A function, so the $' in the replacement is taken as it is.
      () => "response: { text: $.answer, schema: { at: '$', schema: { type: object } } }",
    );
    const dir = workspace({ 'none.yaml': PROFILE, 'inline.yaml': inline });
    expect(loadProfile(join(dir, 'none.yaml')).sha256).toBe(sha256(PROFILE));
    expect(loadProfile(join(dir, 'inline.yaml')).sha256).toBe(sha256(inline));
  });

  it("covers a contract file: two lines, the profile file's hash and the contract file's", () => {
    const dir = workspace({ 'yokla.profile.yaml': WITH_CONTRACT_FILE, 'reply.json': CONTRACT });
    const path = join(dir, 'yokla.profile.yaml');
    const first = loadProfile(path).sha256;
    expect(first).toBe(sha256(`${sha256(WITH_CONTRACT_FILE)}\n${sha256(CONTRACT)}\n`));
    expect(loadProfile(path).sha256).toBe(first);

    writeFileSync(join(dir, 'reply.json'), STRICTER);
    const changed = loadProfile(path).sha256;
    expect(changed).toBe(sha256(`${sha256(WITH_CONTRACT_FILE)}\n${sha256(STRICTER)}\n`));
    expect(changed).not.toBe(first);

    writeFileSync(join(dir, 'reply.json'), CONTRACT);
    expect(loadProfile(path).sha256).toBe(first);
  });

  describe('a run whose only change is the contract file', () => {
    const servers: TestServer[] = [];
    afterAll(async () => {
      await Promise.all(servers.splice(0).map((server) => server.close()));
    });

    it('gives the gate a baseline from another profile', async () => {
      const server = await startTestServer({
        onHttp: (request, response) => {
          request.resume();
          request.on('end', () => {
            response.writeHead(200, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ answer: 'Merhaba!' }));
          });
        },
      });
      servers.push(server);
      const url = `${server.url.replace(/^ws/u, 'http')}/chat`;
      const dir = workspace({
        'yokla.profile.yaml': WITH_CONTRACT_FILE.replace('http://127.0.0.1:1/chat', url),
        'reply.json': CONTRACT,
        'cases/a.yaml': CASES.replace(
          'turns: [{ user: merhaba }]',
          'turns: [{ user: merhaba, expect: { answer: { notEmpty: true } } }]',
        ),
      });
      const runTo = async (out: string) => {
        const { io, err } = capture();
        const args = ['run', '--profile', join(dir, 'yokla.profile.yaml'), '--out', join(dir, out)];
        expect({ code: await main(args, io), err }).toEqual({ code: 0, err: [] });
      };
      const gateOn = (results: string) => {
        const { io, out } = capture();
        expect(gateCommand(['--results', join(dir, results)], io, dir)).toBe(0);
        return out;
      };
      const notice = '  notice: the baseline was made with another profile';

      await runTo('one.json');
      expect(baselineCommand(['--results', join(dir, 'one.json')], capture().io, dir)).toBe(0);
      await runTo('same.json');
      expect(gateOn('same.json')).not.toContain(notice);

      writeFileSync(join(dir, 'reply.json'), STRICTER);
      await runTo('two.json');
      expect(gateOn('two.json')).toContain(notice);
    });
  });
});

describe('yokla', () => {
  it('prints its version and help', async () => {
    const version = capture();
    expect(await main(['--version'], version.io)).toBe(0);
    expect(version.out[0]).toMatch(/^\d+\.\d+\.\d+/u);
    const help = capture();
    expect(await main([], help.io)).toBe(0);
    expect(help.out[0]).toMatch(/Usage:/u);
  });

  it('prints a JSON Schema', async () => {
    const { io, out } = capture();
    expect(await main(['schema', 'results'], io)).toBe(0);
    expect(JSON.parse(out.join('\n'))).toMatchObject({ title: 'yokla results v1' });
  });

  it('exits with 2 on an unknown command, option or schema', async () => {
    expect(await main(['launch'], capture().io)).toBe(2);
    expect(await main(['run', '--frobnicate'], capture().io)).toBe(2);
    expect(await main(['schema', 'nope'], capture().io)).toBe(2);
  });

  it('exits with 2 and reports a configuration problem before any request', async () => {
    const dir = workspace({
      'yokla.profile.yaml': PROFILE.replace("'{{message}}'", "'{{mesage}}'"),
      'cases/a.yaml': CASES,
    });
    const { io, err } = capture();
    expect(await main(['run', '--profile', join(dir, 'yokla.profile.yaml')], io)).toBe(2);
    expect(err.join('\n')).toMatch(/unknown placeholder \{\{mesage\}\}/u);
  });

  it('rejects a cost cap that is not a positive amount', async () => {
    const dir = workspace({ 'yokla.profile.yaml': PROFILE, 'cases/a.yaml': CASES });
    for (const cap of [['--max-cost', '0'], ['--max-cost=-1'], ['--max-cost', 'cheap']]) {
      const { io, err } = capture();
      expect(await main(['run', '--profile', join(dir, 'yokla.profile.yaml'), ...cap], io)).toBe(2);
      expect(err[0]).toBe('--max-cost must be a positive number of USD');
    }
  });

  it('refuses --stop-early with target logs, before any request (ADR-0038)', async () => {
    const logged = PROFILE.replace(
      '  response: { text: $.answer }\n',
      '  response: { text: $.answer }\n  observe:\n    logs:\n      source: { kind: file, path: app.log }\n      correlate: { by: order }\n      fields: { cost: $.cost }\n',
    );
    const dir = workspace({ 'yokla.profile.yaml': logged, 'cases/a.yaml': CASES });
    const { io, err } = capture();
    expect(
      await main(['run', '--profile', join(dir, 'yokla.profile.yaml'), '--stop-early'], io),
    ).toBe(2);
    expect(err.join('\n')).toContain(
      '--stop-early judges each sample during the run, but target.observe.logs are read after it',
    );
  });

  it('refuses a cassette it cannot use, before any request (ADR-0040)', async () => {
    const dir = workspace({
      'yokla.profile.yaml': PROFILE,
      'cases/a.yaml': CASES,
      'broken.json': '{',
      'later.json': cassette('yokla.cassette/v2'),
      'invalid.json': cassette('yokla.cassette/v1').replace('"calls":[]', '"calls":[{"turn":""}]'),
      'fine.json': cassette('yokla.cassette/v1'),
    });
    const refused = async (...args: string[]) => {
      const { io, err } = capture();
      expect(await main(['run', '--profile', join(dir, 'yokla.profile.yaml'), ...args], io)).toBe(
        2,
      );
      return err.join('\n');
    };
    const at = (name: string) => join(dir, name);
    expect(await refused('--record', at('new.json'), '--replay', at('fine.json'))).toBe(
      '--record and --replay go one at a time',
    );
    expect(await refused('--replay-loose')).toBe('--replay-loose needs --replay');
    expect(await refused('--replay', at('missing.json'))).toMatch(/missing\.json: ENOENT/u);
    expect(await refused('--replay', at('broken.json'))).toBe(`${at('broken.json')}: not JSON`);
    expect(await refused('--replay', at('later.json'))).toBe(
      `${at('later.json')}: not a yokla.cassette/v1 file (schema: "yokla.cassette/v2")`,
    );
    expect(await refused('--replay', at('invalid.json'))).toBe(
      `${at('invalid.json')}: an invalid cassette`,
    );
    // A cassette is the model proxy's to make and to answer from.
    for (const args of [
      ['--replay', at('fine.json')],
      ['--record', at('new.json')],
    ]) {
      expect(await refused(...args)).toContain(
        'recording or replaying a cassette needs a modelProxy with upstreams in the profile',
      );
    }
  });

  it('rejects a non-numeric sample count', async () => {
    const dir = workspace({ 'yokla.profile.yaml': PROFILE, 'cases/a.yaml': CASES });
    const { io, err } = capture();
    expect(
      await main(['run', '--profile', join(dir, 'yokla.profile.yaml'), '--samples', 'many'], io),
    ).toBe(2);
    expect(err[0]).toBe('--samples must be a positive integer');
  });
});

describe('yokla run --tag (ADR-0077)', () => {
  const cases = [
    { id: 'thanks', tags: ['chitchat'] },
    { id: 'tents', tags: ['search', 'english'] },
    { id: 'order', tags: ['support', 'english'] },
    { id: 'plain', tags: [] },
  ];
  const ids = (tags: string[]) => selectByTags(cases, tags).map((c) => c.id);

  it('runs every case without --tag', () => {
    expect(ids([])).toEqual(['thanks', 'tents', 'order', 'plain']);
  });

  it('runs a case with any of the tags, in the order given, once', () => {
    expect(ids(['chitchat'])).toEqual(['thanks']);
    expect(ids(['support', 'chitchat'])).toEqual(['thanks', 'order']);
    expect(ids(['english', 'search'])).toEqual(['tents', 'order']);
    // A tag no case has selects nothing by itself, and nothing more beside another.
    expect(ids(['nothing', 'search'])).toEqual(['tents']);
  });

  it('refuses a selection of no case', () => {
    expect(() => selectByTags(cases, ['nothing', 'none'])).toThrow(
      new LoadError('no case has the tag "nothing" or "none"'),
    );
  });
});

describe('the run summary', () => {
  const results: Results = {
    schema: RESULTS_SCHEMA_ID,
    yokla: { version: '0.0.0-test' },
    run: {
      id: 'r',
      startedAt: '2026-11-10T12:00:00.000Z',
      finishedAt: '2026-11-10T12:00:01.000Z',
      durationMs: 1000,
      profile: { target: 't', sha256: 'a'.repeat(64) },
      environment: { node: 'v24.0.0', platform: 'darwin', arch: 'arm64' },
      correlation: 'none',
      partial: false,
    },
    cases: [],
    checks: [],
    summary: { cases: 0, statuses: {} },
  };

  it('states what the target logs observed, and run issues', () => {
    const { io, out, err } = capture();
    printSummary(
      {
        ...results,
        run: {
          ...results.run,
          observation: {
            source: 'target-logs',
            correlation: 'request-id',
            lines: 3,
            matched: 2,
            unmatched: 1,
            totals: { costUsd: 0.0012345678, modelCalls: 3 },
            missing: { costUsd: 1, route: 2 },
          },
          issues: ['something broke'],
        },
      },
      'runs/r.json',
      io,
    );
    expect(out).toContain(
      'target logs: 2 of 3 turns matched; costUsd 0.001235 (no value on 1 turn), modelCalls 3, route no value on 2 turns',
    );
    expect(err).toEqual(['  run: something broke']);
  });

  it('says nothing about logs when none are configured', () => {
    const { io, out, err } = capture();
    printSummary(results, 'runs/r.json', io);
    expect(out.join('\n')).not.toMatch(/target logs/u);
    expect(err).toEqual([]);
  });
});

describe('yokla report', () => {
  const valid = {
    schema: RESULTS_SCHEMA_ID,
    yokla: { version: '0.0.0-test' },
    run: {
      id: 'r',
      startedAt: '2026-11-10T12:00:00.000Z',
      finishedAt: '2026-11-10T12:00:01.000Z',
      durationMs: 1000,
      profile: { target: 't', sha256: 'a'.repeat(64) },
      environment: { node: 'v24.0.0', platform: 'darwin', arch: 'arm64' },
      correlation: 'none',
      partial: false,
    },
    cases: [
      {
        id: 'a',
        suite: 'quality',
        language: 'tr',
        status: 'unmeasured',
        unstable: false,
        dimensions: [],
        samples: [{ index: 0, cache: 'cold', turns: [{ user: 'u', checks: [] }] }],
      },
    ],
    checks: [],
    summary: { cases: 1, statuses: { unmeasured: 1 } },
  };

  it('prints the summary of a results file and writes JUnit XML', async () => {
    const dir = workspace({ 'run.json': JSON.stringify(valid) });
    const junit = join(dir, 'reports', 'junit.xml');
    const { io, out, err } = capture();
    expect(await main(['report', '--results', join(dir, 'run.json'), '--junit', junit], io)).toBe(
      0,
    );
    expect(out).toEqual([
      '1 cases: unmeasured 1',
      '  unmeasured  a  no check applied to any turn',
      `junit: ${junit}`,
    ]);
    expect(err).toEqual([]);
    expect(readFileSync(junit, 'utf8')).toContain(
      '<testsuites name="yokla" tests="1" failures="0" errors="0" skipped="1"',
    );
  });

  it('writes the Markdown summary of a results file, without a verdict (ADR-0094)', async () => {
    const dir = workspace({ 'run.json': JSON.stringify(valid) });
    const markdown = join(dir, 'reports', 'summary.md');
    const { io, out } = capture();
    expect(
      await main(['report', '--results', join(dir, 'run.json'), '--markdown', markdown], io),
    ).toBe(0);
    expect(out.at(-1)).toBe(`markdown: ${markdown}`);
    const text = readFileSync(markdown, 'utf8');
    expect(text).toMatch(/^### yokla\n/u);
    expect(text).toContain('| unmeasured | `a` | no check applied to any turn |');
  });

  it('writes the run as neutral rows, one JSON line per turn (ADR-0096)', async () => {
    const dir = workspace({ 'run.json': JSON.stringify(valid) });
    const rows = join(dir, 'reports', 'rows.jsonl');
    const { io, out } = capture();
    expect(await main(['report', '--results', join(dir, 'run.json'), '--rows', rows], io)).toBe(0);
    expect(out.at(-1)).toBe(`rows: ${rows} (1 rows)`);
    const lines = readFileSync(rows, 'utf8').split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('');
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      schema: 'yokla.result-row/v1',
      case: 'a',
      turn: 0,
      verdict: 'unmeasured',
    });
  });

  it('writes an HTML report of a results file', async () => {
    const dir = workspace({ 'run.json': JSON.stringify(valid) });
    const html = join(dir, 'reports', 'run.html');
    const { io, out, err } = capture();
    expect(await main(['report', '--results', join(dir, 'run.json'), '--html', html], io)).toBe(0);
    expect(out.at(-1)).toBe(`html: ${html}`);
    expect(err).toEqual([]);
    const page = readFileSync(html, 'utf8');
    expect(page).toMatch(/^<!doctype html>\n/u);
    expect(page).toContain('<details class="case" id="case-a" open>');
  });

  it('refuses a file it cannot read, another schema or invalid results', async () => {
    const dir = workspace({
      'broken.json': '{',
      'other.json': JSON.stringify({ ...valid, schema: 'yokla.results/v2' }),
      'bad.json': JSON.stringify({ ...valid, summary: { cases: 'one' } }),
    });
    const report = async (file: string) => {
      const { io, err } = capture();
      return {
        code: await main(['report', '--results', join(dir, file)], io),
        err: err.join('\n'),
      };
    };
    const expectRefusal = async (file: string, message: RegExp) => {
      const outcome = await report(file);
      expect(outcome.code).toBe(2);
      expect(outcome.err).toMatch(message);
    };
    await expectRefusal('missing.json', /ENOENT/u);
    await expectRefusal('broken.json', /JSON/u);
    await expectRefusal(
      'other.json',
      /not a yokla\.results\/v1 file \(schema: "yokla\.results\/v2"\)/u,
    );
    await expectRefusal('bad.json', /invalid results\n  summary\.cases: /u);
  });

  it('needs --results and rejects unknown options', async () => {
    expect(await main(['report'], capture().io)).toBe(2);
    expect(await main(['report', '--nope'], capture().io)).toBe(2);
    const { io, out } = capture();
    expect(await main(['report', '--help'], io)).toBe(0);
    expect(out[0]).toMatch(/^Usage: yokla report/u);
  });
});

function resultsJson(statuses: Record<string, string>, suite = 'factual'): string {
  const ids = Object.keys(statuses);
  const counts: Record<string, number> = {};
  for (const status of Object.values(statuses)) counts[status] = (counts[status] ?? 0) + 1;
  return JSON.stringify({
    schema: RESULTS_SCHEMA_ID,
    yokla: { version: '0.0.0-test' },
    run: {
      id: 'r',
      startedAt: '2026-11-10T12:00:00.000Z',
      finishedAt: '2026-11-10T12:00:01.000Z',
      durationMs: 1000,
      profile: { target: 't', sha256: 'a'.repeat(64) },
      environment: { node: 'v24.0.0', platform: 'darwin', arch: 'arm64' },
      correlation: 'none',
      partial: false,
    },
    cases: ids.map((id) => ({
      id,
      suite,
      language: 'tr',
      status: statuses[id],
      unstable: false,
      dimensions: [],
      samples: [],
    })),
    checks: [],
    summary: { cases: ids.length, statuses: counts },
  });
}

describe('yokla gate', () => {
  const dir = workspace({
    'pass.json': resultsJson({ a: 'pass', b: 'pass' }),
    'fail.json': resultsJson({ a: 'pass', b: 'fail' }),
    'error.json': resultsJson({ a: 'error', b: 'fail' }),
    'lenient.yaml': 'version: 1\ngate: { maxFailures: 1 }\n',
    'broken.yaml': 'version: 1\ngate:\n  maxFailure: 1\n',
  });
  // The workspace is the working directory, so no yokla.config.yaml or
  // yokla.baseline.json from elsewhere is picked up.
  const gate = (...args: string[]) => {
    const { io, out, err } = capture();
    const code = gateCommand(
      args.map((a) => (a.startsWith('--') ? a : join(dir, a))),
      io,
      dir,
    );
    return Promise.resolve({ code, out, err });
  };

  it('passes with 0 and says when the default thresholds apply', async () => {
    expect(await gate('--results', 'pass.json')).toEqual({
      code: 0,
      out: [
        'gate: passed',
        '  notice: no yokla.config.yaml; the defaults apply: no failing or unmeasured case',
      ],
      err: [],
    });
  });

  it('breaks with 1, unless the config allows the failure', async () => {
    expect(await gate('--results', 'fail.json')).toMatchObject({
      code: 1,
      out: ['gate: broken', '  factual: 1 failing case, 0 allowed: b', expect.any(String)],
    });
    expect(await gate('--results', 'fail.json', '--config', 'lenient.yaml')).toEqual({
      code: 0,
      out: ['gate: passed'],
      err: [],
    });
  });

  it('breaks on a regression against the baseline, whatever the config allows', async () => {
    const outcome = await gate(
      '--results',
      'fail.json',
      '--config',
      'lenient.yaml',
      '--baseline',
      'pass.json',
    );
    expect(outcome).toEqual({
      code: 1,
      out: ['gate: broken', '  b passed in the baseline and is now fail'],
      err: [],
    });
  });

  it('writes the Markdown summary with its verdict, also when the gate breaks (ADR-0094)', async () => {
    const markdown = join(dir, 'summary.md');
    // The helper puts each file name in the workspace.
    const outcome = await gate('--results', 'fail.json', '--markdown', 'summary.md');
    expect(outcome.code).toBe(1);
    expect(outcome.out.at(-1)).toBe(`markdown: ${markdown}`);
    const text = readFileSync(markdown, 'utf8');
    expect(text).toMatch(/^### yokla: the gate is broken\n/u);
    expect(text).toContain('- factual: 1 failing case, 0 allowed: b\n');
    expect(text).toContain('| fail | `b` |');
    expect((await gate('--results', 'pass.json')).out.join('\n')).not.toContain('markdown:');
  });

  it('reads yokla.config.yaml from the working directory by default', () => {
    const project = workspace({
      'yokla.config.yaml': 'version: 1\ngate: { maxFailures: 1 }\n',
      'fail.json': resultsJson({ a: 'pass', b: 'fail' }),
    });
    const { io, out } = capture();
    expect(gateCommand(['--results', join(project, 'fail.json')], io, project)).toBe(0);
    expect(out).toEqual(['gate: passed']);
  });

  it("exits with 2 when the run can't be judged or a file can't be read", async () => {
    expect(await gate('--results', 'error.json')).toMatchObject({
      code: 2,
      out: [
        "gate: the run can't be judged",
        '  factual: 1 failing case, 0 allowed: b',
        expect.any(String),
      ],
      err: ['  1 error case: a'],
    });
    const badConfig = await gate('--results', 'pass.json', '--config', 'broken.yaml');
    expect(badConfig.code).toBe(2);
    expect(badConfig.err.join('\n')).toMatch(/broken\.yaml:3:3: gate\.maxFailure: /u);
    expect((await gate('--results', 'pass.json', '--baseline', 'missing.json')).code).toBe(2);
    expect((await gate('--results', 'pass.json', '--config', 'missing.yaml')).code).toBe(2);
    expect((await gate()).code).toBe(2);
    expect((await gate('--frobnicate')).code).toBe(2);
  });
});

describe('yokla baseline', () => {
  it('writes a first baseline, then shows what changed, and the gate reads it by default', () => {
    const project = workspace({
      'one.json': resultsJson({ a: 'pass', b: 'fail' }),
      'two.json': resultsJson({ a: 'fail', b: 'pass', c: 'pass' }),
    });
    const accept = (file: string, ...extra: string[]) => {
      const { io, out, err } = capture();
      const code = baselineCommand(['--results', join(project, file), ...extra], io, project);
      return { code, out, err };
    };
    const path = join(project, 'yokla.baseline.json');
    expect(accept('one.json')).toEqual({
      code: 0,
      out: ['new baseline: 2 cases', `baseline: ${path}`],
      err: [],
    });
    const written: unknown = JSON.parse(readFileSync(path, 'utf8'));
    expect(written).toMatchObject({
      schema: 'yokla.baseline/v1',
      cases: [
        { id: 'a', status: 'pass' },
        { id: 'b', status: 'fail' },
      ],
    });

    expect(accept('two.json', '--dry-run')).toEqual({
      code: 0,
      out: ['~ a: pass → fail', '~ b: fail → pass', '+ c (pass)', 'dry run: nothing written'],
      err: [],
    });
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(written);

    const { io, out } = capture();
    expect(gateCommand(['--results', join(project, 'two.json')], io, project)).toBe(1);
    expect(out).toContain('  a passed in the baseline and is now fail');
    expect(out).toContain(`  notice: compared with the baseline in ${path}`);
  });

  it("refuses a run the gate can't judge, and a broken baseline file", () => {
    const project = workspace({
      'error.json': resultsJson({ a: 'error' }),
      'ok.json': resultsJson({ a: 'pass' }),
      'yokla.baseline.json': '{"schema":"yokla.baseline/v1"}',
    });
    const { io, err } = capture();
    expect(baselineCommand(['--results', join(project, 'error.json')], io, project)).toBe(2);
    expect(err).toEqual(["can't accept a run the gate can't judge:", '  1 error case: a']);
    const broken = capture();
    expect(baselineCommand(['--results', join(project, 'ok.json')], broken.io, project)).toBe(2);
    expect(broken.err.join('\n')).toMatch(/yokla\.baseline\.json: invalid baseline/u);
    expect(baselineCommand([], capture().io, project)).toBe(2);
  });
});

const PROXY_PROFILE = `${PROFILE}modelProxy:
  upstreams:
    - { id: openai, kind: openai-compatible, upstream: 'https://api.openai.com/v1', appBaseUrlEnv: OPENAI_BASE_URL }
`;

/** Starts \`yokla proxy\` and waits for its address. */
async function startedProxy(args: string[]) {
  const { io, out, err } = capture();
  const stop = new AbortController();
  const done = proxyCommand(args, io, stop.signal);
  for (let i = 0; i < 100 && !out.some((line) => line.startsWith('proxy: http')); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const url = /http:\/\/127\.0\.0\.1:\d+/u.exec(out[0] ?? '')?.[0] ?? '';
  return { url, out, err, stop, done };
}

/** Runs \`yokla proxy\` with a signal that is already aborted, for refusals. */
async function refusedProxy(...args: string[]) {
  const { io, err } = capture();
  return { code: await proxyCommand(args, io, AbortSignal.abort()), err: err.join('\n') };
}

describe('yokla proxy', () => {
  it('listens on 127.0.0.1, answers its control endpoint and stops on request', async () => {
    const dir = workspace({ 'yokla.profile.yaml': PROXY_PROFILE });
    const proxy = await startedProxy(['--profile', join(dir, 'yokla.profile.yaml'), '--port', '0']);
    expect(proxy.out).toEqual([
      `proxy: ${proxy.url} (127.0.0.1 only)`,
      `  ${proxy.url}/openai → https://api.openai.com/v1 (OPENAI_BASE_URL=${proxy.url}/openai)`,
    ]);
    const control = new ProxyControl(proxy.url);
    expect(await control.health()).toEqual({ ok: true, upstreams: ['openai'], recording: false });
    const { id } = await control.open();
    expect(await control.close(id)).toEqual([]);
    proxy.stop.abort();
    expect(await proxy.done).toBe(0);
    expect(proxy.out.at(-1)).toBe('proxy: stopped');
  });

  it("says where the app's exporter sends its spans, when the profile reads them", async () => {
    const dir = workspace({
      'yokla.profile.yaml': `${PROFILE}modelProxy:\n  upstreams: []\n  spans: { quietMs: 100 }\n`,
    });
    const proxy = await startedProxy(['--profile', join(dir, 'yokla.profile.yaml'), '--port', '0']);
    expect(proxy.out).toEqual([
      `proxy: ${proxy.url} (127.0.0.1 only)`,
      `  spans: OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=${proxy.url}/_yokla/otlp/v1/traces`,
    ]);
    proxy.stop.abort();
    expect(await proxy.done).toBe(0);
  });

  it('refuses a profile without modelProxy, a bad port, and a port in use', async () => {
    const dir = workspace({ 'plain.yaml': PROFILE, 'yokla.profile.yaml': PROXY_PROFILE });
    const profile = join(dir, 'yokla.profile.yaml');
    const plain = await refusedProxy('--profile', join(dir, 'plain.yaml'));
    expect(plain.code).toBe(2);
    expect(plain.err).toMatch(/has no modelProxy section/u);
    expect(await refusedProxy('--profile', profile, '--port', '70000')).toEqual({
      code: 2,
      err: '--port must be an integer from 0 to 65535',
    });
    const first = await startedProxy(['--profile', profile, '--port', '0']);
    const inUse = await refusedProxy('--profile', profile, '--port', new URL(first.url).port);
    expect(inUse.code).toBe(2);
    expect(inUse.err).toMatch(/can't listen on 127\.0\.0\.1:\d+/u);
    first.stop.abort();
    await first.done;
  });
});

/** A calibration results file with one answered turn of this cost. */
const calibrationJson = (costUsd: number | null, proxy = true) =>
  JSON.stringify({
    schema: RESULTS_SCHEMA_ID,
    yokla: { version: '0.1.0' },
    run: {
      id: 'cal',
      startedAt: '2026-11-10T12:00:00.000Z',
      finishedAt: '2026-11-10T12:00:01.000Z',
      durationMs: 1000,
      profile: { target: 't', sha256: 'a'.repeat(64) },
      environment: { node: 'v24.0.0', platform: 'darwin', arch: 'arm64' },
      correlation: 'serial',
      partial: false,
      ...(proxy
        ? {
            proxy: {
              correlation: 'serial',
              records: 1,
              attributed: 1,
              unattributed: 0,
              totals: {},
              missing: {},
            },
          }
        : {}),
    },
    cases: [
      {
        id: 'other',
        suite: 'quality',
        language: 'tr',
        status: 'pass',
        unstable: false,
        dimensions: [],
        samples: [
          {
            index: 0,
            cache: 'cold',
            turns: [
              {
                user: 'u',
                checks: [],
                response: { status: 200, latencyMs: 5, evidence: {} },
                proxy: { correlation: 'serial', calls: [], costUsd },
              },
            ],
          },
        ],
      },
    ],
    checks: [],
    summary: { cases: 1, statuses: { pass: 1 } },
  });

describe('yokla plan', () => {
  it('estimates from the calibration with the configured upper bound factor', () => {
    const dir = workspace({
      'cases/a.yaml': CASES,
      'cal.json': calibrationJson(0.002),
      'yokla.config.yaml': 'version: 1\nplan: { upperBoundFactor: 3 }\n',
    });
    const { io, out, err } = capture();
    const code = planCommand(
      ['--cases', join(dir, 'cases'), '--calibration', join(dir, 'cal.json'), '--samples', '5'],
      io,
      dir,
    );
    expect({ code, err }).toEqual({ code: 0, err: [] });
    expect(out).toEqual([
      'plan: 1 cases, 5 turns with their samples',
      '  0 of 1 cases priced from their own calibration; the rest at the mean, 0.002 USD a turn',
      '  estimate: 0.01 USD; upper bound: 0.03 USD (3x)',
      "  yokla's own model calls: none",
    ]);
  });

  it('gives no figure without a calibration or with an unusable one', () => {
    const dir = workspace({
      'cases/a.yaml': CASES,
      'unpriced.json': calibrationJson(null),
      'plain.json': calibrationJson(0.001, false),
    });
    const run = (...args: string[]) => {
      const { io, err } = capture();
      return { code: planCommand(args, io, dir), err: err.join('\n') };
    };
    expect(run('--cases', join(dir, 'cases')).code).toBe(2);
    const unpriced = run(
      '--cases',
      join(dir, 'cases'),
      '--calibration',
      join(dir, 'unpriced.json'),
    );
    expect(unpriced.code).toBe(2);
    expect(unpriced.err).toMatch(/^plan: no estimate: 1 calibrated turn of 1 has no cost/u);
    expect(
      run('--cases', join(dir, 'cases'), '--calibration', join(dir, 'plain.json')).err,
    ).toMatch(/no model proxy data/u);
    expect(
      run('--cases', join(dir, 'cases'), '--calibration', join(dir, 'missing.json')).code,
    ).toBe(2);
  });
});

describe('yokla shrink (ADR-0035)', () => {
  /** Results where case `id` failed price-grounded on its first turn. */
  function failing(id: string, extra: Record<string, unknown> = {}): string {
    const results = Results.parse(JSON.parse(resultsJson({ [id]: 'fail' })));
    Object.assign(results.cases[0] ?? {}, {
      ...extra,
      dimensions: [
        { dimension: 'fabrication', policy: 'worst-of-n', verdict: 'fail', samples: 1, failed: 1 },
      ],
      samples: [
        {
          index: 0,
          cache: 'cold',
          turns: [
            {
              user: 'merhaba',
              checks: [
                {
                  check: 'price-grounded',
                  applicable: true,
                  findings: [
                    { dimension: 'fabrication', verdict: 'fail', severity: 'high', message: 'm' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    return JSON.stringify(results);
  }
  const CUSTOMER = `${CASES}  - id: b
    suite: quality
    language: tr
    customer: { persona: p, goal: g, maxTurns: 3, reached: { route: done } }
`;
  const dir = workspace({
    'yokla.profile.yaml': PROFILE,
    'cases/a.yaml': CUSTOMER,
    'a.json': failing('a'),
    'b.json': failing('b'),
    'pass.json': resultsJson({ a: 'pass' }),
    'old.json': failing('a', { definitionSha256: 'b'.repeat(64) }),
    'cases/a.min.yaml.taken': '',
  });
  const shrink = async (...args: string[]) => {
    const { io, err } = capture();
    const code = await main(['shrink', '--profile', join(dir, 'yokla.profile.yaml'), ...args], io);
    return { code, err: err.join('\n') };
  };

  it('needs a results file and a case', async () => {
    const { code, err } = await shrink('--case', 'a');
    expect(code).toBe(2);
    expect(err).toContain('--results and --case are required');
  });

  it('refuses before any request: an unknown or passing case, a simulated one, a changed one', async () => {
    expect((await shrink('--results', join(dir, 'a.json'), '--case', 'z')).err).toContain(
      'no case "z" in',
    );
    expect((await shrink('--results', join(dir, 'pass.json'), '--case', 'a')).err).toBe(
      'case "a" is pass, not fail',
    );
    expect((await shrink('--results', join(dir, 'b.json'), '--case', 'b')).err).toContain(
      "has a simulated customer, whose turns a model writes: it can't be shrunk yet",
    );
    expect((await shrink('--results', join(dir, 'old.json'), '--case', 'a')).err).toContain(
      'changed since',
    );
    expect(
      (await shrink('--results', join(dir, 'a.json'), '--case', 'a', '--check', 'stock-claim')).err,
    ).toBe(`check "stock-claim" didn't fail in case "a"`);
  });

  it('never overwrites a file, and rejects bad counts', async () => {
    const taken = join(dir, 'cases/a.min.yaml.taken');
    expect(
      (await shrink('--results', join(dir, 'a.json'), '--case', 'a', '--out', taken)).err,
    ).toBe(`${taken} exists: shrink never overwrites a file`);
    expect(
      (await shrink('--results', join(dir, 'a.json'), '--case', 'a', '--samples', '0')).err,
    ).toBe('--samples must be a positive integer');
  });
});
