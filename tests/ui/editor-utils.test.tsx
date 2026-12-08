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
import {
  extractChecklistLabels,
  toggleMarkdownCheckbox,
} from '../../ui/src/utils/markdownChecklists';
import { computeFloatingOverlayPosition } from '../../ui/src/components/editor/overlayPosition';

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

describe('UI Markdown checklist toggling utility', () => {
  it('toggles 0-based checkboxes across bullet, ordered, nested, and blockquote items while preserving frontmatter and fenced blocks', () => {
    const raw =
      '---\r\n' +
      '# Preserved YAML comment\r\n' +
      'id: T-012\r\n' +
      'title: Checklist test\r\n' +
      '---\r\n' +
      '\r\n' +
      '```md\r\n' +
      '- [ ] Ignored inside backtick fence\r\n' +
      '```\r\n' +
      '\r\n' +
      '~~~\r\n' +
      '- [x] Ignored inside tilde fence\r\n' +
      '~~~\r\n' +
      '\r\n' +
      '<!-- - [ ] Ignored single-line comment -->\r\n' +
      '<!--\r\n' +
      '- [ ] Ignored multi-line comment\r\n' +
      '-->\r\n' +
      '\r\n' +
      '- [ ] First `item` with **bold** and [link](https://example.com)\r\n' +
      '  * [X] Nested checked item\r\n' +
      '1. [ ] Ordered item\r\n' +
      '> - [ ] Blockquote item\r\n' +
      '- [ ] \r\n' +
      '- [ ]\r\n';

    expect(extractChecklistLabels(raw)).toEqual([
      'First item with bold and link',
      'Nested checked item',
      'Ordered item',
      'Blockquote item',
      '',
    ]);

    const first = toggleMarkdownCheckbox(raw, 0, true);
    expect(first.changed).toBe(true);
    expect(first.nextChecked).toBe(true);
    expect(first.content).toContain('# Preserved YAML comment\r\n');
    expect(first.content).toContain('- [ ] Ignored inside backtick fence\r\n');
    expect(first.content).toContain('- [x] Ignored inside tilde fence\r\n');
    expect(first.content).toContain('<!-- - [ ] Ignored single-line comment -->\r\n');
    expect(first.content).toContain('- [x] First `item` with **bold** and [link](https://example.com)\r\n');

    const second = toggleMarkdownCheckbox(first.content, 1, false);
    expect(second.changed).toBe(true);
    expect(second.nextChecked).toBe(false);
    expect(second.content).toContain('  * [ ] Nested checked item\r\n');

    const fourth = toggleMarkdownCheckbox(second.content, 3);
    expect(fourth.changed).toBe(true);
    expect(fourth.nextChecked).toBe(true);
    expect(fourth.content).toContain('> - [x] Blockquote item\r\n');

    const emptyFifth = toggleMarkdownCheckbox(fourth.content, 4, true);
    expect(emptyFifth.changed).toBe(true);
    expect(emptyFifth.nextChecked).toBe(true);
    expect(emptyFifth.content).toContain('- [x] \r\n');
    expect(emptyFifth.content).toContain('- [ ]\r\n');

    const outOfRange = toggleMarkdownCheckbox(emptyFifth.content, 5);
    expect(outOfRange.changed).toBe(false);
    expect(outOfRange.content).toBe(emptyFifth.content);

    const negative = toggleMarkdownCheckbox(emptyFifth.content, -1);
    expect(negative.changed).toBe(false);
    expect(negative.content).toBe(emptyFifth.content);
  });

  it('aligns default task template empty checklist items (- [ ] ) with TipTap taskItem indexing', () => {
    const templateBody = [
      '## Acceptance Criteria',
      '',
      '- [ ] ',
      '- [ ] Named criterion',
      '',
    ].join('\n');

    expect(extractChecklistLabels(templateBody)).toEqual([
      '',
      'Named criterion',
    ]);

    const toggledEmpty = toggleMarkdownCheckbox(templateBody, 0, true);
    expect(toggledEmpty.changed).toBe(true);
    expect(toggledEmpty.content).toContain('- [x] \n- [ ] Named criterion');

    const toggledNamed = toggleMarkdownCheckbox(toggledEmpty.content, 1, true);
    expect(toggledNamed.changed).toBe(true);
    expect(toggledNamed.content).toContain('- [x] \n- [x] Named criterion');
  });
});

describe('Floating overlay position computation', () => {
  it('clamps horizontally inside a 680px slide-over drawer and subtracts containing-block offset when fallback is active', () => {
    const viewport = { width: 1440, height: 900 };
    const drawerBounds = { top: 12, left: 772, right: 1428, bottom: 888 };

    // Top-layer (:popover-open) -> containingBlockOffset = {0, 0}
    const topLayer = computeFloatingOverlayPosition({
      anchorRect: { top: 200, left: 1320, bottom: 220 },
      overlaySize: { width: 256, height: 220 },
      bounds: drawerBounds,
      viewport,
      containingBlockOffset: { x: 0, y: 0 },
      gap: 6,
    });
    expect(topLayer.placement).toBe('bottom');
    expect(topLayer.viewportLeft).toBe(1428 - 256);
    expect(topLayer.left).toBe(1172);
    expect(topLayer.top).toBe(226);

    // Non-popover fallback inside transformed drawer (left = 760, top = 0)
    const fallback = computeFloatingOverlayPosition({
      anchorRect: { top: 200, left: 820, bottom: 220 },
      overlaySize: { width: 256, height: 220 },
      bounds: drawerBounds,
      viewport,
      containingBlockOffset: { x: 760, y: 0 },
      gap: 6,
    });
    expect(fallback.viewportLeft).toBe(820);
    expect(fallback.left).toBe(60);
    expect(fallback.top).toBe(226);
  });

  it('flips upward when triggered near the bottom edge of the viewport or dialog', () => {
    const pos = computeFloatingOverlayPosition({
      anchorRect: { top: 820, left: 840, bottom: 840 },
      overlaySize: { width: 256, height: 220 },
      bounds: { top: 12, left: 772, right: 1428, bottom: 888 },
      viewport: { width: 1440, height: 900 },
      containingBlockOffset: { x: 0, y: 0 },
      gap: 6,
    });

    expect(pos.placement).toBe('top');
    expect(pos.viewportTop).toBe(820 - 6 - 220);
    expect(pos.top).toBe(594);
    expect(pos.left).toBe(840);
  });
});
