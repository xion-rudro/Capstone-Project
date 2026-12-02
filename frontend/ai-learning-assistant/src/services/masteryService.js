import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getTopicMastery = async () => {
  try {
    const response = await axiosInstance.get(API_PATHS.MASTERY.GET);
    return response.data?.data || { topics: [], recommendations: [] };
  } catch (error) { throw error.response?.data || { message: 'Failed to load topic mastery' }; }
};

export default { getTopicMastery };
