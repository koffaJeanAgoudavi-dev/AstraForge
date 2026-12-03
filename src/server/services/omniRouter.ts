import { detectStackPlan } from '../../services/stackPlanner.ts';

import { GoogleGenAI } from '@google/genai';

export type OmniProviderKind = 'omniroute' | 'gemini' | 'groq' | 'openai';

export interface OmniRouteTarget {
  provider: OmniProviderKind;
  model: string;
}

export interface OmniUsageMetrics {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  provider: OmniProviderKind;
  model: string;
  failovers: number;
}

export interface OmniToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, any>;
}

export interface OmniToolCall {
  name: string;
  arguments: Record<string, any>;
}

export interface OmniCompletionOptions {
  systemPrompt?: string;
  userPrompt: string;
  preferredChain?: OmniRouteTarget[];
  temperature?: number;
  tools?: OmniToolDefinition[];
}

export interface OmniCompletionResult {
  text: string | null;
  toolCalls: OmniToolCall[];
  usage: OmniUsageMetrics;
}

export interface CrossDeliberationResult {
  geminiProposal: string | null;
  qwenProposal: string | null;
  synthesizedDecision: string;
  metrics: OmniUsageMetrics[];
}

export interface OmniRouterTelemetrySnapshot {
  totalCalls: number;
  totalTokens: number;
  totalFailovers: number;
  avgLatencyMs: number;
  omniRouteBaseUrl: string | null;
  recentCalls: OmniUsageMetrics[];
}

class RetriableProviderError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export class OmniRouter {
  private static geminiClient: GoogleGenAI | null = null;
  private static telemetryHistory: OmniUsageMetrics[] = [];
  private static totalCalls = 0;
  private static totalTokens = 0;
  private static totalFailovers = 0;
  private static totalLatencyMs = 0;

  static getDefaultChain(): OmniRouteTarget[] {
    const chain: OmniRouteTarget[] = [];

    if (process.env.OMNIROUTE_BASE_URL?.trim()) {
      chain.push(
        {
          provider: 'omniroute',
          model: process.env.GEMINI_DEFAULT_MODEL || 'gemini-3.8-flash',
        },
        {
          provider: 'omniroute',
          model: process.env.GROQ_DEFAULT_MODEL || 'qwen/qwen3.8-27b',
        }
      );
    }

    chain.push(
      {
        provider: 'gemini',
        model: process.env.GEMINI_DEFAULT_MODEL || 'gemini-3.8-flash',
      },
      {
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
      },
      {
        provider: 'groq',
        model: process.env.GROQ_DEFAULT_MODEL || 'qwen/qwen3.8-27b',
      },
      {
        provider: 'groq',
        model: 'openai/gpt-oss-120b',
      }
    );

    if (process.env.OPENAI_API_KEY?.trim()) {
      chain.push({
        provider: 'openai',
        model: process.env.OPENAI_DEFAULT_MODEL || 'gpt-4o-mini',
      });
    }

    return chain;
  }

  static hasAnyLiveProvider(): boolean {
    return Boolean(
      process.env.OMNIROUTE_BASE_URL?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.GROQ_API_KEY?.trim() ||
        process.env.OPENAI_API_KEY?.trim()
    );
  }

  static getTelemetrySnapshot(): OmniRouterTelemetrySnapshot {
    return {
      totalCalls: this.totalCalls,
      totalTokens: this.totalTokens,
      totalFailovers: this.totalFailovers,
      avgLatencyMs:
        this.totalCalls > 0 ? Math.round(this.totalLatencyMs / this.totalCalls) : 0,
      omniRouteBaseUrl: process.env.OMNIROUTE_BASE_URL?.trim() || null,
      recentCalls: this.telemetryHistory.slice(-15),
    };
  }

  private static recordMetrics(usage: OmniUsageMetrics) {
    this.totalCalls += 1;
    this.totalTokens += usage.totalTokens;
    this.totalFailovers += usage.failovers;
    this.totalLatencyMs += usage.latencyMs;
    this.telemetryHistory.push(usage);
    if (this.telemetryHistory.length > 50) {
      this.telemetryHistory.shift();
    }
  }

  private static getGemini(): GoogleGenAI | null {
    if (!this.geminiClient && process.env.GEMINI_API_KEY?.trim()) {
      try {
        this.geminiClient = new GoogleGenAI();
      } catch (err) {
        console.warn('[OmniRouter] Failed to initialize GoogleGenAI:', err);
      }
    }
    return this.geminiClient;
  }

  private static async invokeOpenAICompatible(
    baseUrl: string,
    apiKey: string,
    model: string,
    options: OmniCompletionOptions
  ): Promise<{
    text: string | null;
    toolCalls: OmniToolCall[];
    promptTokens: number;
    completionTokens: number;
  }> {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const endpoint = cleanBase.endsWith('/chat/completions')
      ? cleanBase
      : `${cleanBase}/chat/completions`;

    const messages: Array<{ role: string; content: string }> = [];
    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.userPrompt });

    const body: Record<string, any> = {
      model,
      messages,
      temperature: options.temperature ?? 0.25,
    };

    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
      body.tool_choice = 'auto';
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      if (res.status === 429 || res.status === 503 || res.status >= 500) {
        throw new RetriableProviderError(
          `HTTP ${res.status} on ${model}`,
          res.status
        );
      }
      throw new Error(`HTTP ${res.status} on ${model}`);
    }

    const data = await res.json();
    const choice = data?.choices?.[0]?.message;
    const text = typeof choice?.content === 'string' ? choice.content.trim() : null;

    const toolCalls: OmniToolCall[] = [];
    if (Array.isArray(choice?.tool_calls)) {
      for (const tc of choice.tool_calls) {
        const fnName = tc?.function?.name;
        if (!fnName) continue;
        let parsedArgs: Record<string, any> = {};
        try {
          parsedArgs =
            typeof tc.function.arguments === 'string'
              ? JSON.parse(tc.function.arguments)
              : tc.function.arguments || {};
        } catch {
          parsedArgs = {};
        }
        toolCalls.push({ name: fnName, arguments: parsedArgs });
      }
    }

    const promptTokens =
      Number(data?.usage?.prompt_tokens) ||
      estimateTokens(`${options.systemPrompt || ''}\n${options.userPrompt}`);
    const completionTokens =
      Number(data?.usage?.completion_tokens) || estimateTokens(text || '');

    return {
      text,
      toolCalls,
      promptTokens,
      completionTokens,
    };
  }

  private static async invokeGeminiTarget(
    model: string,
    options: OmniCompletionOptions
  ): Promise<{
    text: string | null;
    toolCalls: OmniToolCall[];
    promptTokens: number;
    completionTokens: number;
  }> {
    const gemini = this.getGemini();
    if (!gemini) {
      throw new Error('GEMINI_API_KEY absent');
    }

    const fullPrompt = options.systemPrompt
      ? `${options.systemPrompt}\n\n${options.userPrompt}`
      : options.userPrompt;

    try {
      const config: Record<string, any> = {
        temperature: options.temperature ?? 0.25,
      };
      if (options.tools && options.tools.length > 0) {
        config.tools = [
          {
            functionDeclarations: options.tools.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            })),
          },
        ];
      }

      const response = await gemini.models.generateContent({
        model,
        contents: fullPrompt,
        config,
      });

      const text = response.text?.trim() || null;
      const toolCalls: OmniToolCall[] = [];

      if (Array.isArray((response as any).functionCalls)) {
        for (const fc of (response as any).functionCalls) {
          if (fc?.name) {
            toolCalls.push({
              name: fc.name,
              arguments: (fc.args as Record<string, any>) || {},
            });
          }
        }
      }

      const usageMeta = (response as any).usageMetadata;
      const promptTokens =
        Number(usageMeta?.promptTokenCount) || estimateTokens(fullPrompt);
      const completionTokens =
        Number(usageMeta?.candidatesTokenCount) || estimateTokens(text || '');

      return { text, toolCalls, promptTokens, completionTokens };
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode || 0);
      const msg = String(err?.message || err);
      if (
        status === 429 ||
        status === 503 ||
        msg.includes('429') ||
        msg.includes('503') ||
        msg.toLowerCase().includes('quota') ||
        msg.toLowerCase().includes('overloaded')
      ) {
        throw new RetriableProviderError(msg, status || 429);
      }
      throw err;
    }
  }

  private static isTargetConfigured(target: OmniRouteTarget): boolean {
    if (target.provider === 'omniroute') {
      return Boolean(process.env.OMNIROUTE_BASE_URL?.trim());
    }
    if (target.provider === 'gemini') {
      return Boolean(process.env.GEMINI_API_KEY?.trim());
    }
    if (target.provider === 'groq') {
      return Boolean(process.env.GROQ_API_KEY?.trim());
    }
    if (target.provider === 'openai') {
      return Boolean(process.env.OPENAI_API_KEY?.trim());
    }
    return false;
  }

  /**
   * Complete a prompt or tool invocation across the unified OmniRoute provider chain
   * with automatic failover on HTTP 429 / 503 or transient provider failures.
   */
  static async complete(
    options: OmniCompletionOptions
  ): Promise<OmniCompletionResult> {
    const chain = (options.preferredChain || this.getDefaultChain()).filter((t) =>
      this.isTargetConfigured(t)
    );

    const start = Date.now();
    let failovers = 0;

    for (let idx = 0; idx < chain.length; idx++) {
      const target = chain[idx];
      const attemptStart = Date.now();
      try {
        let res: {
          text: string | null;
          toolCalls: OmniToolCall[];
          promptTokens: number;
          completionTokens: number;
        };

        if (target.provider === 'omniroute') {
          const baseUrl = process.env.OMNIROUTE_BASE_URL!.trim();
          const apiKey =
            process.env.OMNIROUTE_API_KEY?.trim() ||
            process.env.OPENAI_API_KEY?.trim() ||
            process.env.GROQ_API_KEY?.trim() ||
            '';
          res = await this.invokeOpenAICompatible(baseUrl, apiKey, target.model, options);
        } else if (target.provider === 'gemini') {
          res = await this.invokeGeminiTarget(target.model, options);
        } else if (target.provider === 'groq') {
          res = await this.invokeOpenAICompatible(
            'https://api.groq.com/openai/v1',
            process.env.GROQ_API_KEY!.trim(),
            target.model,
            options
          );
        } else {
          res = await this.invokeOpenAICompatible(
            'https://api.openai.com/v1',
            process.env.OPENAI_API_KEY!.trim(),
            target.model,
            options
          );
        }

        const usage: OmniUsageMetrics = {
          promptTokens: res.promptTokens,
          completionTokens: res.completionTokens,
          totalTokens: res.promptTokens + res.completionTokens,
          latencyMs: Math.max(1, Date.now() - attemptStart),
          provider: target.provider,
          model: target.model,
          failovers,
        };
        this.recordMetrics(usage);

        return {
          text: res.text,
          toolCalls: res.toolCalls,
          usage,
        };
      } catch (err: any) {
        failovers += 1;
        const reason =
          err instanceof RetriableProviderError
            ? `HTTP ${err.statusCode} (failover automatique)`
            : err?.message || 'provider error';
        console.warn(
          `[OmniRouter] Target ${target.provider}/${target.model} failed (${reason}). Trying next in chain...`
        );
      }
    }

    const fallbackUsage: OmniUsageMetrics = {
      promptTokens: estimateTokens(options.userPrompt),
      completionTokens: 0,
      totalTokens: estimateTokens(options.userPrompt),
      latencyMs: Math.max(1, Date.now() - start),
      provider: process.env.OMNIROUTE_BASE_URL ? 'omniroute' : 'gemini',
      model: 'local-autonomous-engine',
      failovers,
    };
    this.recordMetrics(fallbackUsage);

    return {
      text: null,
      toolCalls: [],
      usage: fallbackUsage,
    };
  }

  /**
   * Cross-Deliberation: confront proposals between Gemini (architectural/audit lens)
   * and Qwen/Groq (implementation/refactoring lens) before committing to a decision.
   */
  static async deliberate(params: {
    topic: string;
    context: string;
    skillsPrompt?: string;
  }): Promise<CrossDeliberationResult> {
    const systemBase = [
      'Tu es l’Agent d’Ingénierie Autonome d’AstraForge.',
      params.skillsPrompt ? `Skills actifs à respecter :\n${params.skillsPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const metrics: OmniUsageMetrics[] = [];

    const geminiChain: OmniRouteTarget[] = [
      ...(process.env.OMNIROUTE_BASE_URL?.trim()
        ? [{ provider: 'omniroute' as const, model: 'gemini-3.8-flash' }]
        : []),
      { provider: 'gemini', model: process.env.GEMINI_DEFAULT_MODEL || 'gemini-3.8-flash' },
      { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    ];

    const qwenChain: OmniRouteTarget[] = [
      ...(process.env.OMNIROUTE_BASE_URL?.trim()
        ? [{ provider: 'omniroute' as const, model: 'qwen/qwen3.8-27b' }]
        : []),
      { provider: 'groq', model: process.env.GROQ_DEFAULT_MODEL || 'qwen/qwen3.8-27b' },
      { provider: 'groq', model: 'openai/gpt-oss-120b' },
    ];

    const [geminiRes, qwenRes] = await Promise.all([
      this.complete({
        systemPrompt: systemBase,
        userPrompt: `Choisis librement la stack la plus adaptée à la demande (HTML/CSS/JS statique, application React, script Node.js, script Python, ou document Markdown) puis propose en 4 points concis l'arborescence des fichiers, l'architecture et les garde-fous de qualité attendus :\nSujet : ${params.topic}\nContexte : ${params.context}`,
        preferredChain: geminiChain,
        temperature: 0.2,
      }),
      this.complete({
        systemPrompt: systemBase,
        userPrompt: `Propose en 4 points concrets la stratégie d'implémentation des fichiers retenus (structure du HTML/CSS/JS natif, composants React, modules Python/Node ou plan de rédaction), sans imposer de framework :\nSujet : ${params.topic}\nContexte : ${params.context}`,
        preferredChain: qwenChain,
        temperature: 0.25,
      }),
    ]);

    if (geminiRes.text) metrics.push(geminiRes.usage);
    if (qwenRes.text) metrics.push(qwenRes.usage);

    if (geminiRes.text && qwenRes.text) {
      const synthRes = await this.complete({
        systemPrompt: systemBase,
        userPrompt: `Synthétise en une décision d'ingénierie unifiée (5 lignes max) ces deux propositions complémentaires, en nommant explicitement la stack et les fichiers livrables retenus :\n\n[Proposition Gemini - Stack, Architecture & Garde-fous]\n${geminiRes.text}\n\n[Proposition Qwen - Implémentation & Fichiers]\n${qwenRes.text}`,
        temperature: 0.15,
      });
      if (synthRes.text) {
        metrics.push(synthRes.usage);
        return {
          geminiProposal: geminiRes.text,
          qwenProposal: qwenRes.text,
          synthesizedDecision: synthRes.text,
          metrics,
        };
      }
    }

    const singleProposal = geminiRes.text || qwenRes.text;
    if (singleProposal) {
      return {
        geminiProposal: geminiRes.text,
        qwenProposal: qwenRes.text,
        synthesizedDecision: singleProposal,
        metrics,
      };
    }

    const plan = detectStackPlan({
      name: params.topic,
      description: `${params.topic}\n${params.context}`,
    });

    return {
      geminiProposal: null,
      qwenProposal: null,
      synthesizedDecision: `Décision autonome : stack ${plan.label} retenue pour « ${params.topic} » — livrable principal \`${plan.entryFile}\`${
        plan.expectedFiles.length > 1 ? ` avec ${plan.expectedFiles.slice(1).map((f) => `\`${f}\``).join(', ')}` : ''
      }, ${plan.requiresBuild ? 'build vérifié en sandbox' : 'sans étape de build'} et direction artistique sombre mate (#181817 / #1e1e1d).`,
      metrics,
    };
  }

  /**
   * Execute an explicit tool-assisted decision step
   */
  static async invokeWithTools<TResult = any>(
    options: OmniCompletionOptions & {
      tools: OmniToolDefinition[];
      handlers: Record<string, (args: Record<string, any>) => Promise<TResult> | TResult>;
    }
  ): Promise<{
    completion: OmniCompletionResult;
    executedTools: Array<{ name: string; args: Record<string, any>; output: TResult }>;
  }> {
    const completion = await this.complete(options);
    const executedTools: Array<{ name: string; args: Record<string, any>; output: TResult }> = [];

    for (const call of completion.toolCalls) {
      const handler = options.handlers[call.name];
      if (handler) {
        const output = await handler(call.arguments);
        executedTools.push({
          name: call.name,
          args: call.arguments,
          output,
        });
      }
    }

    return { completion, executedTools };
  }
}
