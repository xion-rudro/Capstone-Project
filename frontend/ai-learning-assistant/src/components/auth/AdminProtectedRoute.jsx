import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import useAuth from '../../context/useAuth';

const AdminProtectedRoute = () => {
  const { isAuthenticated, loading, user } = useAuth();
  if (loading) return <div className="flex min-h-screen items-center justify-center text-slate-500">Loading…</div>;
  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;
  if (!user?.isAdmin) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
};

export default AdminProtectedRoute;
