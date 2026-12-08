import { mergeAttributes, Node, type AnyExtension } from '@tiptap/core';
import CodeBlock from '@tiptap/extension-code-block';
import Image, { type ImageOptions } from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import { TaskItem, TaskList, type TaskItemOptions } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { sanitizeMarkdownUrl } from '../../utils/sanitize';
import { CodeBlockNodeView } from './CodeBlockNodeView';
import { ImageNodeView } from './ImageNodeView';

const HTML_COMMENT_RE = /^<!--[\s\S]*-->$/;

/**
 * Atomic, visually-hidden node that preserves Markdown HTML comments
 * (e.g. `<!-- Filled when task is completed -->`) verbatim on round-trip.
 */
export const HtmlComment = Node.create({
  name: 'htmlComment',
  group: 'block',
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes() {
    return {
      raw: {
        default: '',
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-html-comment]',
        getAttrs: (el) => {
          if (el instanceof HTMLElement) {
            return { raw: el.getAttribute('data-raw') ?? '' };
          }
          return false;
        },
      },
    ];
  },

  renderHTML({ node }) {
    return [
      'div',
      {
        'data-html-comment': 'true',
        'data-raw': String(node.attrs.raw ?? ''),
        'aria-hidden': 'true',
        hidden: 'true',
        style: 'display:none',
      },
    ];
  },

  markdownTokenName: 'html',

  parseMarkdown(token, helpers) {
    const raw = String(token.raw ?? token.text ?? '').trim();
    if (!HTML_COMMENT_RE.test(raw)) {
      return [];
    }
    return helpers.createNode('htmlComment', { raw });
  },

  renderMarkdown(node) {
    return String(node.attrs?.raw ?? '').trim();
  },
});

/**
 * GFM link mark that rejects unsafe URL schemes (`javascript:`, `vbscript:`,
 * `data:text/html`) during both Markdown parsing and interactive editing.
 */
export const HangarLink = Link.extend({
  parseMarkdown(token, helpers) {
    const safeHref = sanitizeMarkdownUrl(String(token.href ?? ''));
    const children = helpers.parseInline(token.tokens || []);
    if (!safeHref) {
      return children;
    }
    return helpers.applyMark('link', children, {
      href: safeHref,
      title: token.title || null,
    });
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  HTMLAttributes: {
    rel: 'noreferrer noopener',
  },
  isAllowedUri: (url) => sanitizeMarkdownUrl(url) !== '',
});

export interface HangarImageOptions extends ImageOptions {
  projectId: string;
}

function parseHangarImageMarkdown(
  token: { href?: string; title?: string | null; text?: string },
  helpers: {
    createNode: (
      type: string,
      attrs?: Record<string, unknown>,
    ) => unknown;
    createTextNode: (text: string) => unknown;
  },
) {
  const safeSrc = sanitizeMarkdownUrl(String(token.href ?? ''));
  if (!safeSrc) {
    return token.text ? [helpers.createTextNode(String(token.text))] : [];
  }
  return helpers.createNode('image', {
    src: safeSrc,
    title: token.title || null,
    alt: token.text || '',
  });
}

/**
 * Image node that stores canonical relative `assets/` paths in `attrs.src`
 * while rendering rewritten `/api/projects/:id/assets/...` URLs via NodeView.
 */
export const HangarImage = Image.extend<HangarImageOptions>({
  addOptions() {
    const parent = this.parent?.();
    return {
      allowBase64: true,
      HTMLAttributes: {},
      resize: false,
      ...parent,
      inline: true,
      projectId: '',
    };
  },

  parseMarkdown(token, helpers) {
    return parseHangarImageMarkdown(
      token as { href?: string; title?: string | null; text?: string },
      helpers as unknown as Parameters<typeof parseHangarImageMarkdown>[1],
    ) as ReturnType<NonNullable<typeof Image.config.parseMarkdown>>;
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },
});

function computeBacktickFence(code: string): string {
  const matches = code.match(/`+/g);
  let maxLen = 2;
  if (matches) {
    for (const run of matches) {
      if (run.length > maxLen) {
        maxLen = run.length;
      }
    }
  }
  return '`'.repeat(Math.max(3, maxLen + 1));
}

function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return target.closest('textarea, input, select, button') !== null;
}

function renderCodeBlockMarkdown(
  node: { attrs?: Record<string, unknown>; content?: unknown },
  helpers: { renderChildren: (content: unknown) => string },
): string {
  const language = String(node.attrs?.language ?? '').trim();
  const content = node.content ? helpers.renderChildren(node.content) : '';
  const fence = computeBacktickFence(content);
  if (!content) {
    return `${fence}${language}\n\n${fence}`;
  }
  return `${fence}${language}\n${content}\n${fence}`;
}

/**
 * Fenced code block supporting both standard code blocks and inline-rendered
 * `mermaid` diagrams with click-to-edit source + live preview.
 */
export const HangarCodeBlock = CodeBlock.extend({
  renderMarkdown(node, helpers) {
    return renderCodeBlockMarkdown(
      node as { attrs?: Record<string, unknown>; content?: unknown },
      helpers as unknown as { renderChildren: (content: unknown) => string },
    );
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView, {
      stopEvent: ({ event }) => isInteractiveControlTarget(event.target),
      ignoreMutation: ({ mutation }) => {
        if (
          mutation.target instanceof Element &&
          mutation.target.closest('[data-node-view-content-react]') !== null
        ) {
          return false;
        }
        return true;
      },
    });
  },
});

export interface HangarTaskItemOptions extends TaskItemOptions {
  getOnCleanCheckboxToggle?: () =>
    | ((checkboxIndex: number, nextChecked: boolean) => boolean)
    | undefined;
  getCheckboxesDisabled?: () => boolean;
}

function getTaskItemIndex(doc: ProseMirrorNode, targetPos: number): number {
  let index = 0;
  let found = -1;
  doc.descendants((node, pos) => {
    if (found !== -1) {
      return false;
    }
    if (node.type.name === 'taskItem') {
      if (pos === targetPos) {
        found = index;
        return false;
      }
      index += 1;
    }
    return true;
  });
  return found;
}

/**
 * Task item preserving T-012 accessible checkbox labels and optional surgical
 * clean auto-save interception when a task body has no unsaved draft edits.
 */
export const HangarTaskItem = TaskItem.extend<HangarTaskItemOptions>({
  addOptions() {
    const parent = this.parent?.();
    return {
      nested: true,
      HTMLAttributes: {},
      taskListTypeName: 'taskList',
      ...parent,
      a11y: {
        checkboxLabel: (node) =>
          node.textContent.trim() || 'Checklist item',
      },
      getOnCleanCheckboxToggle: undefined,
      getCheckboxesDisabled: undefined,
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'li',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': this.name,
        'data-checked': String(Boolean(node.attrs.checked)),
      }),
      [
        'label',
        [
          'input',
          {
            type: 'checkbox',
            checked: node.attrs.checked ? 'checked' : null,
          },
        ],
        ['span'],
      ],
      ['div', 0],
    ];
  },

  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const listItem = document.createElement('li');
      const checkboxWrapper = document.createElement('label');
      const checkboxStyler = document.createElement('span');
      const checkbox = document.createElement('input');
      const content = document.createElement('div');

      checkboxStyler.style.cssText =
        'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';

      const updateA11y = (currentNode: ProseMirrorNode) => {
        const label =
          this.options.a11y?.checkboxLabel?.(
            currentNode,
            Boolean(currentNode.attrs.checked),
          ) ??
          (currentNode.textContent.trim() || 'Checklist item');
        checkbox.setAttribute('aria-label', label);
        checkboxStyler.textContent = label;
      };

      updateA11y(node);
      checkboxWrapper.contentEditable = 'false';
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(node.attrs.checked);
      checkbox.disabled = Boolean(this.options.getCheckboxesDisabled?.());

      checkbox.addEventListener('mousedown', (event) => event.preventDefault());
      checkbox.addEventListener('change', (event) => {
        const target = event.target as HTMLInputElement;
        const nextChecked = target.checked;

        if (!editor.isEditable || this.options.getCheckboxesDisabled?.()) {
          target.checked = !nextChecked;
          return;
        }

        const position = typeof getPos === 'function' ? getPos() : undefined;
        const cleanHandler = this.options.getOnCleanCheckboxToggle?.();
        if (typeof position === 'number' && cleanHandler) {
          const checkboxIndex = getTaskItemIndex(editor.state.doc, position);
          if (checkboxIndex >= 0 && cleanHandler(checkboxIndex, nextChecked)) {
            return;
          }
        }

        if (typeof position === 'number') {
          editor
            .chain()
            .focus(undefined, { scrollIntoView: false })
            .command(({ tr }) => {
              const currentPos = getPos();
              if (typeof currentPos !== 'number') {
                return false;
              }
              const currentNode = tr.doc.nodeAt(currentPos);
              tr.setNodeMarkup(currentPos, undefined, {
                ...currentNode?.attrs,
                checked: nextChecked,
              });
              return true;
            })
            .run();
        }
      });

      for (const [key, value] of Object.entries(this.options.HTMLAttributes)) {
        listItem.setAttribute(key, String(value));
      }
      listItem.dataset.type = this.name;
      listItem.dataset.checked = String(Boolean(node.attrs.checked));
      checkboxWrapper.append(checkbox, checkboxStyler);
      listItem.append(checkboxWrapper, content);
      for (const [key, value] of Object.entries(HTMLAttributes)) {
        listItem.setAttribute(key, String(value));
      }

      return {
        dom: listItem,
        contentDOM: content,
        ignoreMutation: (mutation) => {
          if (
            mutation.target === listItem ||
            mutation.target === checkboxWrapper ||
            mutation.target === checkbox ||
            checkboxWrapper.contains(mutation.target as globalThis.Node)
          ) {
            return true;
          }
          return false;
        },
        update: (updatedNode) => {
          if (updatedNode.type.name !== this.name) {
            return false;
          }
          listItem.dataset.checked = String(Boolean(updatedNode.attrs.checked));
          checkbox.checked = Boolean(updatedNode.attrs.checked);
          checkbox.disabled = Boolean(this.options.getCheckboxesDisabled?.());
          updateA11y(updatedNode);
          return true;
        },
      };
    };
  },
});

export interface HangarExtensionConfig {
  projectId?: string;
  placeholder?: string;
  headless?: boolean;
  getOnCleanCheckboxToggle?: () =>
    | ((checkboxIndex: number, nextChecked: boolean) => boolean)
    | undefined;
  getCheckboxesDisabled?: () => boolean;
  extraExtensions?: AnyExtension[];
}

export function createHangarExtensions(
  config: HangarExtensionConfig = {},
): AnyExtension[] {
  const {
    projectId = '',
    placeholder = "Type '/' for commands, or paste images/PDFs…",
    headless = false,
    getOnCleanCheckboxToggle,
    getCheckboxesDisabled,
    extraExtensions = [],
  } = config;

  const codeBlockExt = headless
    ? CodeBlock.extend({
        renderMarkdown(node, helpers) {
          return renderCodeBlockMarkdown(
            node as { attrs?: Record<string, unknown>; content?: unknown },
            helpers as unknown as { renderChildren: (content: unknown) => string },
          );
        },
      })
    : HangarCodeBlock;

  const imageExt = headless
    ? Image.extend({
        parseMarkdown(token, helpers) {
          return parseHangarImageMarkdown(
            token as { href?: string; title?: string | null; text?: string },
            helpers as unknown as Parameters<typeof parseHangarImageMarkdown>[1],
          ) as ReturnType<NonNullable<typeof Image.config.parseMarkdown>>;
        },
      }).configure({ inline: true, allowBase64: true })
    : HangarImage.configure({ projectId });

  const taskItemExt = headless
    ? TaskItem.configure({ nested: true })
    : HangarTaskItem.configure({
        nested: true,
        getOnCleanCheckboxToggle,
        getCheckboxesDisabled,
      });

  const extensions: AnyExtension[] = [
    StarterKit.configure({
      codeBlock: false,
      link: false,
      underline: false,
      trailingNode: false,
      dropcursor: {
        color: 'var(--accent)',
        width: 2,
      },
    }),
    HangarLink,
    codeBlockExt,
    imageExt,
    TaskList,
    taskItemExt,
    Table.configure({
      resizable: false,
    }),
    TableRow,
    TableHeader,
    TableCell,
    HtmlComment,
    Markdown.configure({
      markedOptions: {
        gfm: true,
        breaks: false,
      },
      indentation: {
        style: 'space',
        size: 2,
      },
    }),
  ];

  if (!headless) {
    extensions.push(
      Placeholder.configure({
        placeholder: ({ node }) => {
          if (node.type.name === 'heading') {
            return `Heading ${node.attrs.level ?? 1}`;
          }
          return placeholder;
        },
        showOnlyCurrent: true,
      }),
    );
  }

  extensions.push(...extraExtensions);
  return extensions;
}
