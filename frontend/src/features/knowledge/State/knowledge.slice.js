import { createSlice } from '@reduxjs/toolkit';
import { sessionCleared } from '../../auth/State/auth.slice.js';

const initialState = {
  documents: [],
  status: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
  error: null,
  uploading: false,
  uploadProgress: 0,
  uploadPhase: 'idle', // 'idle' | 'uploading' | 'processing'
  uploadError: null,
  deletingIds: [],
};

const knowledgeSlice = createSlice({
  name: 'knowledge',
  initialState,
  reducers: {
    documentsLoading(state) {
      state.status = 'loading';
      state.error = null;
    },
    documentsLoaded(state, { payload }) {
      state.documents = payload;
      state.status = 'ready';
      state.error = null;
    },
    documentsLoadFailed(state, { payload }) {
      state.status = 'error';
      state.error = payload;
    },
    uploadStarted(state) {
      state.uploading = true;
      state.uploadProgress = 0;
      state.uploadPhase = 'uploading';
      state.uploadError = null;
    },
    uploadProgressed(state, { payload }) {
      state.uploadProgress = payload;
      if (payload >= 100) {
        state.uploadPhase = 'processing';
      }
    },
    uploadSucceeded(state, { payload }) {
      state.uploading = false;
      state.uploadProgress = 100;
      state.uploadPhase = 'idle';
      state.uploadError = null;
      state.documents = [payload, ...state.documents.filter((doc) => doc.id !== payload.id)];
      if (state.status === 'idle') state.status = 'ready';
    },
    uploadFailed(state, { payload }) {
      state.uploading = false;
      state.uploadProgress = 0;
      state.uploadPhase = 'idle';
      state.uploadError = payload;
    },
    uploadErrorCleared(state) {
      state.uploadError = null;
    },
    documentDeleteStarted(state, { payload }) {
      if (!state.deletingIds.includes(payload)) {
        state.deletingIds.push(payload);
      }
    },
    documentDeleteSucceeded(state, { payload }) {
      state.deletingIds = state.deletingIds.filter((id) => id !== payload);
      state.documents = state.documents.filter((doc) => doc.id !== payload);
    },
    documentDeleteFailed(state, { payload }) {
      state.deletingIds = state.deletingIds.filter((id) => id !== payload.id);
      state.error = payload.message;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(sessionCleared, () => initialState);
  },
});

export const {
  documentsLoading,
  documentsLoaded,
  documentsLoadFailed,
  uploadStarted,
  uploadProgressed,
  uploadSucceeded,
  uploadFailed,
  uploadErrorCleared,
  documentDeleteStarted,
  documentDeleteSucceeded,
  documentDeleteFailed,
} = knowledgeSlice.actions;

export default knowledgeSlice.reducer;

export const selectDocuments = (state) => state.knowledge.documents;
export const selectKnowledgeStatus = (state) => state.knowledge.status;
export const selectKnowledgeError = (state) => state.knowledge.error;
export const selectUploading = (state) => state.knowledge.uploading;
export const selectUploadProgress = (state) => state.knowledge.uploadProgress;
export const selectUploadPhase = (state) => state.knowledge.uploadPhase;
export const selectUploadError = (state) => state.knowledge.uploadError;
export const selectDeletingIds = (state) => state.knowledge.deletingIds;
