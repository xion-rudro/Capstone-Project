import React from 'react'
import { Navigate, Outlet } from 'react-router-dom';
import AppLayout from  '../layout/AppLayout';
import useAuth from '../../context/useAuth';

const ProtectedRoute = () => {
  const { isAuthenticated, loading, user } = useAuth();
  

    if(loading){
        return <div>Loading... </div>;
    }
  if (isAuthenticated && user?.isAdmin) return <Navigate to="/admin" replace />;
  return isAuthenticated ?(
    <AppLayout>
        <Outlet />
    </AppLayout>
  ) : (
    <Navigate to="/login" replace />
  );
};

export default ProtectedRoute
