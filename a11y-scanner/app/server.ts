import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';

const PORT = 4000;
const RESULTS_DIR = path.resolve('evals', 'results');
const DECISIONS_PATH = path.join(RESULTS_DIR, 'human-decisions.json');
const HISTORY_PATH = path.join(RESULTS_DIR, 'scan-history.json');

interface ScanJob {
  id: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt?: string;
  exitCode?: number | null;
}

const jobs = new Map<string, ScanJob>();

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data, null, 2));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 100_000) reject(new Error('Body too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function recordScanHistory(job: ScanJob) {
  const history = readJson<any[]>(HISTORY_PATH, []);
  const findingsCount = readJson<any[]>(path.join(RESULTS_DIR, 'normalized-findings.json'), []).length;
  history.unshift({
    id: job.id,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    findingsCount,
  });
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(history.slice(0, 20), null, 2));
}

function toCsv(items: any[]): string {
  const headers = ['id', 'type', 'state', 'selector', 'scanner_severity', 'ai_priority', 'human_decision', 'human_note'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = items.map((item) => headers.map((h) => esc(item[h])).join(','));
  return [headers.join(','), ...rows].join('\n');
}

function loadMergedResults() {
  const normalized = readJson<any[]>(path.join(RESULTS_DIR, 'normalized-findings.json'), []);
  const aiReviews = readJson<any[]>(path.join(RESULTS_DIR, 'ai-review.json'), []);
  const visionCandidates = readJson<any[]>(path.join(RESULTS_DIR, 'vision-candidates.json'), []);
  const decisions = readJson<Record<string, { decision: string; note: string; updatedAt: string }>>(
    DECISIONS_PATH,
    {}
  );

  const aiById = new Map(aiReviews.map((r) => [r.finding_id, r]));

  const ruleItems = normalized.map((f) => {
    const ai = aiById.get(f.id);
    const human = decisions[f.id] ?? { decision: 'pending', note: '', updatedAt: null };
    return {
      id: f.id,
      type: 'rule_violation',
      state: f.state,
      url: f.url,
      selector: f.selector,
      snippet: f.snippet,
      screenshot: f.screenshotPath,
      help: f.help,
      helpUrl: f.helpUrl,
      wcagTags: f.wcagTags,
      evidence_ids: ai?.evidence_ids ?? [`axe-${f.ruleId}`, `shot-${path.basename(f.screenshotPath, '.png')}`],
      // Strictly separated fields:
      scanner_severity: f.severity ?? 'unknown',
      ai_priority: ai?.severity ?? 'not_reviewed',
      ai_explanation: ai?.plain_language_explanation ?? null,
      ai_fix: ai?.recommended_fix ?? null,
      human_decision: human.decision,
      human_note: human.note,
      human_updated_at: human.updatedAt,
    };
  });

  const visionItems = visionCandidates.map((v) => {
    const human = decisions[v.finding_id] ?? { decision: 'pending', note: '', updatedAt: null };
    const shotName = `${String(v.evidence_ids?.[0] ?? '').replace(/^shot-/, '')}.png`;
    return {
      id: v.finding_id,
      type: 'review_candidate',
      state: v.evidence_ids?.[0]?.replace(/^shot-/, '') ?? 'unknown',
      url: 'http://localhost:3000/',
      selector: v.selector,
      snippet: null,
      screenshot: shotName,
      help: v.category,
      helpUrl: null,
      wcagTags: [],
      evidence_ids: v.evidence_ids ?? [],
      // Strictly separated fields:
      scanner_severity: 'none (vision-only)',
      ai_priority: v.severity ?? 'unknown',
      ai_explanation: v.plain_language_explanation ?? null,
      ai_fix: v.recommended_fix ?? null,
      human_decision: human.decision,
      human_note: human.note,
      human_updated_at: human.updatedAt,
    };
  });

  return [...ruleItems, ...visionItems];
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  // 1. Serve dashboard HTML
  if (req.method === 'GET' && url.pathname === '/') {
    const htmlPath = path.resolve('app', 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(htmlPath, 'utf-8'));
    return;
  }

  // 2. Get merged results (scanner + AI + human decisions)
  if (req.method === 'GET' && url.pathname === '/api/results') {
    sendJson(res, 200, { items: loadMergedResults() });
    return;
  }

  // 3. Save a human reviewer decision (never overwrites scanner or AI fields)
  if (req.method === 'POST' && url.pathname === '/api/decisions') {
    try {
      const body = JSON.parse(await readBody(req));
      const { id, decision, note } = body;
      const allowed = new Set(['pending', 'confirmed', 'dismissed', 'needs_fix']);
      if (typeof id !== 'string' || !allowed.has(decision)) {
        sendJson(res, 400, { error: 'Invalid id or decision' });
        return;
      }

      const decisions = readJson<Record<string, any>>(DECISIONS_PATH, {});
      decisions[id] = {
        decision,
        note: typeof note === 'string' ? note.slice(0, 500) : '',
        updatedAt: new Date().toISOString(),
      };
      fs.mkdirSync(RESULTS_DIR, { recursive: true });
      fs.writeFileSync(DECISIONS_PATH, JSON.stringify(decisions, null, 2));
      sendJson(res, 200, { ok: true, id, ...decisions[id] });
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON body' });
    }
    return;
  }

  // 4. Trigger an isolated async scan job (direct node execution, 60s timeout)
  if (req.method === 'POST' && url.pathname === '/api/scan') {
    const jobId = crypto.randomUUID().slice(0, 8);
    const job: ScanJob = {
      id: jobId,
      status: 'running',
      startedAt: new Date().toISOString(),
    };
    jobs.set(jobId, job);

    const playwrightCli = path.resolve('node_modules', '@playwright', 'test', 'cli.js');
    execFile(
      process.execPath,
      [playwrightCli, 'test', 'tests/site-scan.spec.ts', '--project=chromium'],
      { timeout: 60_000, maxBuffer: 5 * 1024 * 1024 },
      (err) => {
        job.status = err ? 'failed' : 'completed';
        job.finishedAt = new Date().toISOString();
        job.exitCode = err ? 1 : 0;
        recordScanHistory(job);
      }
    );

    sendJson(res, 202, job);
    return;
  }

  // 5. Check async scan job status
  if (req.method === 'GET' && url.pathname.startsWith('/api/scan/')) {
    const jobId = url.pathname.split('/').pop() ?? '';
    const job = jobs.get(jobId);
    if (!job) {
      sendJson(res, 404, { error: 'Job not found' });
      return;
    }
    sendJson(res, 200, job);
    return;
  }

  // 6. Serve screenshots safely (basename-only prevents path traversal)
  if (req.method === 'GET' && url.pathname.startsWith('/screenshots/')) {
    const safeName = path.basename(url.pathname);
    const imgPath = path.join(RESULTS_DIR, safeName);
    if (!fs.existsSync(imgPath) || !safeName.endsWith('.png')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(fs.readFileSync(imgPath));
    return;
  }

  // 7. Get scan history
  if (req.method === 'GET' && url.pathname === '/api/history') {
    sendJson(res, 200, { history: readJson<any[]>(HISTORY_PATH, []) });
    return;
  }

  // 8. Export merged results as JSON or CSV
  if (req.method === 'GET' && url.pathname === '/api/export') {
    const format = url.searchParams.get('format') === 'csv' ? 'csv' : 'json';
    const items = loadMergedResults();
    if (format === 'csv') {
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="a11y-report.csv"',
      });
      res.end(toCsv(items));
    } else {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="a11y-report.json"',
      });
      res.end(JSON.stringify(items, null, 2));
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Reviewer dashboard running at http://localhost:${PORT}`);
});
