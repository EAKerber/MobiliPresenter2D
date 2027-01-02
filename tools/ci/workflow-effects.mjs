// Static review of declared operations. This never executes workflow commands.
import { parseJobs, parseEvents } from './build-workflow-inventory.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const operations = [
  [/^\s*python(?:3)?\s+tools\/branch_hygiene_(?:apply|merged_pr_cleanup)\.py(?:\s|$)/, 'branch-cleanup'],
  [/^\s*python(?:3)?\s+tools\/evidence_maintenance\/(?:execute_cleanup|cleanup_apply)\.py(?:\s|$)/, 'evidence-cleanup'],
  [/^\s*git\s+push\b.*(?:--delete\b|\s:[^\s]+)/, 'ref-deletion'],
  [/^\s*git\s+push\b/, 'ref-write'],
  [/^\s*gh\s+pr\s+merge\b/, 'pr-merge'],
  [/^\s*gh\s+api\b.*(?:--method\s+DELETE\b|-X\s*DELETE\b)/i, 'api-delete'],
  [/^\s*gh\s+api\b.*(?:--method\s+(?:POST|PUT|PATCH)\b|-X\s*(?:POST|PUT|PATCH)\b)/i, 'api-write'],
  [/^\s*netlify\s+deploy\b/, 'deploy'],
  [/^\s*supabase\s+db\s+push\b/, 'database-change']
];

// Read step metadata at its YAML indentation, without attributing conditions
// from another step or from an env/with mapping to the operation.
function stepMetadata(source) {
  const jobs = new Map();
  let inJobs = false, job = null, step = null;
  for (const line of source.replace(/\r\n/g, '\n').split('\n')) {
    if (/^jobs:\s*$/.test(line)) { inJobs = true; continue; }
    if (!inJobs) continue;
    if (/^\S/.test(line) && !line.startsWith('#')) { inJobs = false; continue; }
    const jobMatch = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    if (jobMatch) { job = []; jobs.set(jobMatch[1], job); step = null; continue; }
    if (!job) continue;
    const start = line.match(/^      -\s+(.*)$/);
    if (start) { step = {}; job.push(step); }
    const field = (start ? start[1] : line.match(/^        (.*)$/)?.[1])?.match(/^(if|uses):\s*(.*)$/);
    if (step && field) step[field[1]] = field[2].trim();
  }
  return jobs;
}

export function reviewWorkflowEffects(source) {
  const { jobs, warnings } = parseJobs(source);
  const events = parseEvents(source);
  const effects = [];
  const metadata = stepMetadata(source);
  for (const job of jobs) {
    const entries = metadata.get(job.id) || [];
    if (entries.length !== job.steps.length) {
      warnings.push('Unresolved step metadata for job ' + job.id);
      continue;
    }
    for (const [index, step] of job.steps.entries()) {
      const meta = entries[index];
      const scope = { job: job.id, step: step.name, jobIf: job.if, stepIf: meta.if || null };
      if (meta.uses && /^actions\/upload-artifact@/.test(meta.uses)) {
        effects.push({ ...scope, kind: 'artifact-upload', evidence: meta.uses });
      }
      if (!step.run) continue;
      // Only recognize simple command starts. Shell constructs, scripts and
      // unrecognized actions remain subject to manual review.
      for (const line of step.run.split(/\r?\n/)) {
        const command = line.trim();
        for (const [pattern, kind] of operations) {
          if (pattern.test(command)) {
            effects.push({ ...scope, kind, evidence: command });
            break;
          }
        }
      }
    }
  }
  return {
    schema: 'M2DWorkflowEffectReview/1', events: events.events,
    effects, warnings: [...events.warnings, ...warnings],
    limitation: 'Declared command signals only. Conditions do not prove execution or safety. Review scripts, actions and effective permissions separately.'
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.github/workflows');
  const workflows = readdirSync(dir).filter(name => /\.ya?ml$/i.test(name)).sort().map(name => ({
    path: '.github/workflows/' + name, ...reviewWorkflowEffects(readFileSync(path.join(dir, name), 'utf8'))
  }));
  process.stdout.write(JSON.stringify({ workflows }, null, 2) + '\n');
}
