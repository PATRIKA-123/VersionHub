import { useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import AppShell from "./components/layout/AppShell";
import ProtectedRoute from "./components/layout/ProtectedRoute";
import RepoLayout from "./layouts/RepoLayout";
import RepoCommitsTab from "./components/repo/RepoCommitsTab";
import RepoReviewsTab from "./components/repo/RepoReviewsTab";
import RepoBranchesTab from "./components/repo/RepoBranchesTab";
import RepoIntegrityTab from "./components/repo/RepoIntegrityTab";
import RepoMembersTab from "./components/repo/RepoMembersTab";
import RepoSettingsTab from "./components/repo/RepoSettingsTab";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import SettingsPage from "./pages/SettingsPage";
import ProfilePage from "./pages/ProfilePage";
import RepoFilesPage from "./pages/RepoFilesPage";
import CommitPage from "./pages/CommitPage";
import MergeRoomPage from "./pages/MergeRoomPage";
import { authApi, repoApi } from "./lib/api";

export default function App() {
  const [user, setUser] = useState(null);
  const [repositories, setRepositories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const refreshRepositories = async () => {
    const response = await repoApi.list();
    setRepositories(response.data?.repos ?? []);
  };

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      try {
        const response = await authApi.me();
        if (!active) return;
        const currentUser = response.data?.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          try {
            const repoResponse = await repoApi.list();
            if (active) setRepositories(repoResponse.data?.repos ?? []);
          } catch (error) {
            if (active) {
              setLoadError(
                error.response?.data?.error || "Failed to load repositories"
              );
            }
          }
        }
      } catch (error) {
        if (active) {
          setUser(null);
          setRepositories([]);
          if (error.response?.status !== 401) {
            setLoadError(
              error.response?.data?.error || "Failed to load your session"
            );
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadSession();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = async (authenticatedUser) => {
    setUser(authenticatedUser ?? null);
    setLoadError("");
    try {
      await refreshRepositories();
    } catch (error) {
      setRepositories([]);
      setLoadError(
        error.response?.data?.error || "Failed to load repositories"
      );
    }
  };

  const handleLogout = () => {
    setUser(null);
    setRepositories([]);
    setLoadError("");
  };

  const handleRepositoryCreated = (repository) => {
    setRepositories((current) => [repository, ...current]);
  };

  const handleRepositoryUpdated = (updated) => {
    if (!updated) return;
    setRepositories((current) =>
      current.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleRepositoryDeleted = (repoId, owner, slug) => {
    setRepositories((current) =>
      current.filter((item) => {
        if (repoId && item.id === repoId) return false;
        return !(
          item.slug === slug &&
          (item.owner?.username || "").toLowerCase() === owner.toLowerCase()
        );
      })
    );
  };

  return (
    <Routes>
      {/* Public routes */}
      <Route path="/" element={<LandingPage user={user} />} />
      <Route
        path="/login"
        element={
          <AuthPage
            key="login"
            initialMode="login"
            onAuthenticated={handleAuthenticated}
          />
        }
      />
      <Route
        path="/signup"
        element={
          <AuthPage
            key="signup"
            initialMode="signup"
            onAuthenticated={handleAuthenticated}
          />
        }
      />
      <Route path="/auth" element={<Navigate to="/login" replace />} />

      {/* Authenticated workspace shell */}
      <Route
        element={
          <ProtectedRoute user={user} loading={loading}>
            <AppShell
              user={user}
              repositories={repositories}
              onLogout={handleLogout}
            />
          </ProtectedRoute>
        }
      >
        <Route
          path="/dashboard"
          element={
            <DashboardPage
              user={user}
              repositories={repositories}
              loading={loading}
              error={loadError}
              onRepositoryCreated={handleRepositoryCreated}
            />
          }
        />
        <Route
          path="/new"
          element={
            <DashboardPage
              user={user}
              repositories={repositories}
              loading={loading}
              error={loadError}
              onRepositoryCreated={handleRepositoryCreated}
              openCreateModal
            />
          }
        />

        <Route
          path="/settings"
          element={
            <SettingsPage
              key={`profile-${user?.id || "pending"}`}
              initialTab="profile"
              user={user}
              onUserUpdate={setUser}
              onLogout={handleLogout}
            />
          }
        />
        <Route
          path="/tokens"
          element={
            <SettingsPage
              key={`tokens-${user?.id || "pending"}`}
              initialTab="tokens"
              user={user}
              onUserUpdate={setUser}
              onLogout={handleLogout}
            />
          }
        />
        <Route
          path="/profile"
          element={
            <ProfilePage
              key={`self-${user?.id || "pending"}`}
              user={user}
              repositories={repositories}
            />
          }
        />

        {/* Repository layout with all wired tabs */}
        <Route
          path="/:owner/:repo"
          element={
            <RepoLayout
              currentUser={user}
              repositories={repositories}
              onRepositoryUpdated={handleRepositoryUpdated}
              onRepositoryDeleted={handleRepositoryDeleted}
            />
          }
        >
          <Route index element={<RepoFilesPage />} />
          <Route path="files/*" element={<RepoFilesPage />} />
          <Route path="commits" element={<RepoCommitsTab />} />
          <Route path="commit/:hash" element={<CommitPage user={user} />} />
          <Route path="reviews" element={<RepoReviewsTab />} />
          <Route path="reviews/:id" element={<MergeRoomPage user={user} />} />
          <Route path="branches" element={<RepoBranchesTab />} />
          <Route path="integrity" element={<RepoIntegrityTab />} />
          <Route path="members" element={<RepoMembersTab />} />
          <Route path="settings" element={<RepoSettingsTab />} />
        </Route>

        {/* Dynamic developer profile (below static routes) */}
        <Route
          path="/:username"
          element={
            <ProfilePage user={user} repositories={repositories} />
          }
        />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
