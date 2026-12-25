import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DecorativeBackdrop } from './components/DecorativeBackdrop.jsx';
import { Navbar } from './components/Navbar.jsx';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute.jsx';
import { AuthProvider } from './features/auth/AuthContext.jsx';
import { LoginPage } from './features/auth/LoginPage.jsx';
import { ProfilePage } from './features/auth/ProfilePage.jsx';
import { RegisterPage } from './features/auth/RegisterPage.jsx';
import { GroupsPage } from './features/groups/GroupsPage.jsx';
import { GroupDetailPage } from './features/groups/GroupDetailPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app-shell">
          <DecorativeBackdrop />
          <Navbar />
          <main className="container">
            <Routes>
              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <LoginPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <PublicOnlyRoute>
                    <RegisterPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/groups"
                element={
                  <ProtectedRoute>
                    <GroupsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/groups/:groupId"
                element={
                  <ProtectedRoute>
                    <GroupDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/groups" replace />} />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
