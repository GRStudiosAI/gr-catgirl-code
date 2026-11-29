'use strict';

(() => {
  class EngineApi {
    constructor(endpoint = window.GR_ENGINE_ENDPOINT || '', token = '') {
      this.endpoint = endpoint.replace(/\/+$/, '');
      this.token = token;
    }

    configure(endpoint, token) {
      this.endpoint = endpoint.replace(/\/+$/, '');
      this.token = token;
    }

    static validateEndpoint(value) {
      const url = new URL(value);
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/' ||
        !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))
      ) {
        throw new Error('Use an HTTPS engine URL, or HTTP on loopback only.');
      }
      return url.origin;
    }

    async request(path, { method, body, signal, authenticated = true } = {}) {
      if (!this.endpoint) throw new Error('Configure an engine endpoint first.');
      const headers = new Headers();
      if (authenticated && this.token) {
        headers.set('Authorization', `Bearer ${this.token}`);
      }
      if (body !== undefined) headers.set('Content-Type', 'application/json');

      const response = await fetch(`${this.endpoint}${path}`, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'include',
        redirect: 'error',
        signal: signal || AbortSignal.timeout(20000),
      });
      const text = await response.text();
      let result = null;
      if (text) {
        try {
          result = JSON.parse(text);
        } catch {
          result = text;
        }
      }
      if (!response.ok) {
        const detail = typeof result === 'string' ? result : result?.error;
        throw new Error(detail || `Engine request failed (HTTP ${response.status}).`);
      }
      return result;
    }

    async connect() {
      const health = await this.request('/api/health', { authenticated: false });
      const [status, modelResponse] = await Promise.all([
        this.request('/api/status'),
        this.request('/api/models'),
      ]);
      return {
        health,
        status,
        models: modelResponse?.models || [],
      };
    }

    async streamTaskEvents(id, { after = 0, onEvent, signal } = {}) {
      const url = new URL(
        `${this.endpoint}/api/tasks/${encodeURIComponent(id)}/events`,
      );
      url.searchParams.set('after', String(after));
      const headers = new Headers({ Accept: 'text/event-stream' });
      if (this.token) headers.set('Authorization', `Bearer ${this.token}`);
      const response = await fetch(url, {
        headers,
        credentials: 'include',
        redirect: 'error',
        signal,
      });
      if (!response.ok) {
        throw new Error(`Task event stream failed (HTTP ${response.status}).`);
      }
      if (!response.body) throw new Error('The engine does not support streamed events.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let event = { type: 'message', data: [], id: null };
      const dispatch = () => {
        if (event.data.length) {
          onEvent({ type: event.type, data: event.data.join('\n'), id: event.id });
        }
        event = { type: 'message', data: [], id: null };
      };
      const line = value => {
        if (value === '') {
          dispatch();
          return;
        }
        if (value.startsWith(':')) return;
        const separator = value.indexOf(':');
        const field = separator < 0 ? value : value.slice(0, separator);
        const content = separator < 0 ? '' : value.slice(separator + 1).replace(/^ /, '');
        if (field === 'event') event.type = content;
        if (field === 'data') event.data.push(content);
        if (field === 'id') event.id = content;
      };

      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        lines.forEach(line);
        if (done) {
          if (buffer) line(buffer);
          dispatch();
          return;
        }
      }
    }
  }

  window.EngineApi = EngineApi;
})();
