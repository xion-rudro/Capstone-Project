import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getErrorMessage = (error, fallback) =>
  error.response?.data?.error ||
  error.response?.data?.message ||
  error.message ||
  fallback;

const authService = {
  async login(email, password) {
    if (!email?.trim() || !password) {
      throw new Error('Email and password are required.');
    }

    try {
      const { data } = await axiosInstance.post(API_PATHS.AUTH.LOGIN, {
        email: email.trim(),
        password,
      });
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Failed to login. Please check your credentials.'), { cause: error });
    }
  },

  async register(username, email, password) {
    if (!username?.trim() || !email?.trim() || !password) {
      throw new Error('Username, email, and password are required.');
    }

    try {
      const { data } = await axiosInstance.post(API_PATHS.AUTH.REGISTER, {
        username: username.trim(),
        email: email.trim(),
        password,
      });
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Failed to register. Please try again.'), { cause: error });
    }
  },

  async getProfile() {
    try {
      const { data } = await axiosInstance.get(API_PATHS.AUTH.GET_PROFILE);
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Failed to fetch profile.'), { cause: error });
    }
  },

  async updateProfile(profile) {
    try {
      const { data } = await axiosInstance.put(API_PATHS.AUTH.UPDATE_PROFILE, profile);
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Failed to update profile.'), { cause: error });
    }
  },

  async changePassword(passwords) {
    try {
      const { data } = await axiosInstance.post(API_PATHS.AUTH.CHANGE_PASSWORD, passwords);
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Failed to change password.'), { cause: error });
    }
  },

  logout() {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('token');
      window.localStorage.removeItem('user');
    }
  },
};

export default authService;
