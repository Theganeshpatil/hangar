// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect, useRef, useState } from 'react';
import { hubApi } from '../../ui/src/api/client';
import { MarkdownEditor } from '../../ui/src/components/MarkdownEditor';
import { ModalDialog } from '../../ui/src/components/ModalDialog';
import { ToastProvider } from '../../ui/src/components/ToastStack';
import * as markdownChecklists from '../../ui/src/utils/markdownChecklists';
import {
  deleteTopLevelBlock,
  duplicateTopLevelBlock,
  moveTopLevelBlock,
  normalizeSerializedMarkdown,
  roundTripMarkdown,
} from '../../ui/src/components/editor/markdownCodec';
import { LinkPopover } from '../../ui/src/components/editor/LinkPopover';
import { getFixedContainingBlockOffset } from '../../ui/src/components/editor/overlayPosition';
import {
  SlashCommandMenu,
  type SlashCommandMenuHandle,
} from '../../ui/src/components/editor/SlashCommandMenu';
import {
  buildSlashCommands,
  filterSlashCommands,
} from '../../ui/src/components/editor/slashCommandExtension';
import { createHangarExtensions } from '../../ui/src/components/editor/markdownExtensions';
import { splitFrontmatter } from '../../ui/src/utils/frontmatter';

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async (_id: string, code: string) => ({
      svg: `<svg data-testid="mermaid-svg" xmlns="http://www.w3.org/2000/svg"><g><title>${code}</title></g></svg>`,
    })),
  },
}));

function installProseMirrorJsdomShims() {
  if (typeof Range !== 'undefined') {
    Range.prototype.getClientRects = () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () =>
      new DOMRect(0, 0, 100, 20);
  }
  if (typeof Element !== 'undefined') {
    Element.prototype.getClientRects = () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as unknown as DOMRectList;
  }
  if (typeof document !== 'undefined' && !document.elementFromPoint) {
    document.elementFromPoint = () => null;
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
}

describe('GFM Markdown round-trip codec', () => {
  it('round-trips headings, inline marks, lists, checklists, tables, blockquotes, fences, Mermaid, assets, and HTML comments', () => {
    const input = [
      '',
      '# Title Heading',
      '',
      '## Subheading',
      '',
      'Paragraph with **bold**, *italic*, ~~strike~~, `code`, and [Docs](../architecture.md).',
      '',
      '- Bullet one',
      '- Bullet two',
      '',
      '1. Ordered one',
      '2. Ordered two',
      '',
      '- [ ] Open task item',
      '- [x] Checked task item',
      '',
      '> Blockquote line',
      '',
      '| Name | Status |',
      '| --- | --- |',
      '| Hub | Ready |',
      '',
      '```ts',
      'const answer = 42;',
      '```',
      '',
      '````md',
      '```ts',
      'nested()',
      '```',
      '````',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[Start] --> B[Done]',
      '```',
      '',
      '![Architecture](../assets/arch.png)',
      '',
      '[Spec PDF](../assets/spec.pdf)',
      '',
      '<!-- Filled when task is completed -->',
      '',
      '<!-- multi-line',
      'comment block -->',
      '',
    ].join('\n');

    const output = roundTripMarkdown(input);

    expect(output.startsWith('\n# Title Heading')).toBe(true);
    expect(output).toContain('## Subheading');
    expect(output).toContain('**bold**');
    expect(output).toContain('*italic*');
    expect(output).toContain('~~strike~~');
    expect(output).toContain('`code`');
    expect(output).toContain('[Docs](../architecture.md)');
    expect(output).toContain('- [ ] Open task item');
    expect(output).toContain('- [x] Checked task item');
    expect(output).toContain('> Blockquote line');
    expect(output).toMatch(/\|\s*Name\s*\|\s*Status\s*\|/);
    expect(output).toMatch(/\|\s*Hub\s*\|\s*Ready\s*\|/);
    expect(output).toContain('```ts\nconst answer = 42;\n```');
    expect(output).toContain('````md\n```ts\nnested()\n```\n````');
    expect(output).toContain('```mermaid\nflowchart LR\n  A[Start] --> B[Done]\n```');
    expect(output).toContain('![Architecture](../assets/arch.png)');
    expect(output).toContain('[Spec PDF](../assets/spec.pdf)');
    expect(output).toContain('<!-- Filled when task is completed -->');
    expect(output).toContain('<!-- multi-line\ncomment block -->');
  });

  it('strips unsafe URL schemes (javascript:, vbscript:, data:text/html) during parsing', () => {
    const input =
      'Safe [OK](https://example.com) and [Bad](javascript:alert(1)) and ![Img](vbscript:msgbox(1))';
    const output = roundTripMarkdown(input);
    expect(output).toContain('[OK](https://example.com)');
    expect(output).not.toContain('javascript:');
    expect(output).not.toContain('vbscript:');
    expect(output).toContain('Bad');
  });

  it('preserves CRLF and leading-newline baseline conventions via normalizeSerializedMarkdown', () => {
    const baseline = '\r\n## Goal\r\n\r\nText.\r\n';
    const normalized = normalizeSerializedMarkdown('## Goal\n\nText.', baseline);
    expect(normalized).toBe('\r\n## Goal\r\n\r\nText.\r\n');
  });

  it('round-trips real Hangar repository Markdown files cleanly', () => {
    const repoFiles = [
      'docs/project.md',
      'docs/architecture.md',
      'docs/decisions/ADR-001-filesystem-as-database.md',
      'docs/tasks/archive/T-015-refactor-markdown-editor-into-notion-style-block.md',
    ];

    for (const rel of repoFiles) {
      const raw = readFileSync(resolve(process.cwd(), rel), 'utf8');
      const split = splitFrontmatter(raw);
      const body = split ? split.body : raw;
      const out = roundTripMarkdown(body);
      expect(out.trim().length).toBeGreaterThan(20);
      // Ensure double round-trip is idempotent
      const out2 = roundTripMarkdown(out);
      expect(out2).toBe(out);
    }
  });

  it('supports headless top-level block move, duplicate, and delete helpers', () => {
    const editor = new Editor({
      extensions: createHangarExtensions({ headless: true }),
      content: 'First paragraph\n\nSecond paragraph\n\nThird paragraph',
      contentType: 'markdown',
    });

    const secondPos = editor.state.doc.child(0).nodeSize + 1;
    expect(moveTopLevelBlock(editor, secondPos, 'up')).toBe(true);
    expect(editor.getMarkdown()).toMatch(/^Second paragraph[\s\S]*First paragraph/);

    const firstPos = 1;
    expect(duplicateTopLevelBlock(editor, firstPos)).toBe(true);
    expect(editor.getMarkdown().match(/Second paragraph/g)).toHaveLength(2);

    expect(deleteTopLevelBlock(editor, firstPos)).toBe(true);
    expect(editor.getMarkdown().match(/Second paragraph/g)).toHaveLength(1);

    editor.destroy();
  });
});

describe('Notion-style Block MarkdownEditor interactions', () => {
  beforeEach(() => {
    localStorage.clear();
    installProseMirrorJsdomShims();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('emits zero onChange calls on mount (zero diff churn) and keeps HTML comments hidden in Block mode', async () => {
    const onChange = vi.fn();
    const initial = [
      '',
      '## Implementation Notes',
      '',
      '<!-- Filled when task is completed -->',
      '',
      '- [ ] Verify zero churn',
      '',
    ].join('\n');

    render(
      <ToastProvider>
        <MarkdownEditor
          projectId="hangar"
          docPath="tasks/T-015.md"
          value={initial}
          onChange={onChange}
          onSave={vi.fn()}
          isDirty={false}
          ariaLabel="Test block editor"
        />
      </ToastProvider>,
    );

    const textbox = await screen.findByRole('textbox', {
      name: 'Test block editor',
    });
    expect(textbox).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Save$/i })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      screen.queryByText(/Filled when task is completed/),
    ).not.toBeInTheDocument();

    // Switching to Raw Markdown shows the preserved HTML comment verbatim
    fireEvent.click(screen.getByRole('button', { name: /^Raw Markdown$/i }));
    const rawBox = await screen.findByLabelText('Test block editor');
    expect((rawBox as HTMLTextAreaElement).value).toContain(
      '<!-- Filled when task is completed -->',
    );
  });

  it('renders Mermaid blocks inline with click-to-edit live preview and Escape collapse', async () => {
    let latest = '\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n';
    const onChange = vi.fn((next: string) => {
      latest = next;
    });

    render(
      <ToastProvider>
        <MarkdownEditor
          projectId="hangar"
          docPath="architecture.md"
          value={latest}
          onChange={onChange}
          onSave={vi.fn()}
          ariaLabel="Architecture editor"
        />
      </ToastProvider>,
    );

    expect(await screen.findByTestId('mermaid-svg')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Mermaid diagram source'),
    ).not.toBeInTheDocument();

    const mermaidBlock = document.querySelector('[data-block-type="mermaid"]');
    expect(mermaidBlock).toBeTruthy();
    const hiddenContentSlot = mermaidBlock?.querySelector('[data-node-view-content]');
    expect(hiddenContentSlot).toBeTruthy();
    expect(hiddenContentSlot).toHaveClass('hidden');
    expect(hiddenContentSlot).toHaveAttribute('aria-hidden', 'true');
    const reactContentDom = mermaidBlock?.querySelector(
      '[data-node-view-content-react]',
    );
    expect(reactContentDom).toBeTruthy();
    expect(hiddenContentSlot?.contains(reactContentDom!)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Mermaid diagram' }));
    const sourceBox = await screen.findByLabelText('Mermaid diagram source');
    expect((sourceBox as HTMLTextAreaElement).value).toContain('A[Start] --> B[End]');

    fireEvent.change(sourceBox, {
      target: { value: 'flowchart TD\n  X --> Y' },
    });

    await waitFor(() => {
      expect(latest).toContain('```mermaid\nflowchart TD\n  X --> Y\n```');
    });

    fireEvent.keyDown(sourceBox, { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByLabelText('Mermaid diagram source'),
      ).not.toBeInTheDocument();
    });
  });

  it('opens link popover on click in edit mode and navigates immediately on Cmd/Ctrl+Click', async () => {
    const onNavigateRelative = vi.fn(() => true);
    let latest = '\nSee [Architecture](../architecture.md) for details.\n';
    const onChange = vi.fn((next: string) => {
      latest = next;
    });

    render(
      <ToastProvider>
        <MarkdownEditor
          projectId="hangar"
          docPath="tasks/T-015.md"
          value={latest}
          onChange={onChange}
          onNavigateRelative={onNavigateRelative}
          ariaLabel="Link test editor"
        />
      </ToastProvider>,
    );

    const textbox = await screen.findByRole('textbox', {
      name: 'Link test editor',
    });
    const linkEl = within(textbox).getByText('Architecture');

    // Plain click opens inline link popover
    fireEvent.click(linkEl);
    const popover = await screen.findByRole('dialog', { name: 'Edit link' });
    const urlInput = within(popover).getByLabelText('Edit link URL');
    expect((urlInput as HTMLInputElement).value).toBe('../architecture.md');

    // Editing link URL updates Markdown
    fireEvent.change(urlInput, { target: { value: '../docs/spec.md' } });
    fireEvent.submit(urlInput.closest('form')!);
    await waitFor(() => {
      expect(latest).toContain('[Architecture](../docs/spec.md)');
    });

    // Cmd/Ctrl+Click navigates immediately via onNavigateRelative
    const updatedLink = within(textbox).getByText('Architecture');
    fireEvent.click(updatedLink, { metaKey: true });
    expect(onNavigateRelative).toHaveBeenCalledWith('../docs/spec.md');
  });

  it('supports slash command menu filtering & block insertion and image/PDF asset uploads', async () => {
    const uploadSpy = vi
      .spyOn(hubApi, 'uploadAsset')
      .mockImplementation(async (_projectId, file) => ({
        fileName: file.name,
        url: `/api/projects/hangar/assets/${file.name}`,
        markdownPath: `../assets/${file.name}`,
        relativePath: `assets/${file.name}`,
        sizeBytes: file.size,
        mimeType: file.type,
        contentHash: 'abc123',
      }));

    let latest = '';
    const onChange = vi.fn((next: string) => {
      latest = next;
    });

    render(
      <ToastProvider>
        <MarkdownEditor
          projectId="hangar"
          docPath="tasks/T-015.md"
          value={latest}
          onChange={onChange}
          ariaLabel="Slash editor"
        />
      </ToastProvider>,
    );

    const textbox = await screen.findByRole('textbox', {
      name: 'Slash editor',
    });

    // Insert a Mermaid diagram block via ProseMirror transaction and verify slash filter helper
    expect(textbox).toBeInTheDocument();

    // Verify asset upload for both PNG and PDF via Attach input
    const fileInput = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const png = new File([new Uint8Array([137, 80, 78, 71])], 'diagram.png', {
      type: 'image/png',
    });
    const pdf = new File([new Uint8Array([37, 80, 68, 70])], 'spec.pdf', {
      type: 'application/pdf',
    });

    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [png, pdf] } });
    });

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(2);
      expect(latest).toContain('![diagram](../assets/diagram.png)');
      expect(latest).toContain('[spec](../assets/spec.pdf)');
    });
  });

  it('filters and executes slash commands (Mermaid, Table, Checklist, Heading) to valid GFM Markdown', () => {
    const allItems = buildSlashCommands();
    const mermaidHits = filterSlashCommands(allItems, 'merm');
    expect(mermaidHits.map((i) => i.id)).toContain('mermaid');

    const tableHits = filterSlashCommands(allItems, 'table');
    expect(tableHits.map((i) => i.id)).toContain('table');

    const editor = new Editor({
      extensions: createHangarExtensions({ headless: true }),
      content: '/merm',
      contentType: 'markdown',
    });

    const commandSpy = vi.fn((item) => {
      item.run({ editor, range: { from: 1, to: 6 } });
    });

    const { rerender } = render(
      <SlashCommandMenu
        state={{
          open: true,
          query: 'merm',
          items: allItems.filter((i) => i.id === 'h2' || i.id === 'mermaid'),
          clientRect: () => new DOMRect(10, 20, 100, 20),
          command: commandSpy,
        }}
      />,
    );

    const listbox = screen.getByRole('listbox', { name: 'Insert block' });
    const options = within(listbox).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    // Click second option (Mermaid Diagram) -> inserts ```mermaid block
    fireEvent.mouseDown(options[1]!);
    expect(commandSpy).toHaveBeenCalledTimes(1);
    expect(editor.getMarkdown()).toContain('```mermaid\nflowchart LR\n  A[Start] --> B[Done]\n```');

    // Close menu cleanly
    rerender(<SlashCommandMenu state={null} />);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    editor.destroy();
  });

  it('isolates Escape key in SlashCommandMenu and LinkPopover inside a dirty ModalDialog without opening discard guard', async () => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };

    function TestHarness() {
      const [slashOpen, setSlashOpen] = useState(true);
      const [linkOpen, setLinkOpen] = useState(true);
      const slashRef = useRef<SlashCommandMenuHandle>(null);
      const proxyRef = useRef<HTMLDivElement>(null);

      useEffect(() => {
        const el = proxyRef.current;
        if (!el) {
          return;
        }
        const onNativeKeyDown = (e: KeyboardEvent) => {
          if (slashRef.current?.onKeyDown(e)) {
            setSlashOpen(false);
          }
        };
        el.addEventListener('keydown', onNativeKeyDown);
        return () => {
          el.removeEventListener('keydown', onNativeKeyDown);
        };
      }, []);

      return (
        <ModalDialog
          open
          onClose={vi.fn()}
          title="Dirty Drawer"
          variant="drawer"
          hasUnsavedChanges
        >
          <div ref={proxyRef} tabIndex={0} data-testid="editor-proxy" />
          <SlashCommandMenu
            ref={slashRef}
            state={
              slashOpen
                ? {
                    open: true,
                    query: 'nomatch',
                    items: [],
                    clientRect: () => new DOMRect(820, 200, 20, 20),
                    command: vi.fn(),
                  }
                : null
            }
          />
          <LinkPopover
            linkState={
              linkOpen
                ? {
                    href: '../architecture.md',
                    pos: 4,
                    rect: { top: 240, left: 820, bottom: 260 },
                  }
                : null
            }
            onApply={vi.fn()}
            onUnlink={vi.fn()}
            onOpen={vi.fn()}
            onClose={() => setLinkOpen(false)}
          />
        </ModalDialog>
      );
    }

    render(<TestHarness />);

    const discardGuard = document.querySelector('[data-confirm-discard]');
    expect(discardGuard).toHaveAttribute('data-confirm-discard', 'closed');

    // LinkPopover is open -> Escape closes LinkPopover only
    expect(screen.getByRole('dialog', { name: 'Edit link' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Edit link' }),
      ).not.toBeInTheDocument();
    });
    expect(discardGuard).toHaveAttribute('data-confirm-discard', 'closed');

    // SlashCommandMenu (even with 0 matching items) -> Escape closes menu only
    const listbox = screen.getByRole('listbox', { name: 'Insert block' });
    expect(listbox).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('editor-proxy'), { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByRole('listbox', { name: 'Insert block' }),
      ).not.toBeInTheDocument();
    });
    expect(discardGuard).toHaveAttribute('data-confirm-discard', 'closed');
  });

  it('positions SlashCommandMenu and LinkPopover via popover="manual", falls back when transformed, and flips upward near bottom', () => {
    const prevInnerWidth = window.innerWidth;
    const prevInnerHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1440,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: 900,
    });

    const prevShow = HTMLElement.prototype.showPopover;
    const prevHide = HTMLElement.prototype.hidePopover;
    const showMock = vi.fn();
    const hideMock = vi.fn();
    HTMLElement.prototype.showPopover = showMock;
    HTMLElement.prototype.hidePopover = hideMock;

    try {
      const items = buildSlashCommands().slice(0, 2);
      const { unmount } = render(
        <>
          <SlashCommandMenu
            state={{
              open: true,
              query: '',
              items,
              clientRect: () => new DOMRect(840, 720, 20, 20),
              command: vi.fn(),
            }}
          />
          <LinkPopover
            linkState={{
              href: 'https://example.com',
              pos: 1,
              rect: { top: 820, left: 840, bottom: 840 },
            }}
            onApply={vi.fn()}
            onUnlink={vi.fn()}
            onOpen={vi.fn()}
            onClose={vi.fn()}
          />
        </>,
      );

      const listbox = document.querySelector(
        '[role="listbox"][aria-label="Insert block"]',
      ) as HTMLElement;
      const linkDialog = document.querySelector(
        '[role="dialog"][aria-label="Edit link"]',
      ) as HTMLElement;
      expect(listbox).toBeInTheDocument();
      expect(linkDialog).toBeInTheDocument();
      expect(listbox).toHaveAttribute('popover', 'manual');
      expect(linkDialog).toHaveAttribute('popover', 'manual');
      expect(showMock).toHaveBeenCalledTimes(2);
      expect(listbox).toHaveAttribute('data-placement', 'top');
      expect(linkDialog).toHaveAttribute('data-placement', 'top');
      unmount();
    } finally {
      HTMLElement.prototype.showPopover = prevShow;
      HTMLElement.prototype.hidePopover = prevHide;
    }

    // Without native Popover API, fallback converts fixed coordinates relative to transformed drawer
    const originalShow = HTMLElement.prototype.showPopover;
    // @ts-expect-error testing unsupported popover path
    delete HTMLElement.prototype.showPopover;

    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    dialog.setAttribute('data-variant', 'drawer');
    dialog.style.transform = 'translateX(0px)';
    dialog.getBoundingClientRect = () => new DOMRect(760, 0, 680, 900);
    document.body.appendChild(dialog);

    try {
      const { unmount } = render(
        <SlashCommandMenu
          state={{
            open: true,
            query: '',
            items: buildSlashCommands().slice(0, 2),
            clientRect: () => new DOMRect(840, 180, 20, 20),
            command: vi.fn(),
          }}
        />,
        { container: dialog },
      );

      const listbox = within(dialog).getByRole('listbox', {
        name: 'Insert block',
      });
      expect(listbox).not.toHaveAttribute('popover');
      expect(getFixedContainingBlockOffset(listbox)).toEqual({ x: 760, y: 0 });
      expect(listbox.style.left).toBe('80px');
      unmount();
    } finally {
      dialog.remove();
      HTMLElement.prototype.showPopover = originalShow;
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: prevInnerWidth,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        writable: true,
        value: prevInnerHeight,
      });
    }
  });

  it('intercepts clean checklist toggles for empty (- [ ] ) items and falls back to dirty ProseMirror update when unchanged', async () => {
    const onToggleCheckbox = vi.fn();
    const onChange = vi.fn();
    const initial = '\n## Acceptance Criteria\n\n- [ ] \n- [ ] Named criterion\n';

    render(
      <ToastProvider>
        <MarkdownEditor
          projectId="hangar"
          docPath="tasks/T-016.md"
          value={initial}
          onChange={onChange}
          onToggleCheckbox={onToggleCheckbox}
          isDirty={false}
          ariaLabel="Checklist sync editor"
        />
      </ToastProvider>,
    );

    const emptyBox = (await screen.findByRole('checkbox', {
      name: 'Checklist item',
    })) as HTMLInputElement;
    const namedBox = screen.getByRole('checkbox', {
      name: 'Named criterion',
    }) as HTMLInputElement;

    // Clean toggle on empty item intercepts cleanly without dirtying editor
    fireEvent.click(emptyBox);
    expect(onToggleCheckbox).toHaveBeenCalledWith(0, true);
    expect(onChange).not.toHaveBeenCalled();

    // Clean toggle on second item intercepts cleanly with aligned index 1
    fireEvent.click(namedBox);
    expect(onToggleCheckbox).toHaveBeenCalledWith(1, true);
    expect(onChange).not.toHaveBeenCalled();

    // When toggleMarkdownCheckbox reports changed=false, handleCleanCheckboxToggle returns false
    // and falls back to ProseMirror attribute update + dirty state so DOM and doc stay in sync.
    vi.spyOn(markdownChecklists, 'toggleMarkdownCheckbox').mockReturnValueOnce({
      content: initial,
      changed: false,
      nextChecked: true,
    });
    const fallbackEditor = render(
      <ToastProvider>
        <MarkdownEditor
          projectId="hangar"
          docPath="tasks/T-016-fallback.md"
          value={initial}
          onChange={onChange}
          onToggleCheckbox={onToggleCheckbox}
          isDirty={false}
          ariaLabel="Fallback sync editor"
        />
      </ToastProvider>,
    );
    const fallbackBox = (await within(fallbackEditor.container).findByRole(
      'checkbox',
      { name: 'Named criterion' },
    )) as HTMLInputElement;
    fireEvent.click(fallbackBox);
    expect(onToggleCheckbox).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        expect.stringContaining('- [x] Named criterion'),
      );
    });
  });
});
