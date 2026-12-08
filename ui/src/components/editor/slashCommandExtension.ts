import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  run: (ctx: { editor: Editor; range: Range }) => void;
}

export interface SlashMenuState {
  open: boolean;
  query: string;
  items: SlashCommandItem[];
  clientRect: (() => DOMRect | null) | null;
  command: (item: SlashCommandItem) => void;
}

export const SLASH_COMMAND_PLUGIN_KEY = new PluginKey('hangarSlashCommand');

export function buildSlashCommands(
  onTriggerAttach?: () => void,
): SlashCommandItem[] {
  const items: SlashCommandItem[] = [
    {
      id: 'paragraph',
      label: 'Paragraph',
      description: 'Plain text block',
      keywords: ['text', 'p', 'paragraph', 'normal'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setParagraph().run();
      },
    },
    {
      id: 'h1',
      label: 'Heading 1',
      description: 'Large section heading',
      keywords: ['h1', 'heading', 'title', '#'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run();
      },
    },
    {
      id: 'h2',
      label: 'Heading 2',
      description: 'Medium section heading',
      keywords: ['h2', 'heading', 'subtitle', '##'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run();
      },
    },
    {
      id: 'h3',
      label: 'Heading 3',
      description: 'Small section heading',
      keywords: ['h3', 'heading', '###'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run();
      },
    },
    {
      id: 'bullet-list',
      label: 'Bullet List',
      description: 'Unordered list of items',
      keywords: ['ul', 'bullet', 'list', '-'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBulletList().run();
      },
    },
    {
      id: 'ordered-list',
      label: 'Numbered List',
      description: 'Ordered numbered list',
      keywords: ['ol', 'ordered', 'numbered', '1.'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleOrderedList().run();
      },
    },
    {
      id: 'task-list',
      label: 'Checklist',
      description: 'GFM task list (- [ ])',
      keywords: ['todo', 'task', 'checklist', 'checkbox', '[]'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleTaskList().run();
      },
    },
    {
      id: 'table',
      label: 'Table',
      description: 'Insert a 3x3 GFM table',
      keywords: ['table', 'grid', 'columns'],
      run: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
      },
    },
    {
      id: 'blockquote',
      label: 'Blockquote',
      description: 'Indented quote block',
      keywords: ['quote', 'blockquote', '>'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBlockquote().run();
      },
    },
    {
      id: 'code-block',
      label: 'Code Block',
      description: 'Fenced code block',
      keywords: ['code', 'fence', 'pre', '```'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setCodeBlock().run();
      },
    },
    {
      id: 'mermaid',
      label: 'Mermaid Diagram',
      description: 'Inline-rendered ```mermaid diagram',
      keywords: ['mermaid', 'diagram', 'flowchart', 'sequence', 'chart'],
      run: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertContent({
            type: 'codeBlock',
            attrs: { language: 'mermaid' },
            content: [
              {
                type: 'text',
                text: 'flowchart LR\n  A[Start] --> B[Done]',
              },
            ],
          })
          .run();
      },
    },
    {
      id: 'divider',
      label: 'Divider',
      description: 'Horizontal rule (---)',
      keywords: ['hr', 'divider', 'rule', 'line', '---'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setHorizontalRule().run();
      },
    },
  ];

  if (onTriggerAttach) {
    items.push({
      id: 'attach',
      label: 'Attach Image / PDF',
      description: 'Upload image or PDF into assets/',
      keywords: ['image', 'img', 'pdf', 'upload', 'attach', 'file'],
      run: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onTriggerAttach();
      },
    });
  }

  return items;
}

export function filterSlashCommands(
  items: SlashCommandItem[],
  query: string,
): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return items;
  }
  return items.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.includes(q)),
  );
}

export interface SlashCommandOptions {
  getItems: () => SlashCommandItem[];
  onStateChange: (state: SlashMenuState | null) => void;
  onKeyDownProxy: (event: KeyboardEvent) => boolean;
}

export const SlashCommandExtension = Extension.create<SlashCommandOptions>({
  name: 'hangarSlashCommand',

  addOptions() {
    return {
      getItems: () => [],
      onStateChange: () => {},
      onKeyDownProxy: () => false,
    };
  },

  addProseMirrorPlugins() {
    return [
      Suggestion<SlashCommandItem>({
        pluginKey: SLASH_COMMAND_PLUGIN_KEY,
        editor: this.editor,
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        allow: ({ editor, state, range }) => {
          if (!editor.isEditable) {
            return false;
          }
          // Do not trigger inside code blocks or inline code
          if (editor.isActive('codeBlock') || editor.isActive('code')) {
            return false;
          }
          const $from = state.doc.resolve(range.from);
          const parentOffset = $from.parentOffset;
          if (parentOffset > 0) {
            const charBefore = $from.parent.textBetween(
              parentOffset - 1,
              parentOffset,
            );
            if (charBefore && !/\s/.test(charBefore)) {
              return false;
            }
          }
          return true;
        },
        items: ({ query }) =>
          filterSlashCommands(this.options.getItems(), query),
        command: ({ editor, range, props }) => {
          props.run({ editor, range });
        },
        render: () => {
          const emit = (
            props: SuggestionProps<SlashCommandItem>,
            open: boolean,
          ) => {
            if (!open) {
              this.options.onStateChange(null);
              return;
            }
            this.options.onStateChange({
              open: true,
              query: props.query,
              items: props.items,
              clientRect: props.clientRect ?? null,
              command: (item) => props.command(item),
            });
          };

          return {
            onStart: (props) => emit(props, true),
            onUpdate: (props) => emit(props, true),
            onKeyDown: ({ event }) => this.options.onKeyDownProxy(event),
            onExit: () => {
              this.options.onStateChange(null);
            },
          };
        },
      }),
    ];
  },
});
