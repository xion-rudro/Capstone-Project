import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getDashboardData = async () => {
  try {
    const response = await axiosInstance.get(API_PATHS.PROGRESS.GET_DASHBOARD);
    return response.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to fetch dashboard data' };
  }
};

const getStudyPlan = async () => {
  try {
    const response = await axiosInstance.get(API_PATHS.PROGRESS.GET_STUDY_PLAN);
    return response.data?.data || null;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to fetch your study plan' };
  }
};

const createStudyPlan = async (planDetails) => {
  try {
    const response = await axiosInstance.post(API_PATHS.PROGRESS.CREATE_STUDY_PLAN, planDetails);
    return response.data?.data;
  } catch (error) {
    throw error.response?.data || { message: 'Failed to create your study plan' };
  }
};

const deleteStudyPlan = async () => {
  try {
    await axiosInstance.delete(API_PATHS.PROGRESS.GET_STUDY_PLAN);
  } catch (error) { throw error.response?.data || { message: 'Failed to delete your study plan' }; }
};

const updateStudyTask = async (dayNumber, taskIndex, changes) => {
  try {
    const response = await axiosInstance.patch(`${API_PATHS.PROGRESS.GET_STUDY_PLAN}/tasks/${dayNumber}/${taskIndex}`, changes);
    return response.data?.data;
  } catch (error) { throw error.response?.data || { message: 'Failed to update study task' }; }
};

const rescheduleStudyTask = async (dayNumber, taskIndex) => {
  try {
    const response = await axiosInstance.post(`${API_PATHS.PROGRESS.GET_STUDY_PLAN}/reschedule`, { dayNumber, taskIndex });
    return response.data?.data;
  } catch (error) { throw error.response?.data || { message: 'Failed to reschedule study task' }; }
};

const progressService = {
  getDashboardData,
  getStudyPlan,
  createStudyPlan,
  deleteStudyPlan,
  updateStudyTask,
  rescheduleStudyTask,
};

export default progressService;
