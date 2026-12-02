import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getDocuments = async () => {
  try {
    const response = await axiosInstance.get(API_PATHS.DOCUMENTS.GET_DOCUMENTS);
    return response.data?.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to fetch documents' };
  }
};

const uploadDocument = async (formData) => {
  try {
    const response = await axiosInstance.post(
      API_PATHS.DOCUMENTS.UPLOAD,
      formData
    );
    return response.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to upload document' };
  }
};

const deleteDocument = async (id) => {
  try {
    const response = await axiosInstance.delete(
      API_PATHS.DOCUMENTS.DELETE_DOCUMENT(id)
    );
    return response.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to delete document' };
  }
};

const getDocumentById = async (id) => {
  try {
    const response = await axiosInstance.get(
      API_PATHS.DOCUMENTS.GET_DOCUMENT_BY_ID(id)
    );
    return response.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to fetch document details' };
  }
};

const getDocumentFile = async (id) => {
  try {
    const response = await axiosInstance.get(
      API_PATHS.DOCUMENTS.GET_DOCUMENT_FILE(id),
      { responseType: 'blob' }
    );
    const fileBlob = response.data;
    if (!(fileBlob instanceof Blob) || fileBlob.size === 0) {
      throw new Error('The PDF file is empty or could not be read.');
    }

    // With responseType "blob", JSON error responses also arrive as blobs.
    // Check the PDF header before handing the response to the browser viewer.
    const header = await fileBlob.slice(0, 1024).text();
    if (!header.includes('%PDF-')) {
      let message = 'The server response is not a valid PDF file.';
      try {
        const payload = JSON.parse(await fileBlob.text());
        message = payload?.error || payload?.message || message;
      } catch {
        // Keep the useful generic message for non-JSON responses.
      }
      throw new Error(message);
    }

    return fileBlob.type === 'application/pdf'
      ? fileBlob
      : new Blob([fileBlob], { type: 'application/pdf' });
  } catch (error) {
    const responseData = error.response?.data;
    if (responseData instanceof Blob) {
      try {
        const payload = JSON.parse(await responseData.text());
        throw new Error(payload?.error || payload?.message || 'Failed to load PDF file.');
      } catch (parseError) {
        if (!(parseError instanceof SyntaxError)) throw parseError;
        throw new Error('Failed to load PDF file. Please try again.');
      }
    }
    if (responseData) throw responseData;
    throw error instanceof Error ? error : new Error('Failed to load PDF file.');
  }
};

const getDocumentPage = async (id, pageNumber) => {
  try {
    const response = await axiosInstance.get(API_PATHS.DOCUMENTS.GET_DOCUMENT_PAGE(id, pageNumber));
    return response.data?.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to load PDF text page' };
  }
};

const documentService = {
  getDocuments,
  uploadDocument,
  deleteDocument,
  getDocumentById,
  getDocumentFile,
  getDocumentPage,
};

export default documentService;
