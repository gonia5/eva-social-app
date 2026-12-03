import React from 'react';
import { Navigate } from 'react-router-dom';
import { useEva } from '../context/EvaContext';

export interface ProtectedRouteProps {
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { currentUser, isLoading, authInitializing, isAuthLoading } = useEva();
  const loading = !currentUser && (authInitializing || isLoading || isAuthLoading);

  if (loading) {
    return <div className="h-screen w-screen bg-[#000000]" />;
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
