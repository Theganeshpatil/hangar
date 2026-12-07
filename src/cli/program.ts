import path from 'node:path';
import { Command } from 'commander';
import {
  StorageError,
  TaskStatusSchema,
  completeTask,
  createTask,
  importProject,
  initProject,
  listTasks,
  normalizeTaskId,
  prependProgressEntry,
  readConfig,
  resolveActiveProject,
  setTaskStatus,
  showTask,
  type ConfigOptions,
  type Priority,
  type StorageMode,
  type TaskStatus,
} from '../core/index.js';
import { startHubServer } from '../server/hub.js';
import { formatTaskTable } from './format.js';

export interface CliRuntime {
  cwd?: () => string;
  env?: NodeJS.ProcessEnv;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  exitOverride?: boolean;
  startUi?: (options: {
    port: number;
    configOptions: ConfigOptions;
  }) => Promise<{
    url: string;
    projectCount: number;
    close: () => Promise<void>;
  }>;
}

function parseCsvList(raw?: string): string[] | undefined {
  if (!raw) {
    return undefined;
  }
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function parseStatusFilters(raw?: string): TaskStatus[] | undefined {
  const values = parseCsvList(raw);
  if (!values) {
    return undefined;
  }
  return values.map((val) => {
    const parsed = TaskStatusSchema.safeParse(val);
    if (!parsed.success) {
      throw new StorageError(
        `Invalid status filter "${val}". Expected not_started, in_progress, blocked, or done.`,
        val,
      );
    }
    return parsed.data;
  });
}

/**
 * Builds the `hangar` Commander program with injectable runtime I/O for testing.
 */
export function createProgram(runtime?: CliRuntime): Command {
  const getCwd = runtime?.cwd ?? (() => process.cwd());
  const env = runtime?.env ?? process.env;
  const writeOut = runtime?.stdout ?? ((text: string) => process.stdout.write(text));
  const writeErr = runtime?.stderr ?? ((text: string) => process.stderr.write(text));
  const configOptions = { env };

  const program = new Command();
  program
    .name('hangar')
    .version('0.1.0')
    .description(
      'Local-first Markdown project tracker and control tower for AI coding agents',
    )
    .configureOutput({
      writeOut: (str) => writeOut(str),
      writeErr: (str) => writeErr(str),
    });

  if (runtime?.exitOverride) {
    program.exitOverride();
  }

  program
    .command('init')
    .description('Initialize Hangar storage for a repository and register it')
    .argument('[dir]', 'Target repository directory (defaults to current directory)')
    .option('-m, --mode <mode>', 'Storage mode: in-repo | shadow | shadow-symlink', 'in-repo')
    .option('--id <slug>', 'Custom project slug ID')
    .option('--name <name>', 'Human-readable project name')
    .action(
      async (
        dir: string | undefined,
        opts: { mode: StorageMode; id?: string; name?: string },
      ) => {
        const targetDir = dir ? path.resolve(getCwd(), dir) : getCwd();
        const result = await initProject(targetDir, {
          mode: opts.mode,
          id: opts.id,
          name: opts.name,
          configOptions,
        });
        writeOut(
          `Initialized "${result.project.id}" (${result.project.mode}) -> ${result.project.docsPath}\n`,
        );
      },
    );

  program
    .command('import')
    .description('Register an existing docs/ or .hangar/ project into config.json')
    .argument('[path]', 'Repository directory (defaults to current directory)')
    .option('--id <slug>', 'Override project slug ID')
    .option('--name <name>', 'Override project display name')
    .option('-m, --mode <mode>', 'Override storage mode: in-repo | shadow | shadow-symlink')
    .option('--docs <path>', 'Explicit docsPath override')
    .action(
      async (
        target: string | undefined,
        opts: { id?: string; name?: string; mode?: StorageMode; docs?: string },
      ) => {
        const targetPath = target ? path.resolve(getCwd(), target) : getCwd();
        const project = await importProject(targetPath, {
          id: opts.id,
          name: opts.name,
          mode: opts.mode,
          docsPath: opts.docs ? path.resolve(getCwd(), opts.docs) : undefined,
          configOptions,
        });
        writeOut(
          `Imported "${project.id}" (${project.mode}) -> ${project.docsPath}\n`,
        );
      },
    );

  program
    .command('list')
    .description('List active tasks reading YAML frontmatter only')
    .option('-s, --status <statuses>', 'Comma-separated status filter')
    .option('-m, --milestone <milestone>', 'Filter by milestone substring')
    .option('--json', 'Output JSON array instead of compact table')
    .option('-p, --project <id>', 'Target registered project ID')
    .action(
      async (opts: {
        status?: string;
        milestone?: string;
        json?: boolean;
        project?: string;
      }) => {
        const { project } = await resolveActiveProject({
          cwd: getCwd(),
          projectId: opts.project,
          configOptions,
        });
        const tasks = await listTasks(project.docsPath, {
          statuses: parseStatusFilters(opts.status),
          milestone: opts.milestone,
        });
        if (opts.json) {
          writeOut(`${JSON.stringify(tasks, null, 2)}\n`);
        } else {
          writeOut(`${formatTaskTable(tasks)}\n`);
        }
      },
    );

  program
    .command('new')
    .description('Allocate the next T-NNN ID and create a new task file')
    .argument('<title>', 'Short actionable task title')
    .option('--priority <priority>', 'Task priority: low | medium | high', 'medium')
    .option('-m, --milestone <milestone>', 'Milestone label')
    .option('-t, --tags <tags>', 'Comma-separated tags')
    .option('--depends-on <ids>', 'Comma-separated task IDs (e.g. T-001,T-002)')
    .option('--json', 'Output JSON summary')
    .option('-p, --project <id>', 'Target registered project ID')
    .action(
      async (
        title: string,
        opts: {
          priority: Priority;
          milestone?: string;
          tags?: string;
          dependsOn?: string;
          json?: boolean;
          project?: string;
        },
      ) => {
        const { project } = await resolveActiveProject({
          cwd: getCwd(),
          projectId: opts.project,
          configOptions,
        });
        const created = await createTask(project.docsPath, {
          title,
          priority: opts.priority,
          milestone: opts.milestone,
          tags: parseCsvList(opts.tags),
          dependsOn: parseCsvList(opts.dependsOn),
        });
        if (opts.json) {
          writeOut(`${JSON.stringify(created, null, 2)}\n`);
        } else {
          writeOut(`Created ${created.id}: ${created.filePath}\n`);
        }
      },
    );

  program
    .command('show')
    .description('Print a single task specification (frontmatter + body)')
    .argument('<taskId>', 'Task ID (e.g. T-001)')
    .option('-p, --project <id>', 'Target registered project ID')
    .action(async (taskId: string, opts: { project?: string }) => {
      const { project } = await resolveActiveProject({
        cwd: getCwd(),
        projectId: opts.project,
        configOptions,
      });
      const result = await showTask(project.docsPath, taskId);
      const output = result.content.endsWith('\n')
        ? result.content
        : `${result.content}\n`;
      writeOut(output);
    });

  program
    .command('status')
    .description('Atomically update a task status and updated date')
    .argument('<taskId>', 'Task ID (e.g. T-001)')
    .argument('<status>', 'New status: not_started | in_progress | blocked | done')
    .option('-p, --project <id>', 'Target registered project ID')
    .action(async (taskId: string, status: string, opts: { project?: string }) => {
      const { project } = await resolveActiveProject({
        cwd: getCwd(),
        projectId: opts.project,
        configOptions,
      });
      const updated = await setTaskStatus(project.docsPath, taskId, status);
      writeOut(`${updated.data.id} -> ${updated.data.status}\n`);
    });

  program
    .command('done')
    .description(
      'Mark a task done, rewrite asset links, archive it, and prepend progress.md',
    )
    .argument('<taskId>', 'Task ID (e.g. T-001)')
    .option('-n, --note <summary>', 'Progress log summary note')
    .option('-c, --commit <sha>', 'Optional Git commit SHA')
    .option('--no-archive', 'Keep completed task in tasks/ instead of moving to tasks/archive/')
    .option('-p, --project <id>', 'Target registered project ID')
    .action(
      async (
        taskId: string,
        opts: {
          note?: string;
          commit?: string;
          archive?: boolean;
          project?: string;
        },
        cmd: Command,
      ) => {
        const { project, config } = await resolveActiveProject({
          cwd: getCwd(),
          projectId: opts.project,
          configOptions,
        });
        const archive =
          cmd.getOptionValueSource('archive') === 'cli'
            ? Boolean(opts.archive)
            : config.defaults.archiveOnDone;

        const result = await completeTask(project.docsPath, taskId, {
          note: opts.note,
          commit: opts.commit,
          archive,
        });
        const actionLabel = result.archived ? 'Archived' : 'Completed';
        writeOut(`${actionLabel} ${result.taskId} -> ${result.filePath}\n`);
      },
    );

  program
    .command('log')
    .description('Prepend a dated milestone entry to progress.md')
    .argument('<summary>', 'Milestone summary text')
    .option('-t, --task <taskId>', 'Optional associated task ID (e.g. T-001)')
    .option('-c, --commit <sha>', 'Optional Git commit SHA')
    .option('-p, --project <id>', 'Target registered project ID')
    .action(
      async (
        summary: string,
        opts: { task?: string; commit?: string; project?: string },
      ) => {
        const { project } = await resolveActiveProject({
          cwd: getCwd(),
          projectId: opts.project,
          configOptions,
        });
        const taskId = opts.task ? normalizeTaskId(opts.task) : undefined;
        const result = await prependProgressEntry(project.docsPath, {
          summary,
          taskId,
          commit: opts.commit,
        });
        writeOut(`${result.line}\n`);
      },
    );

  program
    .command('ui')
    .description('Start the local Hangar Hub daemon on 127.0.0.1')
    .option(
      '-p, --port <port>',
      'TCP port on 127.0.0.1 (defaults to config.defaults.port)',
    )
    .action(async (opts: { port?: string }) => {
      const config = await readConfig(configOptions);
      let port = config.defaults.port;
      if (opts.port !== undefined) {
        if (!/^\d+$/.test(opts.port.trim())) {
          throw new StorageError(
            `Invalid port "${opts.port}". Expected an integer between 1 and 65535.`,
            opts.port,
          );
        }
        const parsedPort = Number.parseInt(opts.port.trim(), 10);
        if (parsedPort < 1 || parsedPort > 65535) {
          throw new StorageError(
            `Invalid port "${opts.port}". Expected an integer between 1 and 65535.`,
            opts.port,
          );
        }
        port = parsedPort;
      }

      if (runtime?.startUi) {
        const started = await runtime.startUi({ port, configOptions });
        writeOut(
          `Hangar Hub listening on ${started.url} (${started.projectCount} project(s))\n`,
        );
        return;
      }

      const running = await startHubServer({ port, configOptions });
      const projectCount = running.hub.index.listSummaries().length;
      writeOut(
        `Hangar Hub listening on ${running.url} (${projectCount} project(s))\n`,
      );

      await new Promise<void>((resolve) => {
        let closing = false;
        const shutdown = () => {
          if (closing) {
            return;
          }
          closing = true;
          process.off('SIGINT', shutdown);
          process.off('SIGTERM', shutdown);
          void running.close().finally(resolve);
        };
        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
      });
    });

  return program;
}
