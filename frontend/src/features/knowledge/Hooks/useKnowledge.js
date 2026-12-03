import { useCallback, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { knowledgeApi } from './client.js';
import { getKnowledgeError } from '../API/knowledge.api.js';
import {
  documentDeleteFailed,
  documentDeleteStarted,
  documentDeleteSucceeded,
  documentsLoaded,
  documentsLoadFailed,
  documentsLoading,
  selectDeletingIds,
  selectDocuments,
  selectKnowledgeError,
  selectKnowledgeStatus,
  selectUploadError,
  selectUploadPhase,
  selectUploadProgress,
  selectUploading,
  uploadErrorCleared,
  uploadFailed,
  uploadProgressed,
  uploadStarted,
  uploadSucceeded,
} from '../State/knowledge.slice.js';

let listRequest = null;

const currentUserId = (getState) => getState().auth.user?.id ?? null;

export const loadDocuments = () => (dispatch, getState) => {
  if (!listRequest) {
    const userId = currentUserId(getState);
    dispatch(documentsLoading());
    listRequest = knowledgeApi.list()
      .then((documents) => {
        if (currentUserId(getState) === userId) {
          dispatch(documentsLoaded(documents));
        }
      })
      .catch((error) => {
        if (currentUserId(getState) === userId) {
          dispatch(documentsLoadFailed(getKnowledgeError(error)));
        }
      })
      .finally(() => {
        listRequest = null;
      });
  }
  return listRequest;
};

export const uploadDocument = (file) => async (dispatch, getState) => {
  const userId = currentUserId(getState);
  dispatch(uploadStarted());
  try {
    const document = await knowledgeApi.upload(file, {
      onProgress: (percent) => {
        if (currentUserId(getState) === userId) {
          dispatch(uploadProgressed(percent));
        }
      },
    });
    if (currentUserId(getState) === userId) {
      dispatch(uploadSucceeded(document));
    }
    return document;
  } catch (error) {
    if (currentUserId(getState) === userId) {
      dispatch(uploadFailed(getKnowledgeError(error)));
    }
    return null;
  }
};

export const deleteDocument = (documentId) => async (dispatch, getState) => {
  const userId = currentUserId(getState);
  dispatch(documentDeleteStarted(documentId));
  try {
    await knowledgeApi.remove(documentId);
    if (currentUserId(getState) === userId) {
      dispatch(documentDeleteSucceeded(documentId));
    }
    return true;
  } catch (error) {
    if (currentUserId(getState) === userId) {
      dispatch(documentDeleteFailed({ id: documentId, message: getKnowledgeError(error) }));
    }
    return false;
  }
};

export function useKnowledgeHub() {
  const dispatch = useDispatch();
  const documents = useSelector(selectDocuments);
  const status = useSelector(selectKnowledgeStatus);
  const error = useSelector(selectKnowledgeError);
  const uploading = useSelector(selectUploading);
  const uploadProgress = useSelector(selectUploadProgress);
  const uploadPhase = useSelector(selectUploadPhase);
  const uploadError = useSelector(selectUploadError);
  const deletingIds = useSelector(selectDeletingIds);

  useEffect(() => {
    if (status === 'idle') {
      dispatch(loadDocuments());
    }
  }, [dispatch, status]);

  const retry = useCallback(() => {
    dispatch(loadDocuments());
  }, [dispatch]);

  const upload = useCallback((file) => dispatch(uploadDocument(file)), [dispatch]);
  const remove = useCallback((documentId) => dispatch(deleteDocument(documentId)), [dispatch]);
  const clearUploadError = useCallback(() => dispatch(uploadErrorCleared()), [dispatch]);

  return {
    documents,
    status,
    error,
    uploading,
    uploadProgress,
    uploadPhase,
    uploadError,
    deletingIds,
    retry,
    upload,
    remove,
    clearUploadError,
  };
}
