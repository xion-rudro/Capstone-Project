import axiosInstance from '../utils/axiosinstance';
import { API_PATHS } from '../utils/apiPaths';

const getNotes = async (filters = {}) => {
  try {
    const response = await axiosInstance.get(API_PATHS.NOTES.LIST, { params: filters });
    return response.data?.data || [];
  } catch (error) { throw error.response?.data || { message: 'Failed to load saved notes' }; }
};

const createNote = async (note) => {
  try {
    const response = await axiosInstance.post(API_PATHS.NOTES.CREATE, note);
    return response.data?.data;
  } catch (error) { throw error.response?.data || { message: 'Failed to save note' }; }
};

const updateNote = async (id, changes) => {
  try {
    const response = await axiosInstance.patch(API_PATHS.NOTES.UPDATE(id), changes);
    return response.data?.data;
  } catch (error) { throw error.response?.data || { message: 'Failed to update note' }; }
};

const deleteNote = async (id) => {
  try {
    await axiosInstance.delete(API_PATHS.NOTES.DELETE(id));
  } catch (error) { throw error.response?.data || { message: 'Failed to delete note' }; }
};

export default { getNotes, createNote, updateNote, deleteNote };
