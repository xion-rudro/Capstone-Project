import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getBoard = async (contextKey, documentId) => {
  const response = await axiosInstance.get(API_PATHS.WHITEBOARDS.GET, { params: { contextKey, documentId } });
  return response.data?.data || null;
};

const saveBoard = async (board) => {
  const response = await axiosInstance.put(API_PATHS.WHITEBOARDS.SAVE, board);
  return response.data?.data;
};

const importContent = async (content) => {
  const response = await axiosInstance.post(API_PATHS.WHITEBOARDS.IMPORT, content);
  return response.data?.data;
};

export default { getBoard, saveBoard, importContent };
