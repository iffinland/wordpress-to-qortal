/**
 * Shared renderer driver for the packaged acceptance suites.
 *
 * Since Desktop 0.8.0-beta.5 the packaged app renders only the guided studio:
 * a project list ("Your projects"), a four-step project flow (Website, Content,
 * Qortal destination, Review & prepare) and Project tools for the detailed
 * views (Publication details, Recovery & storage, History, ...). These helpers
 * drive exactly what a user clicks; they never call the preload API directly.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function clickButtonExpr(label) {
  return '(() => { const button = [...document.querySelectorAll("button")].find((entry) => entry.textContent.trim() === ' + JSON.stringify(label) + '); if (!button || button.disabled) return false; button.click(); return true; })()';
}

export async function waitFor(cdp, expression, label, timeoutMs = 90000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await cdp.evaluate(expression).catch(() => false);
    if (value) return value;
    await sleep(200);
  }
  throw new Error('timed out waiting for ' + label);
}

export async function click(cdp, label, timeoutMs = 90000) {
  await waitFor(cdp, clickButtonExpr(label), 'click ' + label, timeoutMs);
  await sleep(250);
}

const HOME_VISIBLE = '[...document.querySelectorAll("h1")].some((node) => node.textContent.trim() === "Your projects")';
const PROJECT_VIEW = '!!document.querySelector(".guided-stepper")';
const STALE_PROMPT = '!![...document.querySelectorAll("button")].find((entry) => entry.textContent.trim() === "Recover and continue")';

export async function goHome(cdp, timeoutMs = 60000) {
  if (!(await cdp.evaluate(HOME_VISIBLE).catch(() => false))) {
    await click(cdp, 'Projects / Home', timeoutMs);
  }
  await waitFor(cdp, HOME_VISIBLE, 'Your projects', timeoutMs);
}

function cardButtonExpr(name, label) {
  return '(() => { const card = [...document.querySelectorAll("article.project-card")].find((node) => node.querySelector("h2")?.textContent.trim() === ' + JSON.stringify(name) + '); if (!card) return false; const button = [...card.querySelectorAll("button")].find((entry) => entry.textContent.trim() === ' + JSON.stringify(label) + '); if (!button || button.disabled) return false; button.click(); return true; })()';
}

/**
 * Open a project from the project list. A project whose previous session did
 * not close cleanly shows "Your previous session did not close cleanly"; the
 * harness recovers it the same way a user does. Returns whether recovery ran.
 */
export async function openProject(cdp, name, timeoutMs = 120000) {
  await goHome(cdp, timeoutMs);
  await waitFor(cdp, cardButtonExpr(name, 'Continue this website'), 'project card ' + name, timeoutMs);
  const outcome = await waitFor(cdp, '(' + PROJECT_VIEW + ') ? "open" : (' + STALE_PROMPT + ') ? "stale" : false', 'project view or recovery prompt for ' + name, timeoutMs);
  let recovered = false;
  if (outcome === 'stale') {
    await click(cdp, 'Recover and continue', timeoutMs);
    recovered = true;
  }
  await waitFor(cdp, PROJECT_VIEW, 'project view for ' + name, timeoutMs);
  // The project's workflow status loads with the project; give React one tick
  // to render the step the saved state selects.
  await sleep(500);
  return { recovered };
}

export async function visibleText(cdp) {
  return (await cdp.evaluate('document.body ? document.body.innerText : ""').catch(() => '')) ?? '';
}

export async function cardTitled(cdp, title) {
  return cdp.evaluate('(() => { const card = [...document.querySelectorAll(".card")].find((node) => [...node.querySelectorAll("h2, h3, strong")].some((h) => h.textContent.trim() === ' + JSON.stringify(title) + ')); return card ? card.innerText : null; })()');
}

async function setNative(cdp, selectorExpr, value, kind) {
  return cdp.evaluate('(() => { const input = ' + selectorExpr + '; if (!input) return false; const setter = Object.getOwnPropertyDescriptor(window.' + kind + '.prototype, "value").set; setter.call(input, ' + JSON.stringify(value) + '); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); return true; })()');
}

function fieldControl(label, tag = 'input') {
  return '(() => { const field = [...document.querySelectorAll("label")].find((node) => (node.innerText || "").trim().startsWith(' + JSON.stringify(label) + ')); return field ? field.querySelector(' + JSON.stringify(tag) + ') : null; })()';
}

export async function setField(cdp, label, value, tag = 'input') {
  const kind = tag === 'select' ? 'HTMLSelectElement' : tag === 'textarea' ? 'HTMLTextAreaElement' : 'HTMLInputElement';
  const ok = await setNative(cdp, fieldControl(label, tag), String(value), kind);
  if (!ok) throw new Error('field not found: ' + label);
  await sleep(150);
}

async function setChoice(cdp, text, checked) {
  const ok = await cdp.evaluate('(() => { const labels = [...document.querySelectorAll("label")]; const label = labels.find((node) => (node.innerText || "").trim() === ' + JSON.stringify(text) + ') ?? labels.find((node) => (node.innerText || "").includes(' + JSON.stringify(text) + ')); const input = label && label.querySelector("input"); if (!input) return false; if (input.checked !== ' + JSON.stringify(checked) + ') input.click(); return input.checked === ' + JSON.stringify(checked) + '; })()');
  if (!ok) throw new Error('choice not found or not settable: ' + text);
  await sleep(150);
}

const MODE_LABELS = {
  updates: 'Check for new, changed and unfinished public content',
  sample: 'Try a few recent items',
  range: 'Choose a date range',
  archive: 'Bring over the whole archive'
};

/**
 * Step "Content": choose what to bring over, exactly as a user does, then
 * Continue to the destination step.
 */
export async function chooseContent(cdp, { mode = 'sample', limit = 5, posts = true, pages = false } = {}) {
  await waitFor(cdp, '!!document.querySelector("input[name=content-mode]")', 'Choose what to bring over', 60000);
  await setChoice(cdp, MODE_LABELS[mode], true);
  if (mode === 'sample') await setField(cdp, 'Number of recent items', limit, 'select');
  if (mode === 'archive') await setChoice(cdp, 'I understand this reads the selected archive', true);
  await setChoice(cdp, 'Posts', posts);
  await setChoice(cdp, 'Pages', pages);
  await click(cdp, 'Continue');
  await waitFor(cdp, '!![...document.querySelectorAll("button")].find((entry) => entry.textContent.trim() === "Check selected content")', 'Qortal destination step', 60000);
}

/** Step "Qortal destination": the seeded project already carries its name and title. */
export async function checkSelectedContent(cdp) {
  await click(cdp, 'Check selected content');
}

export async function workflowState(dataRoot, projectId) {
  try {
    return JSON.parse(await readFile(path.join(dataRoot, 'projects', projectId, 'workflow.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Wait until the workflow leaves its running state. Returns the settled
 * workflow record and the visible step text.
 */
export async function waitWorkflowSettled(cdp, dataRoot, projectId, { timeoutMs = 300000, accept = ['review', 'paused', 'failed', 'cancelled', 'ready', 'published'] } = {}) {
  const started = Date.now();
  let state = null;
  while (Date.now() - started < timeoutMs) {
    state = await workflowState(dataRoot, projectId);
    if (state && accept.includes(state.status)) {
      // The renderer polls status every 1.5 s; wait until it shows the same
      // settled state so the visible assertions see what the user sees.
      const shown = await cdp.evaluate('!document.querySelector(".guided-main .spinner")').catch(() => false);
      if (shown) return { state, text: await visibleText(cdp) };
    }
    await sleep(300);
  }
  throw new Error('workflow did not settle: ' + JSON.stringify(state ? { status: state.status, stage: state.stage, message: state.message } : null));
}

export async function waitRunning(cdp, timeoutMs = 90000) {
  return waitFor(cdp, '!![...document.querySelectorAll("button")].find((entry) => entry.textContent.trim() === "Pause safely" && !entry.disabled)', 'Pause safely enabled', timeoutMs);
}

/** Open a Project tools view such as "Publication details". */
export async function openProjectTool(cdp, label) {
  await click(cdp, 'Project tools');
  await waitFor(cdp, 'document.body.innerText.includes("Use Project settings to rename")', 'Project tools', 60000);
  await click(cdp, label);
}
