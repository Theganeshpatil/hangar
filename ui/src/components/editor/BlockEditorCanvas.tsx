import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  assetLabelFromName,
  collectClipboardAssetFiles,
  isPdfAsset,
  openMarkdownLink,
} from '../../utils/markdownAssets';
import { isSaveShortcut } from '../../utils/keyboard';
import { BlockDragHandle } from './BlockDragHandle';
import { LinkPopover, type ActiveLinkState } from './LinkPopover';
import { normalizeSerializedMarkdown } from './markdownCodec';
import { createHangarExtensions } from './markdownExtensions';
import { SelectionBubbleMenu } from './SelectionBubbleMenu';
import {
  SlashCommandMenu,
  type SlashCommandMenuHandle,
} from './SlashCommandMenu';
import {
  SlashCommandExtension,
  buildSlashCommands,
  type SlashMenuState,
} from './slashCommandExtension';
import { TableControlsBar } from './TableControlsBar';

export interface UploadedAssetResult {
  fileName: string;
  markdownPath: string;
  mimeType: string;
}

export interface BlockEditorCanvasHandle {
  insertUploadedAssets: (assets: UploadedAssetResult[]) => void;
  focus: () => void;
}

interface BlockEditorCanvasProps {
  projectId: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSave?: () => void | Promise<void>;
  saving?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  minHeightClass?: string;
  onNavigateRelative?: (href: string) => boolean;
  onCleanCheckboxToggle?: (checkboxIndex: number, nextChecked: boolean) => boolean;
  checkboxesDisabled?: boolean;
  onUploadFiles: (files: File[]) => Promise<UploadedAssetResult[]>;
  onRequestAttachFile?: () => void;
  uploading?: boolean;
}

function getMountedEditorDom(editor: Editor | null): HTMLElement | null {
  if (!editor || editor.isDestroyed) {
    return null;
  }
  try {
    return editor.view?.dom ?? null;
  } catch {
    return null;
  }
}

export const BlockEditorCanvas = forwardRef<
  BlockEditorCanvasHandle,
  BlockEditorCanvasProps
>(function BlockEditorCanvas(
  {
    projectId,
    value,
    onChange,
    onSave,
    saving = false,
    readOnly = false,
    placeholder,
    ariaLabel = 'Markdown editor',
    minHeightClass = 'min-h-[340px]',
    onNavigateRelative,
    onCleanCheckboxToggle,
    checkboxesDisabled = false,
    onUploadFiles,
    onRequestAttachFile,
    uploading = false,
  },
  ref,
) {
  const [slashState, setSlashState] = useState<SlashMenuState | null>(null);
  const [linkPopover, setLinkPopover] = useState<ActiveLinkState | null>(null);
  const [isInTable, setIsInTable] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const slashMenuRef = useRef<SlashCommandMenuHandle>(null);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const isHydratingRef = useRef(false);
  const baselineRef = useRef(value);
  const lastMarkdownRef = useRef(value);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const savingRef = useRef(saving);
  savingRef.current = saving;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const onNavigateRelativeRef = useRef(onNavigateRelative);
  onNavigateRelativeRef.current = onNavigateRelative;
  const onCleanCheckboxToggleRef = useRef(onCleanCheckboxToggle);
  onCleanCheckboxToggleRef.current = onCleanCheckboxToggle;
  const checkboxesDisabledRef = useRef(checkboxesDisabled);
  checkboxesDisabledRef.current = checkboxesDisabled;
  const onUploadFilesRef = useRef(onUploadFiles);
  onUploadFilesRef.current = onUploadFiles;
  const onRequestAttachFileRef = useRef(onRequestAttachFile);
  onRequestAttachFileRef.current = onRequestAttachFile;
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  const insertAssetsIntoEditor = useCallback(
    (ed: Editor | null, assets: UploadedAssetResult[]) => {
      if (!ed || assets.length === 0) {
        return;
      }
      const nodes = assets.map((asset) => {
        const label = assetLabelFromName(asset.fileName);
        if (isPdfAsset(asset.markdownPath, asset.mimeType)) {
          return {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: label,
                marks: [
                  {
                    type: 'link',
                    attrs: { href: asset.markdownPath },
                  },
                ],
              },
            ],
          };
        }
        return {
          type: 'paragraph',
          content: [
            {
              type: 'image',
              attrs: {
                src: asset.markdownPath,
                alt: label,
              },
            },
          ],
        };
      });
      ed.chain().focus().insertContent(nodes).run();
    },
    [],
  );

  const extensions = useMemo(
    () =>
      createHangarExtensions({
        projectId,
        placeholder,
        getOnCleanCheckboxToggle: () => onCleanCheckboxToggleRef.current,
        getCheckboxesDisabled: () => checkboxesDisabledRef.current,
        extraExtensions: [
          SlashCommandExtension.configure({
            getItems: () =>
              buildSlashCommands(() => onRequestAttachFileRef.current?.()),
            onStateChange: (next) => setSlashState(next),
            onKeyDownProxy: (event) =>
              slashMenuRef.current?.onKeyDown(event) ?? false,
          }),
        ],
      }),
    [projectId, placeholder],
  );

  const editor = useEditor(
    {
      extensions,
      editable: !readOnly,
      content: value,
      contentType: 'markdown',
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': ariaLabel,
          'data-testid': 'block-editor-content',
          class: `hangar-prose hangar-block-prose ${minHeightClass} px-8 py-4 outline-none`,
        },
        handleKeyDown: (_view, event) => {
          if (isSaveShortcut(event)) {
            event.preventDefault();
            if (!readOnlyRef.current && onSaveRef.current && !savingRef.current) {
              void onSaveRef.current();
            }
            return true;
          }
          return false;
        },
        handleDrop: (_view, event) => {
          setDragOver(false);
          if (readOnlyRef.current) {
            return false;
          }
          const files = collectClipboardAssetFiles(event.dataTransfer);
          if (files.length === 0) {
            return false;
          }
          event.preventDefault();
          event.stopPropagation();
          void onUploadFilesRef.current(files).then((uploaded) => {
            insertAssetsIntoEditor(editorRef.current, uploaded);
          });
          return true;
        },
        handleDOMEvents: {
          paste: (_view, event) => {
            if (readOnlyRef.current) {
              return false;
            }
            const files = collectClipboardAssetFiles(event.clipboardData);
            if (files.length === 0) {
              return false;
            }
            event.preventDefault();
            void onUploadFilesRef.current(files).then((uploaded) => {
              insertAssetsIntoEditor(editorRef.current, uploaded);
            });
            return true;
          },
          click: (view, event) => {
            const target = event.target as Element | null;
            const anchor = target?.closest('a');
            if (!anchor) {
              setLinkPopover(null);
              return false;
            }
            const href = anchor.getAttribute('href') ?? '';
            if (!href) {
              return false;
            }
            event.preventDefault();
            if (readOnlyRef.current || event.metaKey || event.ctrlKey) {
              openMarkdownLink(
                href,
                projectIdRef.current,
                onNavigateRelativeRef.current,
              );
              setLinkPopover(null);
              return true;
            }
            let pos: number | null = null;
            try {
              pos = view.posAtDOM(anchor, 0);
            } catch {
              pos = null;
            }
            const rect = anchor.getBoundingClientRect();
            setLinkPopover({
              href,
              pos,
              anchorEl: anchor,
              rect: {
                top: rect.top,
                left: rect.left,
                bottom: rect.bottom,
              },
            });
            return true;
          },
        },
      },
      onUpdate: ({ editor: ed, transaction }) => {
        if (isHydratingRef.current || !transaction.docChanged) {
          return;
        }
        const rawMd = ed.getMarkdown();
        const normalized = normalizeSerializedMarkdown(
          rawMd,
          baselineRef.current,
        );
        lastMarkdownRef.current = normalized;
        onChangeRef.current(normalized);
      },
      onSelectionUpdate: ({ editor: ed }) => {
        setIsInTable(ed.isActive('table'));
      },
      onTransaction: ({ editor: ed }) => {
        setIsInTable(ed.isActive('table'));
      },
    },
    [extensions],
  );

  editorRef.current = editor;

  // Sync external `value` changes (doc switch, disk reload, clean checkbox toggle, raw switch)
  // without emitting spurious `onChange` updates.
  useEffect(() => {
    if (!editor) {
      return;
    }
    if (value === lastMarkdownRef.current) {
      return;
    }
    baselineRef.current = value;
    lastMarkdownRef.current = value;
    isHydratingRef.current = true;
    try {
      editor.commands.setContent(value, {
        emitUpdate: false,
        contentType: 'markdown',
      });
    } finally {
      isHydratingRef.current = false;
    }
  }, [editor, value]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  useEffect(() => {
    const dom = getMountedEditorDom(editor);
    if (!dom) {
      return;
    }
    dom.setAttribute('aria-label', ariaLabel);
  }, [editor, ariaLabel]);

  useEffect(() => {
    const dom = getMountedEditorDom(editor);
    if (!dom) {
      return;
    }
    const inputs = dom.querySelectorAll<HTMLInputElement>(
      'li[data-type="taskItem"] input[type="checkbox"]',
    );
    inputs.forEach((input) => {
      input.disabled = checkboxesDisabled;
    });
  }, [editor, checkboxesDisabled, value]);

  useImperativeHandle(
    ref,
    () => ({
      insertUploadedAssets: (assets) => {
        insertAssetsIntoEditor(editor, assets);
      },
      focus: () => {
        editor?.commands.focus();
      },
    }),
    [editor, insertAssetsIntoEditor],
  );

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (readOnly) {
      return;
    }
    if (
      e.dataTransfer.types.includes('Files') ||
      e.dataTransfer.files.length > 0
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dragOver) {
        setDragOver(true);
      }
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    setDragOver(false);
    if (readOnly || e.defaultPrevented) {
      return;
    }
    const files = collectClipboardAssetFiles(e.dataTransfer);
    if (files.length > 0) {
      e.preventDefault();
      void onUploadFiles(files).then((uploaded) => {
        insertAssetsIntoEditor(editorRef.current, uploaded);
      });
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`hangar-block-editor relative flex flex-col rounded-xl border transition-colors ${
        dragOver
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30'
          : 'border-[var(--border-subtle)]'
      } bg-[var(--bg-canvas)]`}
    >
      {editor ? (
        <>
          <TableControlsBar editor={editor} visible={isInTable && !readOnly} />
          {!readOnly ? <BlockDragHandle editor={editor} /> : null}
          {!readOnly ? <SelectionBubbleMenu editor={editor} /> : null}
          <EditorContent editor={editor} className="min-w-0 flex-1" />
          <SlashCommandMenu ref={slashMenuRef} state={slashState} />
          <LinkPopover
            linkState={linkPopover}
            onApply={(nextHref) => {
              const chain = editor.chain().focus();
              if (typeof linkPopover?.pos === 'number') {
                chain.setTextSelection(linkPopover.pos);
              }
              chain.extendMarkRange('link').setLink({ href: nextHref }).run();
            }}
            onUnlink={() => {
              const chain = editor.chain().focus();
              if (typeof linkPopover?.pos === 'number') {
                chain.setTextSelection(linkPopover.pos);
              }
              chain.extendMarkRange('link').unsetLink().run();
            }}
            onOpen={(href) => {
              openMarkdownLink(href, projectId, onNavigateRelative);
            }}
            onClose={() => setLinkPopover(null)}
          />
        </>
      ) : (
        <div className={`${minHeightClass} p-4 text-xs text-[var(--text-muted)]`}>
          Loading editor…
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
        <span>
          {uploading
            ? 'Uploading attachment to assets/…'
            : 'Type / for blocks · Paste or drop images/PDFs · Cmd/Ctrl+Click links'}
        </span>
        <span>Cmd/Ctrl+S to save</span>
      </div>
    </div>
  );
});
