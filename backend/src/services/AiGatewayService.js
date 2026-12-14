function extractJsonCandidate(text) {
  if (!text) return null;
  const trimmed = text.trim();

  // 1. Explicit <garden_plan>{...}</garden_plan> tag
  const tagMatch = trimmed.match(/<garden_plan>\s*([\s\S]*?)\s*<\/garden_plan>/i);
  if (tagMatch) {
    try {
      return JSON.parse(tagMatch[1]);
    } catch {
      // Fall through to other extractors
    }
  }

  // 2. Markdown ```json ... ``` fenced block
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1]);
    } catch {
      // Fall through
    }
  }

  // 3. Raw JSON object directly or embedded outermost braces
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // Fall through
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const candidate = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      if (candidate && (typeof candidate.reply === 'string' || Array.isArray(candidate.actions))) {
        return candidate;
      }
    } catch {
      // Not valid JSON
    }
  }

  return null;
}

function normalizeActionItem(item) {
  if (!item || typeof item !== 'object') return null;
  const tool = String(item.tool || item.name || '').trim();
  if (!tool) return null;
  const args =
    item.args && typeof item.args === 'object'
      ? item.args
      : item.arguments && typeof item.arguments === 'object'
      ? item.arguments
      : {};
  return { tool, args };
}

/**
 * Dual-mode parser supporting BOTH:
 *   1. Standard OpenAI native `tool_calls`
 *   2. Structured JSON envelope (`{"reply": "...", "actions": [...]}`) inside `content`
 *      for browser/CDP reverse-proxy gateways like `lichao199208/muse2api`.
 */
export function parseAgentResponse(rawMessage = {}) {
  const actions = [];

  if (Array.isArray(rawMessage.tool_calls)) {
    for (const tc of rawMessage.tool_calls) {
      const fnName = tc?.function?.name;
      if (!fnName) continue;
      let parsedArgs = {};
      if (typeof tc.function.arguments === 'string') {
        try {
          parsedArgs = JSON.parse(tc.function.arguments);
        } catch {
          parsedArgs = {};
        }
      } else if (tc.function.arguments && typeof tc.function.arguments === 'object') {
        parsedArgs = tc.function.arguments;
      }
      actions.push({ tool: String(fnName).trim(), args: parsedArgs });
    }
  }

  const contentText =
    typeof rawMessage.content === 'string' ? rawMessage.content.trim() : '';

  const parsedJson = extractJsonCandidate(contentText);
  if (parsedJson && typeof parsedJson === 'object') {
    if (Array.isArray(parsedJson.actions)) {
      for (const a of parsedJson.actions) {
        const norm = normalizeActionItem(a);
        if (norm) actions.push(norm);
      }
    }
    const reply =
      typeof parsedJson.reply === 'string' && parsedJson.reply.trim()
        ? parsedJson.reply.trim()
        : contentText;
    return { reply, actions };
  }

  return {
    reply: contentText || 'Đã xử lý yêu cầu của bạn.',
    actions,
  };
}

export class AiGatewayService {
  constructor({ config, fetchImpl = globalThis.fetch }) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  _buildHeaders(apiKey) {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    return headers;
  }

  async checkStatus() {
    const baseUrl = this.config.aiBaseUrl || 'http://127.0.0.1:18610/v1';
    const model = this.config.aiModel || 'muse-spark';
    const fallbackConfigured = Boolean(
      this.config.aiFallbackBaseUrl && this.config.aiFallbackModel
    );

    if (this.config.aiEnabled === false) {
      return {
        ok: false,
        enabled: false,
        baseUrl,
        model,
        availableModels: [],
        fallbackConfigured,
        mode: 'disabled',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    timer.unref?.();

    try {
      const res = await this.fetchImpl(`${baseUrl}/models`, {
        method: 'GET',
        headers: this._buildHeaders(this.config.aiApiKey),
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          ok: false,
          enabled: true,
          baseUrl,
          model,
          availableModels: [],
          fallbackConfigured,
          mode: 'local-fallback',
          error: `Gateway HTTP ${res.status}`,
        };
      }
      const json = await res.json().catch(() => ({}));
      const models = Array.isArray(json?.data)
        ? json.data.map((m) => m?.id).filter(Boolean)
        : [];
      return {
        ok: true,
        enabled: true,
        baseUrl,
        model,
        availableModels: models,
        fallbackConfigured,
        mode: 'muse2api',
      };
    } catch (err) {
      return {
        ok: false,
        enabled: true,
        baseUrl,
        model,
        availableModels: [],
        fallbackConfigured,
        mode: 'local-fallback',
        error: err?.message || 'Không kết nối được tới muse2api',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async _callOpenAiEndpoint({
    baseUrl,
    apiKey,
    model,
    messages,
    tools,
    temperature,
  }) {
    const timeoutMs = this.config.aiTimeoutMs || 25000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();

    const body = {
      model,
      messages,
      temperature,
      stream: false,
    };
    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = tools;
      body.tool_choice = 'auto';
    }

    try {
      const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this._buildHeaders(apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          ok: false,
          status: res.status,
          error: `AI Gateway HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
        };
      }

      const json = await res.json();
      const rawMessage = json?.choices?.[0]?.message;
      if (!rawMessage) {
        return { ok: false, error: 'AI Gateway trả về phản hồi rỗng.' };
      }

      return {
        ok: true,
        modelUsed: json.model || model,
        rawMessage,
        parsed: parseAgentResponse(rawMessage),
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Lỗi kết nối AI Gateway.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async completeChat({ messages, tools = [], temperature = 0.2 }) {
    if (this.config.aiEnabled === false) {
      return { ok: false, fallbackNeeded: true, error: 'AI đang tắt.' };
    }

    const primaryUrl = this.config.aiBaseUrl || 'http://127.0.0.1:18610/v1';
    const primaryModel = this.config.aiModel || 'muse-spark';

    const primaryRes = await this._callOpenAiEndpoint({
      baseUrl: primaryUrl,
      apiKey: this.config.aiApiKey,
      model: primaryModel,
      messages,
      tools,
      temperature,
    });

    if (primaryRes.ok) {
      return { ...primaryRes, usedFallback: false };
    }

    if (this.config.aiFallbackBaseUrl && this.config.aiFallbackModel) {
      const fbRes = await this._callOpenAiEndpoint({
        baseUrl: this.config.aiFallbackBaseUrl,
        apiKey: this.config.aiFallbackApiKey,
        model: this.config.aiFallbackModel,
        messages,
        tools,
        temperature,
      });
      if (fbRes.ok) {
        return { ...fbRes, usedFallback: true };
      }
    }

    return {
      ok: false,
      fallbackNeeded: true,
      error: primaryRes.error,
    };
  }
}
