import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getErrorMessage = (error, fallback) => error.response?.data?.error || error.response?.data?.message || error.message || fallback;

const adminService = {
  async login(email, password) {
    try {
      const { data } = await axiosInstance.post(API_PATHS.ADMIN.LOGIN, { email: email.trim(), password });
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Administrator sign in failed.'), { cause: error });
    }
  },
  async getDashboard() {
    try {
      const { data } = await axiosInstance.get(API_PATHS.ADMIN.DASHBOARD);
      return data.data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Could not load admin metrics.'), { cause: error });
    }
  },
  async getUsers(search = '') {
    try {
      const { data } = await axiosInstance.get(API_PATHS.ADMIN.USERS, { params: { search, limit: 100 } });
      return data.data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Could not load users.'), { cause: error });
    }
  },
  async setUserBlocked(userId, blocked) {
    try {
      const { data } = await axiosInstance.put(API_PATHS.ADMIN.BLOCK_USER(userId), { blocked });
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Could not update this account.'), { cause: error });
    }
  },
  async deleteUser(userId) {
    try {
      const { data } = await axiosInstance.delete(API_PATHS.ADMIN.DELETE_USER(userId));
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Could not delete this account.'), { cause: error });
    }
  },
};

export default adminService;
