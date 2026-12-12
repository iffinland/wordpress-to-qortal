import path from 'node:path';
import { atomicWriteJson, readJsonIfExists } from './storage/atomic.js';
import { legacyExportDirectory } from './storage/paths.js';
import { resolveLatestSourceBatch, readIndexEntries, readIndexedItem } from './source-index.js';
import { QmsError } from './errors.js';
import { stat, readFile } from 'node:fs/promises';
import { MediaDownloader } from '../media/downloader.js';
import { resolveProjectConfig } from './config.js';
import { load as loadHtml } from 'cheerio';
import { createHash } from 'node:crypto';
import { fitPackage, PUBLISHER_PACKAGE_LIMIT_BYTES } from './publication/limits.js';

import { reviewDestination, approveDestination } from './destination.js';

const ACTIVE = new Set(['scanning', 'preparing', 'verifying']);
const ACTIONABLE = new Set(['new', 'modified', 'route_changed', 'reserved']);
/**
 * A saved package path is reused only when it is in the legacy export folder
 * or in the current project files folder; otherwise the package is exported
 * again to the current folder.
 */
export function isExportLocation(paths, file) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return false;
  const roots = [legacyExportDirectory(paths.dataRoot), ...(paths.filesRoot ? [paths.filesRoot] : [])];
  const resolved = path.resolve(file);
  return roots.some(root => resolved.startsWith(path.resolve(root) + path.sep));
}
function problem(message, code = 'WORKFLOW_BLOCKED') { return new QmsError(code, message); }
function megabytes(bytes) { return Math.ceil(bytes / (1024 * 1024)) + ' MB'; }
function checked(result) {
  if (!result || ['failed', 'blocked', 'cancelled', 'paused', 'partial'].includes(result.status)) {
    throw problem(result?.error?.message ?? result?.errors?.[0]?.message ?? 'Preparation stopped. Review the issue and resume.', result?.error?.code ?? 'WORKFLOW_STOPPED');
  }
  return result;
}
export function normalizeWorkflowOptions(value = {}) {
  const mode = value.mode ?? 'sample';
  if (!['sample', 'range', 'archive', 'updates'].includes(mode)) throw problem('Choose a content selection.');
  const limit = value.limit ?? 5;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw problem('Choose between 1 and 100 sample items.');
  const contentTypes = value.contentTypes ?? ['post'];
  if (!Array.isArray(contentTypes) || !contentTypes.length || contentTypes.some((type) => !['post', 'page'].includes(type))) throw problem('Select posts or pages.');
  const query = {};
  for (const key of ['after', 'before']) {
    if (!value[key]) continue;
    const date = Date.parse(value[key]);
    if (!Number.isFinite(date)) throw problem('Enter a valid date.');
    query[key] = new Date(date).toISOString();
  }
  if (query.after && query.before && query.after > query.before) throw problem('The start date is after the end date.');
  if (mode === 'range' && !query.after && !query.before) throw problem('Enter a date range.');
  const batchSize = value.batchSize ?? 15;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) throw problem('Invalid preparation batch size.');
  // Owner-excluded source ids (e.g. a WordPress page id) are never requested
  // from the source and never planned.
  const rawExclude = Array.isArray(value.excludeSourceIds) ? value.excludeSourceIds
    : (typeof value.excludeSourceIds === 'string' ? value.excludeSourceIds.split(/[\s,]+/) : []);
  const excludeSourceIds = [...new Set(rawExclude.map((entry) => String(entry).trim()).filter(Boolean))];
  if (excludeSourceIds.some((entry) => !/^\d{1,20}$/.test(entry))) throw problem('Excluded items must be numeric source IDs.');
  return { mode, limit, contentTypes: [...new Set(contentTypes)], ...query, batchSize, ...(excludeSourceIds.length ? { excludeSourceIds } : {}) };
}

function excludedKey(config, sourceKey) {
  if (!config.excludeSourceIds?.length) return false;
  return config.excludeSourceIds.includes(String(sourceKey ?? '').split(':').pop());
}

export class WorkflowService {
  /** options.packageLimits ({ limit, reserve, perItem }) exists for tests; the product uses the Publisher limit. */
  constructor(handle, options = {}) { this.packageLimits = { limit: PUBLISHER_PACKAGE_LIMIT_BYTES, ...(options.packageLimits ?? {}) }; this.cancelRequested = false; this.handle = handle; this.file = path.join(handle.paths.root, 'workflow.json'); this.active = false; this.pauseRequested = false; }
  async load() { return await readJsonIfExists(this.file) ?? { schema: 'qms-guided-workflow@1', status: 'draft', batches: [], cursor: 0 }; }
  /** Saves run one after another: a progress message must never write back an older state. */
  save(patch) {
    const run = async () => {
      const state = { ...await this.load(), ...patch, updatedAt: new Date().toISOString() };
      await atomicWriteJson(this.file, state, { mode: 0o600 });
      return state;
    };
    const result = (this.saving ?? Promise.resolve()).then(run, run);
    this.saving = result.catch(() => {});
    return result;
  }
  async adoptLegacy() {
    const handoffs = await this.handle.publication.list();
    const latestHandoff = handoffs.find(entry => !entry.supersededAt);
    if (latestHandoff) {
      const loaded = await this.handle.publication.get(latestHandoff.handoffId, { validate: false });
      const count = loaded.resources.filter((resource) => resource.kind === 'content').length;
      if (loaded.resources.length && loaded.resources.every((resource) => resource.status === 'remote_verified')) {
        return this.save({ status: 'published', stage: 'complete', total: count, cursor: count,
          completedHandoffId: latestHandoff.handoffId, handoffId: null, bundle: null, message: 'Your existing publication is verified. Check for new content to continue this same website.' });
      }
      const hasSubmissionEvidence = loaded.resources.some(resource => resource.txSignature || resource.receiptId || resource.lastVerification || ['submitted', 'pending_confirmation', 'ambiguous', 'remote_verified'].includes(resource.status));
      if (hasSubmissionEvidence) return this.save({ status: 'attention', stage: 'publish', total: count, cursor: 0, batchItemCount: count, currentPlanId: null, config: null, handoffId: latestHandoff.handoffId, bundle: null, error: null, message: 'Your earlier package has an unverified publication result. Check that package on QDN before preparing or submitting another one.' });
      try {
        const bundle = await this.handle.publication.exportBundle(latestHandoff.handoffId);
        return this.save({ status: 'ready', stage: 'publish', total: count, cursor: 0, batchItemCount: count,
          handoffId: latestHandoff.handoffId, bundle, config: null,
          message: 'Your existing package is ready to continue. If you have already published it, import its confirmation or check publication before sending it again.' });
      } catch (error) {
        return this.save({ status: 'legacy', stage: 'publish', handoffId: latestHandoff.handoffId, bundle: null, total: count, cursor: 0, batchItemCount: count, config: null, message: 'This older publication needs reconciliation. Open Advanced tools → Publishing or Recovery to continue without changing its identities.', error: { code: error.code ?? 'WORKFLOW_LEGACY', message: error.message } });
      }
    }
    const plans = await this.handle.planning.list({ limit: 1 });
    if (plans[0]?.status === 'ready') {
      const { plan } = await this.handle.planning.get(plans[0].planId);
      const keys = plan.entries.filter((entry) => ACTIONABLE.has(entry.status) && entry.qdn).map((entry) => entry.sourceKey);
      if (keys.length) return this.save({ status: 'paused', stage: 'media', currentPlanId: plan.planId,
        batchId: plan.batchId, sourceKeys: keys, total: keys.length, cursor: 0,
        config: normalizeWorkflowOptions({ mode: 'sample', limit: Math.min(keys.length, 100), contentTypes: plan.filters.contentTypes, batchSize: Math.max(keys.length, 1) }),
        message: 'Your existing preparation was found. Continue it using the same project and saved identities.' });
    }
    return this.load();
  }
  async reconcile() {
    let state = await this.load();
    if (this.active) return state;
    const handoffs = (await this.handle.publication.list()).filter(entry => !entry.supersededAt);
    const latest = handoffs[0];
    if (latest && latest.handoffId !== state.completedHandoffId && latest.handoffId !== state.handoffId) {
      const detail = await this.handle.publication.get(latest.handoffId, { validate: false });
      const complete = detail.resources.length && detail.resources.every(resource => resource.status === 'remote_verified');
      // A newly created Guided selection must not be replaced by an old verified package.
      if (!complete || !state.fingerprint) return this.adoptLegacy();
    }
    if (state.handoffId) {
      const detail = await this.handle.publication.get(state.handoffId, { validate: false });
      const hasSubmissionEvidence = detail.resources.some(resource => resource.txSignature || resource.receiptId || resource.lastVerification || ['submitted', 'pending_confirmation', 'ambiguous', 'remote_verified'].includes(resource.status));
      const complete = detail.resources.length && detail.resources.every(resource => resource.status === 'remote_verified');
      if (!complete && hasSubmissionEvidence && state.status !== 'attention') return this.save({ status: 'attention', stage: 'publish', bundle: null, message: 'The earlier package has not been independently verified. Check its existing resources on QDN; do not submit it again.' });
      if (complete) {
        const cursor = Math.min(state.total ?? 0, (state.cursor ?? 0) + (state.batchItemCount ?? 0));
        return this.save({ cursor, completedHandoffId: state.handoffId, handoffId: null, bundle: null, currentPlanId: null,
          status: cursor < state.total ? 'paused' : 'published', stage: cursor < state.total ? 'next' : 'complete',
          message: cursor < state.total ? 'The last package is verified. Continue with the next group.' : 'Your publication is independently verified.' });
      }
    }
    return state;
  }
  async status() {
    if (!this.active && !await readJsonIfExists(this.file)) {
      this.adoptionPromise ??= this.adoptLegacy();
      await this.adoptionPromise;
    }
    let state = await this.reconcile();
    if (!this.active && state.stage === 'publish' && state.handoffId && state.status === 'paused') state = await this.save({ status: 'ready' });
    if (ACTIVE.has(state.status) && !this.active) state = await this.save({ status: state.stage === 'publish' && state.handoffId ? (state.bundle ? 'ready' : 'attention') : 'paused', message: 'Your previous session ended. Continue from the saved checkpoint.' });
    if (state.status === 'ready' && state.bundle && !this.active) {
      const exists = isExportLocation(this.handle.paths, state.bundle.absolutePath) && await stat(state.bundle.absolutePath).then(() => true, () => false);
      if (!exists) state = await this.save({ bundle: await this.handle.publication.exportBundle(state.handoffId) });
    }
    const handoffs = await this.handle.publication.list();
    let deployment = null;
    for (const entry of handoffs) {
      const detail = await this.handle.publication.get(entry.handoffId, { validate: false });
      deployment = detail.resources.find(resource => resource.kind === 'site' && resource.status === 'remote_verified') ?? detail.siteDeployment;
      if (deployment) break;
    }
    return { ...state, deployment: deployment ? { service: deployment.service, name: deployment.name, identifier: deployment.identifier } : null, running: this.active };
  }
  async destination(input) { return reviewDestination(this.handle, input); }
  async approveDestination(token) { return approveDestination(this.handle, token); }
  async discard({ handoffId, notSubmitted } = {}) {
    if (this.active || notSubmitted !== true) throw problem('Confirm that this package has never been submitted in Hub. If unsure, check publication first.');
    const record = this.handle.store.state.publication?.handoffs?.[handoffId];
    if (!record || record.supersededAt || record.status !== 'handoff_ready' || record.resources.some(resource => resource.txSignature || resource.remoteVerifiedAt || resource.lastVerification || !['handoff_ready', undefined].includes(resource.status))) {
      throw problem('This package has publication evidence or is not safely replaceable. Reconcile it before changing its destination.');
    }
    await this.handle.store.transaction(draft => {
      const handoff = draft.publication.handoffs[handoffId];
      handoff.supersededAt = this.handle.clock.nowIso();
      handoff.supersededReason = 'Operator explicitly confirmed that this package was never submitted in Hub.';
    });
    await this.handle.history.record({ type: 'publication_discarded_unsubmitted', handoffId, status: 'superseded', details: { reason: 'Operator confirmed no Hub submission. Original package and history retained.' } });
    return this.reset();
  }
  async reset() {
    if (this.active) throw problem('Pause the current operation before changing its settings.');
    const pending = (await this.handle.publication.list()).filter(entry => !entry.supersededAt && entry.status !== 'remote_verified');
    if (pending.length) throw problem('Finish or reconcile the existing publication package before changing its destination.');
    return this.save({ status: 'draft', stage: 'setup', fingerprint: null, config: null, currentPlanId: null, handoffId: null, completedHandoffId: (await this.handle.publication.list()).find(entry => !entry.supersededAt)?.handoffId ?? null,
      bundle: null, cursor: 0, total: 0, batches: [], sourceKeys: [], error: null, message: 'Settings updated. Choose content to prepare for this destination.' });
  }
  async launch(status, task) {
    if (this.active || this.handle.runs.list().some(run => run.state === 'running')) throw problem('This site already has a running operation. Pause it before starting another task.');
    this.active = true;
    this.pauseRequested = false; this.cancelRequested = false;
    try { await this.save({ status, error: null, message: status === 'scanning' ? 'Reading the selected content…' : 'Preparing your website…' }); }
    catch (error) { this.active = false; throw error; }
    this.promise = (async () => {
      try { await task(); }
      catch (error) { const saved = await this.load(); await this.save({ status: this.cancelRequested ? 'cancelled' : this.pauseRequested ? 'paused' : status === 'verifying' && saved.stage === 'publish' && saved.handoffId ? (saved.bundle ? 'ready' : 'attention') : 'failed', recoveryHandoffId: error.code === 'PUBLICATION_BLOCKED' ? error.details?.handoffId ?? null : null, error: this.pauseRequested ? null : { code: error.code ?? 'WORKFLOW_FAILED', message: error.message }, message: this.cancelRequested ? 'Selection cancelled. Your project, verified files and publication history are kept.' : this.pauseRequested ? 'Paused. Your completed work is saved.' : 'Preparation needs attention.' }); }
      finally { this.active = false; }
    })();
    return this.load();
  }
  boundary() { if (this.pauseRequested) throw problem('Paused.', 'OPERATION_PAUSED'); }
  async cancel() {
    this.cancelRequested = true; this.pauseRequested = true;
    for (const run of this.handle.runs.list()) if (run.state === 'running') await this.handle.runs.cancel(run.id).catch(() => {});
    return this.save({ message: 'Cancelling at a safe boundary. Completed files and existing publications are kept.' });
  }
  async pause() {
    this.pauseRequested = true;
    for (const run of this.handle.runs.list()) {
      if (run.state === 'running' && ['source.discover', 'plan.create', 'media.download', 'publication.verify'].includes(run.kind)) await this.handle.runs.pause(run.id).catch(() => {});
    }
    return this.save({ message: 'Stopping at the next safe boundary…' });
  }
  async preview(options, auth, { resume = false } = {}) {
    const old = await this.status();
    if (['ready', 'attention', 'legacy'].includes(old.status) && old.handoffId) throw problem('Finish or verify the current publication before preparing another selection.');
    const config = normalizeWorkflowOptions(options);
    const fingerprint = createHash('sha256').update(JSON.stringify({ config, source: this.handle.project.source, target: this.handle.project.target, website: this.handle.project.settings?.website })).digest('hex');
    return this.launch('scanning', async () => {
      await this.save({ config, fingerprint, stage: 'scan', ...(resume && old.fingerprint === fingerprint ? {} : { cursor: 0, batches: [], batchId: null, currentPlanId: null, preview: null, handoffId: null, bundle: null, syncScanId: null }) });
      let discovery;
      if (resume && old.fingerprint === fingerprint) {
        const recovery = await this.handle.recovery.status();
        const candidate = recovery.candidates.find((entry) => entry.kind === 'source.discover' && entry.resumable && entry.runId);
        if (candidate) discovery = (await this.handle.recovery.resume(candidate.runId, { auth })).result;
      }
      if (resume && old.fingerprint === fingerprint && old.batchId) {
        const saved = await resolveLatestSourceBatch(this.handle.paths, this.handle.project.source.adapter);
        if (saved.batchId === old.batchId) discovery = { status: 'completed' };
      }
      if (config.mode === 'updates') {
        const result = checked(await this.handle.sync.check({ mode: 'auto', auth, autoApplyWithdrawals: false }));
        if (!result.planningAllowed) throw problem('This check is incomplete. Narrow the selection or resolve the reported issue.');
        const scan = await this.handle.sync.get(result.scanId);
        const entries = [...scan.delta.new, ...scan.delta.modified, ...scan.delta.unpublished.filter(entry => entry.reason === 'LOCAL_NOT_PUBLISHED')].filter(entry => config.contentTypes.includes(entry.contentType) && !excludedKey(config, entry.sourceKey));
        const keys = [...new Set(entries.map(entry => entry.sourceKey))];
        await this.save({ sourceKeys: keys, batchId: scan.batchId, total: keys.length, syncScanId: result.scanId });
        const preview = keys.length ? checked(await this.handle.planning.create({ ...this.planOptions(config, keys.slice(0, config.batchSize)), persist: false })) : null;
        this.boundary();
        await this.save({ status: 'review', stage: 'review', preview: preview?.plan ?? null, counts: scan.counts,
          items: entries.slice(0, 100).map(entry => ({ sourceKey: entry.sourceKey, title: entry.title, contentType: entry.contentType })),
          message: keys.length ? 'Review new, changed and unfinished public content. Previous verified content stays in your catalog.' : 'No new or modified content was found. Your earlier publication stays available.' });
        return;
      }
      if (!discovery) discovery = await this.handle.source.discover({ auth, mode: config.mode === 'sample' ? 'quick' : 'content',
        contentTypes: config.contentTypes, perPage: 100,
        selection: { maxItems: config.limit, maxPages: 1, perPage: 100 },
        query: { ...(config.after ? { after: config.after } : {}), ...(config.before ? { before: config.before } : {}),
          ...(config.excludeSourceIds?.length ? { exclude: config.excludeSourceIds.join(',') } : {}) },
        maxItems: config.mode === 'sample' ? config.limit : 50000 });
      checked(discovery); this.boundary();
      const latest = await resolveLatestSourceBatch(this.handle.paths, this.handle.project.source.adapter);
      const index = await readIndexEntries(latest.indexJsonl, { maxEntries: 50001 });
      if (latest.truncated || index.truncated) throw problem('The selection reached the safety limit. Choose a narrower date range; this is not a complete archive.');
      const entries = index.entries.filter((item) => config.contentTypes.includes(item.contentType) && !excludedKey(config, item.sourceKey));
      const keys = entries.map((item) => item.sourceKey);
      await this.save({ sourceKeys: keys, batchId: latest.batchId, total: keys.length, stage: 'scan' });
      const preview = keys.length ? await this.handle.planning.create({ ...this.planOptions(config, keys.slice(0, config.batchSize)), persist: false }) : null;
      if (preview?.status === 'failed') checked(preview);
      this.boundary();
      await this.save({ status: 'review', stage: 'review', preview: preview?.plan ?? null, items: entries.slice(0, 100).map((entry) => ({ sourceKey: entry.sourceKey, title: entry.title, contentType: entry.contentType })),
        message: keys.length ? 'Review your selection, then prepare it for Qortal.' : 'No content matches this selection.' });
    });
  }
  planOptions(config, keys) {
    return { batchSize: config.batchSize, filters: { sourceKeys: keys, contentTypes: config.contentTypes,
      ...(config.excludeSourceIds?.length ? { excludeSourceIds: config.excludeSourceIds } : {}) },
      planning: { includeReserved: true, includePages: config.contentTypes.includes('page') }, estimateMedia: true };
  }
  async prepare(auth) {
    const state = await this.status();
    if (!state.batchId || !state.config) throw problem('Check your content selection first.');
    if (['ready', 'attention', 'legacy'].includes(state.status) || (state.stage === 'publish' && state.handoffId)) return this.save({ status: 'ready', message: 'Check the existing publication before preparing anything else.' });
    return this.launch('preparing', () => this.prepareNext(state));
  }
  async prepareNext(state) {
      const latest = await resolveLatestSourceBatch(this.handle.paths, this.handle.project.source.adapter);
      if (latest.batchId !== state.batchId) throw problem('The source inventory changed. Review a fresh selection first.');
      let current = await this.load();
      while (current.cursor < current.sourceKeys.length) {
        this.boundary();
        const keys = current.sourceKeys.slice(current.cursor, current.cursor + current.config.batchSize);
        if (!current.currentPlanId) {
          await this.save({ stage: 'plan', message: 'Checking the next content group…' });
          const planned = checked(current.syncScanId
            ? await this.handle.sync.preparePlan({ scanId: current.syncScanId, selection: keys, batchSize: current.config.batchSize, planning: { includeReserved: true }, estimateMedia: true })
            : await this.handle.planning.create({ ...this.planOptions(current.config, keys), persist: true }));
          if (!planned.plan?.stats.selected) {
            current = await this.save({ cursor: current.cursor + keys.length, currentPlanId: null });
            continue;
          }
          current = await this.save({ currentPlanId: planned.planId });
        }
        this.boundary();
        await this.save({ stage: 'media', message: 'Downloading and checking required pictures and files…' });
        const media = checked(await this.handle.media.download({ planId: current.currentPlanId,
          onRateLimit: ({ waiting, host, waitMs }) => {
            if (this.pauseRequested) return;
            void this.save({ message: waiting
              ? host + ' is limiting downloads. Waiting ' + (waitMs < 60_000 ? Math.ceil(waitMs / 1000) + ' seconds' : Math.ceil(waitMs / 60_000) + ' minute(s)') + ', then continuing automatically…'
              : 'Downloading and checking required pictures and files…' }).catch(() => {});
          } }));
        // Files the source would not serve stay links to the original website.
        const unavailableMedia = media.unavailable ?? [];
        this.boundary();
        await this.save({ stage: 'package', message: 'Creating your Qortal publication package…' });
        const loaded = await this.handle.planning.get(current.currentPlanId);
        const actionable = loaded.plan.entries.filter((entry) => ACTIONABLE.has(entry.status) && entry.qdn).map((entry) => entry.sourceKey);
        // Migration Publisher opens packages up to 512 MB: take as many leading
        // items as fit; the rest follow in the next package.
        const fit = fitPackage(keys, await this.handle.publication.packageMedia({ planId: current.currentPlanId, sourceKeys: actionable }), this.packageLimits);
        if (fit.tooLarge) {
          throw problem('"' + (fit.tooLarge.title ?? fit.tooLarge.sourceKey) + '" needs about ' + megabytes(fit.tooLarge.bytes)
            + ' of pictures and files, more than Migration Publisher can open in one package (' + megabytes(this.packageLimits.limit)
            + '). Lower "Maximum file size" in Content options (larger files stay links to the original website), or exclude this item.', 'PACKAGE_TOO_LARGE');
        }
        const packageKeys = new Set(keys.slice(0, fit.count));
        const selection = actionable.filter((key) => packageKeys.has(key));
        const handoff = await this.handle.publication.prepare({ planId: current.currentPlanId, selection });
        this.boundary();
        const bundle = await this.handle.publication.exportBundle(handoff.handoffId);
        if (bundle.bytes > this.packageLimits.limit) {
          throw problem('The publication package is ' + megabytes(bundle.bytes) + ', more than Migration Publisher can open ('
            + megabytes(this.packageLimits.limit) + '). Lower "Items per publication package" or "Maximum file size" in Content options.', 'PACKAGE_TOO_LARGE');
        }
        const split = fit.count < keys.length;
        const notes = [
          ...(split ? [fit.count + ' of the ' + keys.length + ' items in this group fit in one package (Migration Publisher opens up to ' + megabytes(this.packageLimits.limit) + '); the rest follow in the next package.'] : []),
          ...(unavailableMedia.length ? [unavailableMedia.length + ' picture(s) or file(s) could not be downloaded from the website and stay links to the original.'] : [])
        ];
        await this.save({ status: 'ready', stage: 'publish', handoffId: handoff.handoffId, bundle, batchItemCount: fit.count,
          unavailableMedia: unavailableMedia.slice(0, 200),
          batches: [...current.batches.filter((batch) => batch.handoffId !== handoff.handoffId), { handoffId: handoff.handoffId, bundle, count: fit.count }],
          message: ['Your package is ready. Publish it with Migration Publisher in Qortal Hub, then choose its confirmation file here.', ...notes].join(' ') });
        return;
      }
      await this.save({ status: 'published', stage: 'complete', currentPlanId: null, message: 'All selected content is verified on Qortal. There is nothing left to prepare.' });
  }
  async verify(nodeUrl, auth, receipt = null) {
    const state = await this.load();
    if (!state.handoffId || state.stage !== 'publish' || !['ready', 'attention', 'legacy'].includes(state.status)) throw problem('No publication package is ready for verification.');
    return this.launch('verifying', async () => {
      if (receipt) await this.handle.publication.importReceipt({ handoffId: state.handoffId, receipt });
      const result = await this.handle.publication.verify({ handoffId: state.handoffId, nodeUrl, attempts: 6, intervalMs: 3000 });
      this.boundary();
      if (!result.resources?.length || result.resources.some((resource) => resource.status !== 'remote_verified')) {
        await this.save({ status: state.bundle ? 'ready' : 'attention', verification: result, message: 'Some resources are still spreading through Qortal or need attention. Check again later; do not republish the package.' });
        return;
      }
      const cursor = Math.min(state.total, state.cursor + state.batchItemCount);
      await this.save({ cursor, status: cursor >= state.total ? 'published' : 'paused', stage: cursor >= state.total ? 'complete' : 'next', currentPlanId: null,
        completedHandoffId: state.handoffId, handoffId: null, bundle: null, batchItemCount: 0, verification: result, message: cursor >= state.total ? 'Your website is published and independently verified.' : 'This publication is verified. Continue when you are ready to prepare the next group.' });

    });
  }
  async item(sourceKey, withImages = false) {
    const state = await this.load();
    if (!state.sourceKeys?.includes(sourceKey)) throw problem('This item is outside the current selection.');
    const latest = await resolveLatestSourceBatch(this.handle.paths, this.handle.project.source.adapter);
    if (latest.batchId !== state.batchId) throw problem('Review a fresh selection first.');
    const { entries } = await readIndexEntries(latest.indexJsonl);
    const entry = entries.find((item) => item.sourceKey === sourceKey);
    if (!entry) throw problem('Content not found.');
    const document = await readIndexedItem(latest.batchDir, entry, { baseUrl: this.handle.project.source.baseUrl });
    const images = [];
    const imageNotices = [];
    if (withImages) {
      const config = resolveProjectConfig(this.handle.project);
      const previewRoot = path.join(this.handle.paths.root, 'preview');
      const downloader = new MediaDownloader({ fetchImpl: this.handle.fetchImpl ?? globalThis.fetch,
        clock: this.handle.clock, diskProbe: this.handle.diskProbe,
        diskLimits: { ...config.disk, maxFileBytes: 2 * 1024 ** 2, maxBytesPerRun: 6 * 1024 ** 2 },
        mediaSettings: { ...config.media, maxRetries: 0, timeoutMs: 10000 }, baseUrl: this.handle.project.source.baseUrl,
        assetsDir: path.join(previewRoot, 'assets'), tmpDir: path.join(previewRoot, 'tmp'),
        // A preview must not wait for a website that limits downloads.
        rateLimit: { maxWaits: 0 } });
      const urls = [...new Set([document.media?.featured, ...(document.media?.images ?? [])]
        .filter(Boolean).map((image) => image.resolved_url ?? image.url).filter(Boolean))].slice(0, 3);
      for (const url of urls) {
        const result = await downloader.download(url, { maxFileBytes: 2 * 1024 ** 2, maxTotalBytes: 2 * 1024 ** 2 });
        if (result.status === 'verified' && /^image\/(png|jpeg|webp|gif|avif)(?:;|$)/i.test(result.mimeType ?? '')) {
          const data = await readFile(result.filePath);
          images.push('data:' + result.mimeType.split(';')[0] + ';base64,' + data.toString('base64'));
        } else imageNotices.push(result.message ?? 'A picture could not be previewed within the 2 MB limit.');
      }
    }
    // Parse in the engine, not in a browser DOM: even inert HTML parsers can
    // initiate image fetches. Only text and explicitly requested raster data
    // cross the preload boundary.
    const html = loadHtml(document.body?.html ?? '');
    html('script,style,iframe,object,embed,form').remove();
    html('p,div,li,br,h1,h2,h3,h4,blockquote').append('\n');
    const text = html('body').text().replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { title: document.title?.text ?? document.title ?? entry.title, text, media: document.media, images, imageNotices };
  }
}
