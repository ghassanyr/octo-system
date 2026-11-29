import AdmZip from 'adm-zip';
import {
  snapshotSchema,
  type EventRecord,
  type Item,
  type Project,
  type Snapshot,
} from '@octo/shared';
import type { Db } from '../db/client.js';
import { getExportData } from '../db/repository.js';

export function buildSnapshot(db: Db): Snapshot {
  return snapshotSchema.parse({
    version: 1,
    exportedAt: new Date().toISOString(),
    ...getExportData(db),
  });
}

function describe(event: EventRecord): string {
  const payload = event.payload;
  if ('title' in payload) return `${event.type}: ${payload.title}`;
  if ('itemId' in payload) return `${event.type}: ${payload.itemId}`;
  return event.type;
}

export function renderProjectMarkdown(
  project: Project,
  items: Item[],
  events: EventRecord[],
  exportedAt: string,
): string {
  const projectItems = items
    .filter((item) => item.projectId === project.id)
    .sort((a, b) => a.rank.localeCompare(b.rank));
  const projectEvents = events
    .filter((event) => event.projectId === project.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const lines = [
    `# ${project.name}`,
    '',
    `- Status: ${project.status}`,
    `- Exported: ${exportedAt}`,
    '',
    '## Items',
    '',
  ];

  if (projectItems.length === 0) lines.push('_No items yet._');
  for (const item of projectItems) {
    const box = item.status === 'done' ? 'x' : ' ';
    const done = item.completedAt ? ` (${item.completedAt.slice(0, 10)})` : '';
    const tags = item.tags.map((tag) => `#${tag}`).join(' ');
    lines.push(`- [${box}] ${item.title}${done} ${tags}`.trimEnd());
  }

  lines.push('', '## History', '');
  if (projectEvents.length === 0) lines.push('_No events yet._');
  for (const event of projectEvents) {
    lines.push(`- ${event.createdAt.slice(0, 16).replace('T', ' ')} — ${describe(event)}`);
  }

  return `${lines.join('\n')}\n`;
}

export function snapshotToZip(snapshot: Snapshot): Buffer {
  const zip = new AdmZip();

  zip.addFile('snapshot.json', Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8'));
  zip.addFile(
    'events.jsonl',
    Buffer.from(`${snapshot.events.map((event) => JSON.stringify(event)).join('\n')}\n`, 'utf8'),
  );
  zip.addFile(
    'projects.jsonl',
    Buffer.from(`${snapshot.projects.map((project) => JSON.stringify(project)).join('\n')}\n`, 'utf8'),
  );
  zip.addFile(
    'README.txt',
    Buffer.from(
      'Octo export\n\n' +
        'snapshot.json is the complete, importable backup.\n' +
        'events.jsonl is the append-only event log.\n' +
        'projects/<project>.md is a human-readable version of each project.\n',
      'utf8',
    ),
  );

  for (const project of snapshot.projects) {
    const safeSlug = project.slug.replace(/[^a-zA-Z0-9-]/g, '_');
    zip.addFile(
      `projects/${safeSlug}.md`,
      Buffer.from(
        renderProjectMarkdown(project, snapshot.items, snapshot.events, snapshot.exportedAt),
        'utf8',
      ),
    );
  }

  return zip.toBuffer();
}

export function zipToSnapshot(buffer: Buffer): Snapshot {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('snapshot.json');
  if (!entry) throw new Error('Export is missing snapshot.json');

  return snapshotSchema.parse(JSON.parse(entry.getData().toString('utf8')));
}
