import axios from "axios";

const BASE_URL = "/api/v1/knowledge";

export class KnowledgeApiError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = "KnowledgeApiError";
    this.status = status;
  }
}

export function getKnowledgeError(error) {
  if (error instanceof KnowledgeApiError) return error.message;
  if (error instanceof TypeError)
    return "We could not reach Downbot. Check your connection and try again.";
  console.error("Unexpected knowledge error:", error);
  return "Something went wrong. Please try again.";
}

async function toApiError(response) {
  let body = null;
  try {
    body = await response.json();
  } catch {
    /* Non-JSON error bodies fall back to a generic message. */
  }
  if (body?.success === false && typeof body.message === "string") {
    return new KnowledgeApiError(body.message, response.status);
  }
  return new KnowledgeApiError(
    "Knowledge Hub is temporarily unavailable. Please try again.",
    response.status,
  );
}

function toAxiosApiError(error) {
  if (error.response) {
    const body = error.response.data;
    if (body?.success === false && typeof body.message === "string") {
      return new KnowledgeApiError(body.message, error.response.status);
    }
    return new KnowledgeApiError(
      "Knowledge Hub is temporarily unavailable. Please try again.",
      error.response.status,
    );
  }
  if (error.request) {
    return new KnowledgeApiError(
      "We could not reach Downbot. Check your connection and try again.",
    );
  }
  return error;
}

export function normalizeDocument(doc) {
  return {
    id: String(doc.id ?? doc._id),
    filename: doc.filename || doc.originalName || "document.pdf",
    originalName: doc.originalName || doc.filename || "document.pdf",
    mimeType: doc.mimeType || "application/pdf",
    size: Number(doc.size || 0),
    pageCount: Number(doc.pageCount || 0),
    chunkCount: Number(doc.chunkCount || 0),
    status: doc.status || "processing",
    errorMessage: doc.errorMessage ?? null,
    createdAt: doc.createdAt ?? null,
  };
}

export function createKnowledgeApi({
  getAccessToken,
  refresh,
  onExpired,
  fetchImpl = (...args) => fetch(...args),
}) {
  async function refreshOrExpire(token) {
    try {
      if (!getAccessToken() || getAccessToken() === token) await refresh();
    } catch (error) {
      if (error.response?.status === 401) {
        onExpired("Your session has expired. Please sign in again.");
        throw new KnowledgeApiError(
          "Your session has expired. Please sign in again.",
          401,
        );
      }
      throw error;
    }
  }

  async function request(path, init = {}, retried = false) {
    const token = getAccessToken();
    const headers = { Accept: "application/json", ...init.headers };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetchImpl(`${BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: "include",
    });
    if (response.status !== 401 || retried) {
      if (!response.ok) throw await toApiError(response);
      return response;
    }
    await refreshOrExpire(token);
    return request(path, init, true);
  }

  async function uploadWithRetry(
    file,
    { onProgress, signal } = {},
    retried = false,
  ) {
    const token = getAccessToken();
    const formData = new FormData();
    formData.append("file", file);

    try {
      const { data } = await axios.post(`${BASE_URL}/upload`, formData, {
        withCredentials: true,
        signal,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        onUploadProgress: (event) => {
          if (!onProgress || !event.total) return;
          onProgress(
            Math.min(100, Math.round((event.loaded * 100) / event.total)),
          );
        },
      });
      return normalizeDocument(data.data.document);
    } catch (error) {
      if (error.response?.status === 401 && !retried) {
        await refreshOrExpire(token);
        return uploadWithRetry(file, { onProgress, signal }, true);
      }
      throw toAxiosApiError(error);
    }
  }

  return {
    async list() {
      const { data } = await (await request("")).json();
      return data.documents.map(normalizeDocument);
    },
    upload(file, options) {
      return uploadWithRetry(file, options);
    },
    async remove(documentId) {
      const { data } = await (
        await request(`/${encodeURIComponent(documentId)}`, {
          method: "DELETE",
        })
      ).json();
      return String(data.documentId);
    },
  };
}
