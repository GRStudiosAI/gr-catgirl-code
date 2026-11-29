'use strict';

const $ = id => document.getElementById(id);
const titles = {
  plan: 'Implementation Plan',
  changes: 'Source Changes',
  terminal: 'Terminal Output',
  build: 'Build Results',
  progress: 'Task Progress',
  history: 'Session History',
};
const engine = new EngineApi();
const data = {};
const maxAttachmentBytes = 48 * 1024;
const attachments = [];
let online = false;
let taskId = null;
let taskState = null;
let connectionError = '';
let streamController = null;
let busy = false;
let view = 'plan';
let lastEventId = 0;

function show() {
  $('viewTitle').textContent = titles[view] || titles.plan;
  $('outputPanel').hidden = view !== 'history' && !data[view];
  $('output').hidden = view === 'history';
  $('historyList').hidden = view !== 'history';
  $('output').textContent = data[view] || '';
  document.querySelectorAll('[data-tab]').forEach(button => {
    button.classList.toggle('active', button.dataset.tab === view);
  });
}

function put(key, value) {
  data[key] = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (view === key) {
    $('outputPanel').hidden = false;
    $('output').textContent = data[key];
  }
}

function append(key, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  data[key] = [data[key], text].filter(Boolean).join('\n\n');
  if (view === key) {
    $('outputPanel').hidden = false;
    $('output').textContent = data[key];
  }
}

function isActive() {
  return ['queued', 'running', 'awaiting_approval', 'cancelling'].includes(taskState?.status);
}

function controls() {
  const active = isActive() || !!streamController;
  $('commence').disabled = busy || active;
}

function setConnection(connected) {
  online = connected;
  if (connected) connectionError = '';
  controls();
}

function setTaskState(value) {
  taskState = value;
  controls();
}

function populateSelect(element, items, placeholder, getValue, getLabel) {
  const previous = element.value;
  element.replaceChildren(new Option(placeholder, ''));
  for (const item of items) {
    const value = getValue(item);
    if (value) element.add(new Option(getLabel(item), value));
  }
  if ([...element.options].some(option => option.value === previous)) {
    element.value = previous;
  } else if (items.length) {
    element.selectedIndex = 1;
  }
  element.disabled = items.length === 0;
}

async function connect() {
  try {
    const result = await engine.connect();
    populateSelect(
      $('model'),
      result.models,
      'Engine default',
      model => model.id,
      model => `${model.id}${model.architecture ? ` (${model.architecture})` : ''}`,
    );
    setConnection(true);
    await loadHistory();
    return true;
  } catch (error) {
    connectionError = error.message;
    setConnection(false);
    return false;
  }
}

function showAttachmentMessage(message) {
  const element = $('attachmentMessage');
  element.textContent = message;
  element.hidden = !message;
}

function renderAttachments() {
  const list = $('attachmentList');
  list.replaceChildren();
  for (const [index, attachment] of attachments.entries()) {
    const item = document.createElement('span');
    item.className = 'attachment-item';
    const name = document.createElement('span');
    name.textContent = attachment.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove ${attachment.name}`);
    remove.addEventListener('click', () => {
      attachments.splice(index, 1);
      renderAttachments();
    });
    item.append(name, remove);
    list.append(item);
  }
}

async function addAttachments(files) {
  const encoder = new TextEncoder();
  let totalBytes = attachments.reduce(
    (total, attachment) => total + encoder.encode(attachment.content).byteLength,
    0,
  );
  const rejected = [];

  for (const file of files) {
    if (
      file.type.startsWith('image/') ||
      /\.(avif|bmp|gif|jpe?g|png|svg|tiff?|webp)$/i.test(file.name)
    ) {
      rejected.push(`${file.name}: image understanding is not supported by the current text-only engine`);
      continue;
    }
    if (file.size > maxAttachmentBytes || totalBytes + file.size > maxAttachmentBytes) {
      rejected.push(`${file.name}: text attachments are limited to 48 KiB total`);
      continue;
    }

    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (content.includes('\0')) {
        rejected.push(`${file.name}: binary files cannot be attached`);
        continue;
      }
      const byteLength = encoder.encode(content).byteLength;
      if (totalBytes + byteLength > maxAttachmentBytes) {
        rejected.push(`${file.name}: text attachments are limited to 48 KiB total`);
        continue;
      }
      attachments.push({ name: file.name, content });
      totalBytes += byteLength;
    } catch {
      rejected.push(`${file.name}: could not read as UTF-8 text`);
    }
  }

  renderAttachments();
  showAttachmentMessage(rejected.join('. '));
}

function renderHistory(tasks) {
  const list = $('historyList');
  list.replaceChildren();
  if (!tasks.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No saved tasks are available.';
    list.append(empty);
    return;
  }
  for (const record of tasks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'history-item';
    button.textContent = `${record.status} · ${record.instruction || record.id}`;
    button.addEventListener('click', () => openTask(record.id));
    list.append(button);
  }
}

async function loadHistory() {
  const tasks = await engine.request('/api/tasks');
  renderHistory(Array.isArray(tasks) ? tasks : []);
}

function appendEventToViews(type, raw, id) {
  if (id && /^\d+$/.test(id)) lastEventId = Math.max(lastEventId, Number(id));
  if (type === 'stream_error') throw new Error(raw || 'The engine event stream failed.');
  let detail = raw;
  try {
    detail = JSON.parse(raw);
  } catch {
    // Non-JSON event content is displayed as plain text.
  }

  append('progress', { event: type, data: detail });
  if (type === 'plan') {
    try {
      put('plan', JSON.parse(raw));
    } catch {
      put('plan', raw);
    }
  } else if (type === 'approval_required') {
    if (['CREATE', 'APPLY'].includes(detail?.action)) {
      append('changes', `${detail.action} ${detail.target}\n\n${detail.details || ''}`);
    }
    setTaskState({ ...taskState, status: 'awaiting_approval' });
  } else if (type === 'approval_resolved') {
    setTaskState({ ...taskState, status: 'running' });
  } else if (type === 'step') {
    const serialized = typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2);
    if (detail && typeof detail === 'object' && ('stdout' in detail || 'stderr' in detail || 'command' in detail)) {
      append('terminal', detail);
      append('build', {
        command: detail.command,
        exit_code: detail.exit_code,
        timed_out: detail.timed_out,
        duration_ms: detail.duration_ms,
      });
    } else if (detail && typeof detail === 'object' && detail.path) {
      append('changes', detail);
    } else {
      append('changes', serialized);
    }
  } else if (type === 'started') {
    setTaskState({ ...taskState, status: 'running' });
  } else if (type === 'queued') {
    setTaskState({ ...taskState, status: 'queued' });
  } else if (type === 'resumed') {
    setTaskState({ ...taskState, status: 'running' });
  } else if (type === 'cancelling') {
    setTaskState({ ...taskState, status: 'cancelling' });
  } else if (['finished', 'unverified', 'incomplete', 'failed', 'cancelled'].includes(type)) {
    const status = type === 'finished' ? 'complete' : type === 'unverified' ? 'incomplete' : type;
    setTaskState({ ...taskState, status });
    if (type === 'finished' || type === 'unverified') append('build', raw);
  }
  if (view === 'progress') $('output').textContent = data.progress || '';
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timeout);
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });
}

function stopStream() {
  streamController?.abort();
  streamController = null;
  controls();
}

async function startStream(id, after = 0) {
  stopStream();
  const controller = new AbortController();
  streamController = controller;
  let cursor = after;
  let retryDelay = 1000;
  controls();
  try {
    while (taskId === id && !controller.signal.aborted) {
      try {
        await engine.streamTaskEvents(id, {
          after: cursor,
          signal: controller.signal,
          onEvent(event) {
            if (event.id && /^\d+$/.test(event.id)) cursor = Number(event.id);
            appendEventToViews(event.type, event.data, event.id);
          },
        });
        if (taskId !== id || controller.signal.aborted) break;
        const latest = await engine.request(`/api/tasks/${encodeURIComponent(id)}`);
        setTaskState(latest);
        if (!isActive()) break;
        retryDelay = 1000;
      } catch (error) {
        if (controller.signal.aborted || error.name === 'AbortError') break;
        connectionError = error.message;
        setConnection(false);
        append('progress', error.message);
        await wait(retryDelay, controller.signal);
        retryDelay = Math.min(retryDelay * 2, 8000);
        if (taskId !== id || controller.signal.aborted) break;
        try {
          await engine.request('/api/status');
          setConnection(true);
        } catch {
          continue;
        }
      }
    }
  } catch (error) {
    if (error.name !== 'AbortError') append('progress', error.message);
  } finally {
    if (streamController === controller) streamController = null;
    controls();
  }
}

async function openTask(id) {
  if (busy) return;
  busy = true;
  controls();
  try {
    stopStream();
    taskId = id;
    lastEventId = 0;
    Object.keys(data).forEach(key => delete data[key]);
    const record = await engine.request(`/api/tasks/${encodeURIComponent(id)}`);
    setTaskState(record);
    const events = await engine.request(`/api/tasks/${encodeURIComponent(id)}/events/history`);
    for (const event of events) appendEventToViews(event.kind, event.content, String(event.id));
    view = 'progress';
    show();
    if (isActive()) startStream(id, lastEventId);
  } catch (error) {
    append('progress', error.message);
    view = 'progress';
    show();
  } finally {
    busy = false;
    controls();
  }
}

$('command').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || isActive() || streamController) return;
  if (!online) {
    put(
      'progress',
      `The coding engine is unavailable. The task was not submitted.${connectionError ? ` ${connectionError}` : ''}`,
    );
    view = 'progress';
    show();
    return;
  }
  const instruction = $('prompt').value.trim();
  if (!instruction) {
    $('prompt').focus();
    return;
  }
  busy = true;
  controls();
  try {
    const created = await engine.request('/api/tasks', {
      instruction,
      model: $('model').value || null,
      attachments: attachments.slice(),
    });
    if (!created?.id) throw new Error('The engine did not return a task ID.');
    taskId = created.id;
    lastEventId = 0;
    Object.keys(data).forEach(key => delete data[key]);
    setTaskState(created);
    attachments.splice(0, attachments.length);
    renderAttachments();
    showAttachmentMessage('');
    view = 'progress';
    show();
    append('progress', `Created task ${taskId}.`);
    startStream(taskId);
    loadHistory().catch(error => append('progress', `Could not refresh task history: ${error.message}`));
  } catch (error) {
    append('progress', error.message);
    view = 'progress';
    show();
  } finally {
    busy = false;
    controls();
  }
});

document.querySelectorAll('[data-tab]').forEach(button => {
  button.addEventListener('click', () => {
    view = button.dataset.tab;
    show();
    if (view === 'history' && online) loadHistory().catch(error => {
      $('historyList').textContent = error.message;
    });
  });
});

$('attach').addEventListener('click', () => $('attachmentInput').click());
$('attachmentInput').addEventListener('change', async event => {
  await addAttachments(event.target.files);
  event.target.value = '';
});

try {
  const endpoint = EngineApi.validateEndpoint(engine.endpoint);
  engine.configure(endpoint, window.GR_ENGINE_TOKEN || '');
  connect();
} catch (error) {
  connectionError = error.message;
  setConnection(false);
}
show();
controls();
