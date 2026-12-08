import { describe, expect, it } from 'vitest';
import {
  allocateNextAdrId,
  buildNewAdrDocument,
  getTaskEditState,
  patchContractDocument,
  splitFrontmatter,
} from '../../ui/src/utils/frontmatter';
import {
  buildAgentHandoffPrompt,
  resolveTaskHandoffPath,
} from '../../ui/src/utils/handoff';
import { sanitizeMarkdownUrl } from '../../ui/src/utils/sanitize';
import { stripMarkdownHtmlComments } from '../../ui/src/components/MarkdownView';

describe('UI frontmatter utilities', () => {
  it('preserves YAML comments, unknown keys, and CRLF line endings when patching', () => {
    const raw =
      '---\r\n' +
      '# Keep this comment\r\n' +
      'id: T-006\r\n' +
      'title: Old Title\r\n' +
      'status: not_started\r\n' +
      'priority: medium\r\n' +
      'custom_extra: keep-me\r\n' +
      'created: 2026-12-08\r\n' +
      'updated: 2026-12-08\r\n' +
      '---\r\n' +
      '\r\n## Goal\r\n\r\nOld body.\r\n';

    const patched = patchContractDocument(raw, {
      patch: {
        title: 'New Title',
        updated: '2026-12-09',
        milestone: 'M2: Hub & Web UI',
      },
      body: '\r\n## Goal\r\n\r\nUpdated body.\r\n',
    });

    expect(patched).toContain('# Keep this comment\r\n');
    expect(patched).toContain('custom_extra: keep-me\r\n');
    expect(patched).toContain('title: New Title\r\n');
    expect(patched).toContain('milestone: "M2: Hub & Web UI"\r\n');
    expect(patched).toContain('updated: 2026-12-09\r\n');
    expect(patched.endsWith('## Goal\r\n\r\nUpdated body.\r\n')).toBe(true);
  });

  it('splits frontmatter and body cleanly across LF documents', () => {
    const raw = '---\nid: ADR-001\ntitle: Test\n---\n\nBody text\n';
    const split = splitFrontmatter(raw);
    expect(split).not.toBeNull();
    expect(split?.rawFrontmatter).toBe('id: ADR-001\ntitle: Test\n');
    expect(split?.body).toBe('\nBody text\n');
  });

  it('allocates next zero-padded ADR ID and builds valid template', () => {
    const nextId = allocateNextAdrId([
      { id: 'ADR-001' },
      { id: 'ADR-009' },
      { id: 'ADR-003' },
    ]);
    expect(nextId).toBe('ADR-010');

    const doc = buildNewAdrDocument({
      id: nextId,
      title: 'Adopt Split Editor',
      status: 'proposed',
      date: '2026-12-08',
    });
    expect(doc).toContain('id: ADR-010');
    expect(doc).toContain('status: proposed');
    expect(doc).toContain('date: 2026-12-08');
    expect(doc).toContain('## Context');
    expect(doc).toContain('## Decision');
  });

  it('mirrors getTaskEditState ownership rules', () => {
    expect(getTaskEditState({ status: 'not_started', archived: false })).toBe(
      'editable',
    );
    expect(getTaskEditState({ status: 'blocked', archived: false })).toBe(
      'editable',
    );
    expect(getTaskEditState({ status: 'in_progress', archived: false })).toBe(
      'soft_locked',
    );
    expect(getTaskEditState({ status: 'done', archived: false })).toBe(
      'archived_readonly',
    );
    expect(getTaskEditState({ status: 'not_started', archived: true })).toBe(
      'archived_readonly',
    );
  });
});

describe('UI handoff prompt builder', () => {
  const task = {
    id: 'T-006',
    relativePath: 'tasks/T-006-rich-editor.md',
  };

  it('formats exact in-repo handoff path (default docs/ and custom docsPath)', () => {
    expect(
      buildAgentHandoffPrompt(
        {
          mode: 'in-repo',
          repoPath: '/Users/dev/hangar',
          docsPath: '/Users/dev/hangar/docs',
          canonicalDocsPath: '/Users/dev/hangar/docs',
        },
        task,
      ),
    ).toBe(
      'Read docs/tasks/T-006-rich-editor.md. If the spec is sparse or has open design choices, confirm them with me first and update the spec before coding; then implement, verify acceptance criteria, fill Implementation Notes, and run hangar done T-006.',
    );

    expect(
      resolveTaskHandoffPath(
        {
          mode: 'in-repo',
          repoPath: '/Users/dev/hangar',
          docsPath: '/Users/dev/hangar/planning/docs',
          canonicalDocsPath: '/Users/dev/hangar/planning/docs',
        },
        task,
      ),
    ).toBe('planning/docs/tasks/T-006-rich-editor.md');
  });

  it('formats exact shadow-symlink handoff prompt', () => {
    expect(
      buildAgentHandoffPrompt(
        {
          mode: 'shadow-symlink',
          repoPath: '/Users/dev/team-app',
          docsPath: '/Users/dev/.hangar/shadow/team-app',
          canonicalDocsPath: '/Users/dev/.hangar/shadow/team-app',
        },
        task,
      ),
    ).toBe(
      'Read .hangar/tasks/T-006-rich-editor.md. If the spec is sparse or has open design choices, confirm them with me first and update the spec before coding; then implement, verify acceptance criteria, fill Implementation Notes, and run hangar done T-006.',
    );
  });

  it('formats exact shadow canonical absolute handoff prompt', () => {
    expect(
      buildAgentHandoffPrompt(
        {
          mode: 'shadow',
          repoPath: '/Users/dev/secret-app',
          docsPath: '/Users/dev/.hangar/shadow/secret-app',
          canonicalDocsPath: '/Users/dev/.hangar/shadow/secret-app',
        },
        task,
      ),
    ).toBe(
      'Read /Users/dev/.hangar/shadow/secret-app/tasks/T-006-rich-editor.md. If the spec is sparse or has open design choices, confirm them with me first and update the spec before coding; then implement, verify acceptance criteria, fill Implementation Notes, and run hangar done T-006.',
    );
  });
});

describe('UI Markdown URL sanitizer', () => {
  it('blocks javascript, vbscript, and non-image data URLs while preserving safe URLs', () => {
    expect(sanitizeMarkdownUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeMarkdownUrl('  java\nscript:alert(1)')).toBe('');
    expect(sanitizeMarkdownUrl('vbscript:msgbox(1)')).toBe('');
    expect(sanitizeMarkdownUrl('data:text/html,<script>alert(1)</script>')).toBe(
      '',
    );

    expect(sanitizeMarkdownUrl('https://example.com/docs')).toBe(
      'https://example.com/docs',
    );
    expect(sanitizeMarkdownUrl('mailto:dev@example.com')).toBe(
      'mailto:dev@example.com',
    );
    expect(sanitizeMarkdownUrl('../assets/shot-123456.png')).toBe(
      '../assets/shot-123456.png',
    );
    expect(sanitizeMarkdownUrl('assets/arch.svg')).toBe('assets/arch.svg');
    expect(sanitizeMarkdownUrl('#acceptance-criteria')).toBe(
      '#acceptance-criteria',
    );
  });
});

describe('UI Markdown HTML comment stripping', () => {
  it('strips HTML comments outside fenced code blocks while preserving comments inside code fences', () => {
    const md = [
      '## Acceptance Criteria',
      '',
      '- [ ] Criterion 1',
      '',
      '<!-- Filled when task is completed -->',
      '',
      '<!-- multi-line',
      'comment -->',
      '',
      '```html',
      '<!-- keep me inside code fence -->',
      '```',
    ].join('\n');

    const stripped = stripMarkdownHtmlComments(md);
    expect(stripped).not.toContain('Filled when task is completed');
    expect(stripped).not.toContain('multi-line');
    expect(stripped).toContain('<!-- keep me inside code fence -->');
  });
});
