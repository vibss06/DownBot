import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { conversationApi } from './client.js';
import { ConversationApiError, getConversationError } from '../API/conversation.api.js';
import {
  NEW_CONVERSATION_KEY, aiMessageCompleted, aiMessageFailed, aiTokenReceived, conversationStarted,
  conversationsLoaded, messagesLoaded, selectCanSend, selectCurrentConversationId, selectCurrentMessages,
  userMessageSent,
} from '../State/conversation.slice.js';

let listRequest = null;
const messageRequests = new Map();
let activeStream = null;

const currentUserId = (getState) => getState().auth.user?.id ?? null;

export const loadConversations = () => (dispatch, getState) => {
  if (!listRequest) {
    const userId = currentUserId(getState);
    listRequest = conversationApi.list()
      // Drop late responses that belong to a session that has since signed out.
      .then((list) => { if (currentUserId(getState) === userId) dispatch(conversationsLoaded(list)); })
      .finally(() => { listRequest = null; });
  }
  return listRequest;
};

export const loadMessages = (conversationId) => (dispatch, getState) => {
  if (!messageRequests.has(conversationId)) {
    const userId = currentUserId(getState);
    messageRequests.set(conversationId, conversationApi.messages(conversationId)
      .then((messages) => {
        if (currentUserId(getState) === userId) dispatch(messagesLoaded({ conversationId, messages }));
      })
      .finally(() => messageRequests.delete(conversationId)));
  }
  return messageRequests.get(conversationId);
};

export const sendMessage = (content) => async (dispatch, getState) => {
  const text = content.trim();
  if (!text || !selectCanSend(getState())) return false;
  const conversationId = getState().conversation.currentConversation;
  const controller = new AbortController();
  activeStream = controller;
  const live = () => !controller.signal.aborted;
  dispatch(userMessageSent({ conversationId: conversationId ?? NEW_CONVERSATION_KEY, content: text }));
  try {
    await conversationApi.send({
      content: text,
      conversationId,
      signal: controller.signal,
      onConversation: (conversation) => { if (live()) dispatch(conversationStarted(conversation)); },
      onToken: (token) => { if (live()) dispatch(aiTokenReceived(token)); },
    });
    if (live()) dispatch(aiMessageCompleted());
  } catch (error) {
    if (live()) dispatch(aiMessageFailed(getConversationError(error)));
  } finally {
    if (activeStream === controller) activeStream = null;
  }
  return true;
};

export function cancelActiveStream() {
  activeStream?.abort();
  activeStream = null;
}

export function useConversationListLoader() {
  const dispatch = useDispatch();
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    dispatch(loadConversations())
      .then(() => { if (active) setStatus('ready'); })
      .catch((failure) => {
        if (!active) return;
        setStatus('error');
        setError(getConversationError(failure));
      });
    return () => { active = false; };
  }, [dispatch, attempt]);

  const retry = useCallback(() => {
    setStatus('loading');
    setError(null);
    setAttempt((value) => value + 1);
  }, []);

  return { status, error, retry };
}

/** Subscribes only to the active conversation's messages, fetching them on first view. */
export function useCurrentMessages() {
  const dispatch = useDispatch();
  const conversationId = useSelector(selectCurrentConversationId);
  const messages = useSelector(selectCurrentMessages);
  const [failure, setFailure] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const needsFetch = conversationId !== null && messages === undefined;

  useEffect(() => {
    if (!needsFetch) return undefined;
    let active = true;
    dispatch(loadMessages(conversationId)).catch((error) => {
      if (active) setFailure({ conversationId, message: getConversationError(error) });
    });
    return () => { active = false; };
  }, [dispatch, conversationId, needsFetch, attempt]);

  const error = needsFetch && failure?.conversationId === conversationId ? failure.message : null;
  return {
    messages: messages ?? [],
    loading: needsFetch && !error,
    error,
    retry: () => {
      setFailure(null);
      setAttempt((value) => value + 1);
    },
  };
}

const INITIAL_REPORT_STATE = {
  conversationId: null,
  status: 'idle',
  error: null,
  documentUrl: null,
  deliveredEmail: null,
};

/** Manages report delivery state and double-submit protection for the active conversation. */
export function useSendReport() {
  const conversationId = useSelector(selectCurrentConversationId);
  const registeredEmail = useSelector((state) => state.auth.user?.email ?? '');
  const [reportState, setReportState] = useState(INITIAL_REPORT_STATE);
  const inFlightRef = useRef(false);

  const activeState = reportState.conversationId === conversationId
    ? reportState
    : INITIAL_REPORT_STATE;

  const reset = useCallback(() => {
    if (inFlightRef.current) return;
    setReportState(INITIAL_REPORT_STATE);
  }, []);

  const sendReport = useCallback(async ({ recipientMode, customEmail }) => {
    if (!conversationId || inFlightRef.current) return false;

    inFlightRef.current = true;
    setReportState({
      conversationId,
      status: 'sending',
      error: null,
      documentUrl: null,
      deliveredEmail: null,
    });

    try {
      const data = await conversationApi.sendReport({
        conversationId,
        recipientMode,
        customEmail,
      });
      setReportState({
        conversationId,
        status: 'success',
        error: null,
        documentUrl: data?.documentUrl ?? null,
        deliveredEmail: data?.recipientEmail ?? null,
      });
      return true;
    } catch (failure) {
      const message = failure instanceof ConversationApiError && failure.status === 504
        ? 'Report delivery timed out. Please check Google Drive or your email before trying again.'
        : getConversationError(failure);
      setReportState({
        conversationId,
        status: 'error',
        error: message,
        documentUrl: null,
        deliveredEmail: null,
      });
      return false;
    } finally {
      inFlightRef.current = false;
    }
  }, [conversationId]);

  return {
    conversationId,
    registeredEmail,
    status: activeState.status,
    error: activeState.error,
    documentUrl: activeState.documentUrl,
    deliveredEmail: activeState.deliveredEmail,
    sendReport,
    reset,
  };
}
