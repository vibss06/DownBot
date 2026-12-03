import { store } from '../../../app/store.js';
import { authApi } from '../../auth/Hooks/session.js';
import { sessionCleared } from '../../auth/State/auth.slice.js';
import { createKnowledgeApi } from '../API/knowledge.api.js';

export const knowledgeApi = createKnowledgeApi({
  getAccessToken: () => store.getState().auth.accessToken,
  refresh: () => authApi.refresh(),
  onExpired: (message) => store.dispatch(sessionCleared(message)),
});
