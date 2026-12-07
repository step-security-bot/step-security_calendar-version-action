import * as core from '@actions/core';
import * as exec from '@actions/exec';
import axios, { isAxiosError } from 'axios';
import fs from 'fs';
import { Octokit } from '@octokit/rest';
import { Context } from '@actions/github/lib/context';
import { ActionLogger, CalverConfig, HookSystem, hookNames, loadConfig, TagCache } from './support';
import { validateInputs, ValidationError, VersionGenerator } from './versioning';

// ── Git manager ───────────────────────────────────────────────────────────────

interface ReleaseOptions {
    prerelease?: boolean;
    draft?: boolean;
}

async function collectStdout(cmd: string, args: string[]): Promise<string> {
    let out = '';
    await exec.exec(cmd, args, {
        listeners: { stdout: (data: Buffer) => { out += data.toString(); } },
    });
    return out;
}

class GitManager {
    async getTags(): Promise<string[]> {
        const out = await collectStdout('git', ['tag']);
        return out.split('\n').filter(Boolean);
    }

    async createTag(version: string): Promise<void> {
        await exec.exec('git', ['tag', version]);
        await exec.exec('git', ['push', 'origin', version]);
    }

    async createRelease(
        version: string,
        releaseType: string,
        octokit: Octokit,
        context: Context,
        options: ReleaseOptions = {}
    ): Promise<void> {
        await octokit.rest.repos.createRelease({
            ...context.repo,
            tag_name: version,
            name: version,
            prerelease: releaseType === 'pre',
            draft: options.draft || false,
        });
    }
}

// ── Version lock ──────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

class VersionLock {
    constructor(private readonly gitManager: GitManager) {}

    async acquireLock(version: string, maxRetries = 3, delay = 1000): Promise<boolean> {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                await exec.exec('git', ['fetch', '--tags', '--force']);
                const tags = await this.gitManager.getTags();
                if (!tags.includes(version)) return true;
                if (attempt < maxRetries - 1) await sleep(delay);
            } catch (err) {
                core.warning(`Lock acquisition attempt ${attempt + 1} failed: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        return false;
    }
}

// ── Subscription validation ───────────────────────────────────────────────────

async function validateSubscription() {
  const eventPath = process.env.GITHUB_EVENT_PATH
  let repoPrivate: boolean | undefined

  if (eventPath && fs.existsSync(eventPath)) {
    const eventData = JSON.parse(fs.readFileSync(eventPath, 'utf8'))
    repoPrivate = eventData?.repository?.private
  }

  const upstream = 'alepee/calendar-version-action';
  const action = process.env.GITHUB_ACTION_REPOSITORY;
  const docsUrl = 'https://docs.stepsecurity.io/actions/stepsecurity-maintained-actions';

  core.info('');
  core.info('\u001b[1;36mStepSecurity Maintained Action\u001b[0m');
  core.info(`Secure drop-in replacement for ${upstream}`);
  if (repoPrivate === false) core.info('\u001b[32m\u2713 Free for public repositories\u001b[0m');
  core.info(`\u001b[36mLearn more:\u001b[0m ${docsUrl}`);
  core.info('');

  if (repoPrivate === false) return;

  const serverUrl = process.env.GITHUB_SERVER_URL || 'https://github.com';
  const body: Record<string, string> = { action: action || '' };
  if (serverUrl !== 'https://github.com') body.ghes_server = serverUrl;
  try {
    await axios.post(
      `https://agent.api.stepsecurity.io/v1/github/${process.env.GITHUB_REPOSITORY}/actions/maintained-actions-subscription`,
      body, { timeout: 3000 }
    );
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 403) {
      core.error(`\u001b[1;31mThis action requires a StepSecurity subscription for private repositories.\u001b[0m`);
      core.error(`\u001b[31mLearn how to enable a subscription: ${docsUrl}\u001b[0m`);
      process.exit(1);
    }
    core.info('Timeout or API not reachable. Continuing to next step.');
  }
}

// ── Entry point ───────────────────────────────────────────────────────────────

async function resolveConfig(): Promise<{ format: string; dateFormat: string }> {
    const file: CalverConfig = await loadConfig();
    return {
        format: core.getInput('format') || file.format || '%NOW%-%COUNT%',
        dateFormat: core.getInput('dateFormat') || file.dateFormat || 'yyyy.MM.dd',
    };
}

async function buildVersionContext(
    tagCache: TagCache,
    generator: VersionGenerator,
    now: Date,
): Promise<{ tags: string[]; cachedCount: number }> {
    const cached = tagCache.get(generator.format, now);

    if (cached === undefined) {
        ActionLogger.debug('Cache miss, fetching tags from Git');
        const git = new GitManager();
        const fetchedTags = await git.getTags();
        ActionLogger.debug('Existing tags', fetchedTags);
        const count = generator.findHighestCount(fetchedTags, generator.generatePattern(now));
        tagCache.set(generator.format, now, count);
        return { tags: fetchedTags, cachedCount: count };
    }

    ActionLogger.debug('Using cached count', { cachedCount: cached });
    return { tags: [], cachedCount: cached };
}

async function run(): Promise<void> {
    await validateSubscription();

    const hooks = new HookSystem();
    const tagCache = new TagCache();

    try {
        const config = await resolveConfig();
        ActionLogger.debug('Configuration loaded', config);

        validateInputs(config.format, config.dateFormat);

        const generator = new VersionGenerator(config.format, config.dateFormat);
        const gitManager = new GitManager();
        const versionLock = new VersionLock(gitManager);

        const now = new Date();
        const { tags, cachedCount } = await buildVersionContext(tagCache, generator, now);

        const version = generator.generate({ date: now, tags, cachedCount });

        await hooks.trigger(hookNames.PRE_VERSION, { version });

        if (!await versionLock.acquireLock(version)) {
            throw new Error('Failed to acquire version lock. Version might already exist.');
        }

        await hooks.trigger(hookNames.POST_VERSION, { version });

        core.setOutput('version', version);
        ActionLogger.info(`✨ Successfully generated version: ${version}`);

    } catch (error) {
        if (error instanceof ValidationError) {
            ActionLogger.error(`Validation Error: ${error.message}`);
            core.setFailed(`Validation Error: ${error.message}`);
            return;
        }

        const msg = error instanceof Error ? error.message : String(error);
        ActionLogger.error(`Error: ${msg}`);
        core.setFailed(`Error: ${msg}`);
    }
}

run();

export default run;
