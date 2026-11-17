import { createChatModel, responseText } from "./models.js";

// Generation and improvement share transport, but callers own prompts and saved artifacts.
export function createGenerationRequester(settings, { timeoutMs = 1_200_000, signal, onEvent = () => {} } = {}) {
  const model = createChatModel(settings, { streaming: true, timeout: timeoutMs + 5000, maxRetries: 2 });
  return async ({ stage, messages, onChunk = async () => {} }) => {
    const deadline = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([deadline, signal]) : deadline;
    const start = Date.now();
    let text = "", usage = null;
    const progress = type => onEvent({ type, stage, elapsedMs: Date.now() - start, outputChars: text.length });
    progress("request_started");
    const ticker = setInterval(() => progress("request_progress"), 30_000);
    try {
      combined.throwIfAborted();
      for await (const chunk of await model.stream(messages, { signal: combined })) {
        const part = responseText(chunk.content);
        if (part) { text += part; await onChunk(part); }
        if (chunk.usage_metadata) usage = chunk.usage_metadata;
      }
      onEvent({ type: "request_finished", stage, elapsedMs: Date.now() - start, outputChars: text.length, usage });
      return { text, usage };
    } catch (error) {
      progress("request_failed");
      if (signal?.aborted) throw new Error("Generation interrupted", { cause: error });
      if (deadline.aborted) throw new Error(`Generation timed out after ${timeoutMs / 1000}s; ${text.length} characters received`, { cause: error });
      throw error;
    } finally { clearInterval(ticker); }
  };
}
