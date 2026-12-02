import React from 'react';
import {BrowserRouter as Router,Routes,Route,Navigate,useLocation,} from 'react-router-dom';
import useAuth from './context/useAuth';

import LoginPage from './pages/Auth/Loginpage';
import RegisterPage from './pages/Auth/RegisterPage';
import NotFoundPage from './pages/Auth/NotFoundPage';
import ProtectedRoute from './components/auth/ProtectedRoute';
import DashboardPage from './pages/Dashboard/DashboardPage';
import DocumentListPage from './pages/Documents/DocumentListPage';
import DocumentDetailPage from './pages/Documents/DocumentsDetailPage';
import FlashcardsListPage from './pages/Flashcards/FlashcardsListPage';
import FlashcardPage from './pages/Flashcards/FlashcardPage';
import QuizTakePage from './pages/Quizzes/QuizTakePage';
import QuizResultPage from './pages/Quizzes/QuizResultPage';
import ProfilePage from './pages/Profile/ProfilePage';
import StudyPlanPage from './pages/StudyPlan/StudyPlanPage';
import WhiteboardPage from './pages/Whiteboard/WhiteboardPage';
import MasteryPage from './pages/Mastery/MasteryPage';
import NotesPage from './pages/Notes/NotesPage';
import AdminLoginPage from './pages/Admin/AdminLoginPage';
import AdminDashboardPage from './pages/Admin/AdminDashboardPage';
import AdminProtectedRoute from './components/auth/AdminProtectedRoute';

const WhiteboardRoute = () => {
  const location = useLocation();
  return <WhiteboardPage key={location.search} />;
};

const App = () => {
  const { isAuthenticated, loading, user } = useAuth();
  

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p>Loading...</p>
      </div>
    );
  }

  return (
    <Router>
      <Routes>
        <Route
          path="/"
          element={
            isAuthenticated ? (
              <Navigate to={user?.isAdmin ? '/admin' : '/dashboard'} replace />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />

        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />


      {/* Protected Routes */}
      <Route element={<ProtectedRoute />}>
      <Route path='/dashboard' element={<DashboardPage />} />
      <Route path='/study-plan' element={<StudyPlanPage />} />
      <Route path='/revision' element={<Navigate to='/mastery' replace />} />
      <Route path='/mastery' element={<MasteryPage />} />
      <Route path='/notes' element={<NotesPage />} />
      <Route path='/whiteboard' element={<WhiteboardRoute />} />
      <Route path='/documents' element={<DocumentListPage />} />
      <Route path='/documents/:id' element={<DocumentDetailPage />} />
      <Route path='/flashcards' element={<FlashcardsListPage />} />
      <Route path='/documents/:id/flashcards' element={<FlashcardPage />} />
      <Route path='/documents/:id/flashcards/:setId' element={<FlashcardPage />} />
      <Route path='/quizzes/:quizId' element={<QuizTakePage />} />
      <Route path='/quizzes/:quizId/results' element={<QuizResultPage />} />
      <Route path='/profile' element={<ProfilePage />} />
      </Route>

      <Route element={<AdminProtectedRoute />}>
        <Route path='/admin' element={<AdminDashboardPage />} />
      </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Router>
  );
};

export default App;
