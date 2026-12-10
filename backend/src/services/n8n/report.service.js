import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return false;
  }

  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Sends a completed research report to the configured n8n webhook.
 * Does not retry on failure or timeout to avoid duplicate emails or documents.
 *
 * @param {object} options
 * @param {string} options.topic
 * @param {string} options.recipientEmail
 * @param {string} options.userName
 * @param {string} options.researchContent
 * @param {string} [options.webhookUrl]
 * @param {string} [options.webhookSecret]
 * @param {number} [options.timeoutMs]
 * @param {typeof fetch} [options.fetchImpl]
 * @returns {Promise<{ documentUrl: string }>}
 */
export async function deliverResearchReport({
  topic,
  recipientEmail,
  userName,
  researchContent,
  webhookUrl = env.N8N_WEBHOOK_URL,
  webhookSecret = env.N8N_WEBHOOK_SECRET,
  timeoutMs = env.N8N_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  if (!isValidHttpUrl(webhookUrl)) {
    throw new AppError(503, 'Report delivery is not configured on this server.');
  }

  const effectiveTimeout =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 30000;

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, effectiveTimeout);
  timeoutHandle.unref?.();

  const headers = {
    'Content-Type': 'application/json',
  };

  if (typeof webhookSecret === 'string' && webhookSecret.trim()) {
    headers.Authorization = `Bearer ${webhookSecret.trim()}`;
  }

  let response;
  try {
    response = await fetchImpl(webhookUrl.trim(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        topic,
        recipientEmail,
        userName,
        researchContent,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      throw new AppError(
        504,
        'Report delivery timed out. Please check your email or Google Drive before retrying.',
      );
    }
    throw new AppError(502, 'Unable to reach report delivery service.');
  } finally {
    clearTimeout(timeoutHandle);
  }

  if (!response.ok) {
    throw new AppError(502, 'Report delivery service returned an error.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new AppError(502, 'Report delivery service returned an invalid response.');
  }

  if (data?.success !== true || !isValidHttpUrl(data?.documentUrl)) {
    throw new AppError(502, 'Report delivery did not return a valid document link.');
  }

  return {
    documentUrl: data.documentUrl.trim(),
  };
}
