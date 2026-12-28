import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import SettingsPage from "./pages/SettingsPage";
import RepoLayout from "./layouts/RepoLayout";
import CommitPage from "./pages/CommitPage";
import MergeRoomPage from "./pages/MergeRoomPage";
import ProfilePage from "./pages/ProfilePage";
import RepoFilesPage from "./pages/RepoFilesPage";
import { authApi, repoApi } from "./lib/api";

export default function App() {
  const [user, setUser] = useState(null);
  const [repositories, setRepositories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const refreshRepositories = async () => {
    const response = await repoApi.list();
    setRepositories(response.data.repos ?? []);
  };

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      try {
        const response = await authApi.me();
        if (!active) return;
        const currentUser = response.data.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          try {
            const repoResponse = await repoApi.list();
            if (active) setRepositories(repoResponse.data.repos ?? []);
          } catch (error) {
            if (active) {
              setLoadError(error.response?.data?.error || "Failed to load repositories");
            }
          }
        }
      } catch (error) {
        if (active) {
          setUser(null);
          setRepositories([]);
          if (error.response?.status !== 401) {
            setLoadError(error.response?.data?.error || "Failed to load your session");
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
      setLoadError(error.response?.data?.error || "Failed to load repositories");
    }
  };

  const handleRepositoryCreated = (repository) => {
    setRepositories((current) => [repository, ...current]);
  };

  return (
    <BrowserRouter>
      <Routes>
        {/* Landing Page opens first */}
        <Route path="/" element={<LandingPage />} />

        {/* Auth routes */}
        <Route path="/login" element={<AuthPage initialMode="login" onAuthenticated={handleAuthenticated} />} />
        <Route path="/signup" element={<AuthPage initialMode="signup" onAuthenticated={handleAuthenticated} />} />

        {/* Dashboard & New Repository (static — must stay ABOVE /:username) */}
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

        {/* Account & Tokens (static — must stay ABOVE /:username) */}
        <Route path="/settings" element={<SettingsPage key={user?.id || "pending"} initialTab="profile" user={user} setUser={setUser} />} />
        <Route path="/tokens" element={<SettingsPage key={user?.id || "pending"} initialTab="tokens" user={user} setUser={setUser} />} />
        <Route path="/profile" element={<ProfilePage key={user?.id || "pending"} user={user} setUser={setUser} repositories={repositories} contributions={[]} />} />

        {/* Specific Repository Views (must stay ABOVE /:owner/:repo/*) */}
        <Route path="/:owner/:repo/commit/:hash" element={<CommitPage user={user} />} />
        <Route path="/:owner/:repo/reviews/:id" element={<MergeRoomPage user={user} />} />
        <Route path="/:owner/:repo" element={<RepoLayout currentUser={user} repositories={repositories} />}>
          <Route index element={<RepoFilesPage />} />
          <Route path="files/*" element={<RepoFilesPage />} />
          <Route path="commits" element={<RepoFilesPage />} />
        </Route>

        {/* Dynamic Developer Profile (always BELOW static routes) */}
        <Route path="/:username" element={<ProfilePage key={user?.id || "pending"} user={user} setUser={setUser} repositories={repositories} contributions={[]} />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
