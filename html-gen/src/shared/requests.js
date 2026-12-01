import { createChatModel, responseText } from "./models.js";
import { continuationMessages, joinContinuation, minContinueChars } from "./continuation.js";

export function isTransientError(error) {
  const code = Number(error?.status ?? error?.code ?? error?.error?.code);
  if (code === 429 || (code >= 500 && code < 600)) return true;
  if (error?.error?.metadata?.error_type === "provider_unavailable") return true;
  return /network|connection|socket|ECONNRESET|ETIMEDOUT|terminated|fetch failed/i.test(String(error?.message));
}

async function waitWithSignal(ms, signal) {
  if (ms <= 0) return;
  signal?.throwIfAborted();
  await new Promise((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(signal.reason ?? new Error("Generation interrupted")); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// Generation and improvement share transport, but callers own prompts and saved artifacts.
export function createGenerationRequester(settings, {
  timeoutMs = 1_200_000, streamRetries = 3, retryWaitMs = (attempt) => 5_000 * 2 ** attempt, signal, onEvent = () => {},
} = {}) {
  if (!Number.isSafeInteger(streamRetries) || streamRetries < 0) {
    throw new Error("LLM_STREAM_RETRIES must be a nonnegative integer.");
  }
  const model = createChatModel(settings, { streaming: true, timeout: timeoutMs + 5000, maxRetries: 2 });
  return async ({ stage, messages, onChunk = async () => {} }) => {
    const start = Date.now();
    let partial = "", usage = null;
    for (let attempt = 0; ; attempt++) {
      const deadline = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([deadline, signal]) : deadline;
      let text = "";
      const progress = (type, extra = {}) => onEvent({
        type, stage, elapsedMs: Date.now() - start, outputChars: partial.length + text.length, ...extra,
      });
      if (attempt === 0) progress("request_started");
      const ticker = setInterval(() => progress("request_progress"), 30_000);
      try {
        combined.throwIfAborted();
        const requestMessages = partial ? continuationMessages(messages, partial) : messages;
        for await (const chunk of await model.stream(requestMessages, { signal: combined })) {
          const part = responseText(chunk.content);
          if (part) { text += part; await onChunk(part); }
          if (chunk.usage_metadata) usage = chunk.usage_metadata;
        }
        const combinedText = partial ? joinContinuation(partial, text) : text;
        onEvent({
          type: "request_finished", stage, elapsedMs: Date.now() - start, outputChars: combinedText.length, usage,
        });
        return { text: combinedText, usage };
      } catch (error) {
        if (signal?.aborted) {
          progress("request_failed");
          throw new Error("Generation interrupted", { cause: error });
        }
        if (deadline.aborted) {
          progress("request_failed");
          throw new Error(
            `Generation timed out after ${timeoutMs / 1000}s; ${partial.length + text.length} characters received`,
            { cause: error },
          );
        }
        if (attempt >= streamRetries || !isTransientError(error)) {
          progress("request_failed");
          throw error;
        }
        const kept = partial ? joinContinuation(partial, text) : text;
        partial = kept.length >= minContinueChars ? kept : "";
        const waitMs = retryWaitMs(attempt);
        progress("request_retrying", {
          attempt: attempt + 1, maxRetries: streamRetries, keptChars: partial.length, waitMs, error: error.message,
        });
        try {
          await waitWithSignal(waitMs, signal);
        } catch (abortError) {
          progress("request_failed");
          throw new Error("Generation interrupted", { cause: abortError });
        }
      } finally {
        clearInterval(ticker);
      }
    }
  };
}
