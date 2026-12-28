import { Suspense, lazy, useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import AppShell from "./components/layout/AppShell";
import ProtectedRoute from "./components/layout/ProtectedRoute";
import { authApi, repoApi } from "./lib/api";

const LandingPage = lazy(() => import("./pages/LandingPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const ExplorePage = lazy(() => import("./pages/ExplorePage"));
const GlobalCollabPage = lazy(() => import("./pages/GlobalCollabPage"));
const RepoLayout = lazy(() => import("./layouts/RepoLayout"));
const RepoFilesPage = lazy(() => import("./pages/RepoFilesPage"));
const RepoCommitsTab = lazy(() => import("./components/repo/RepoCommitsTab"));
const CommitPage = lazy(() => import("./pages/CommitPage"));
const RepoReviewsTab = lazy(() => import("./components/repo/RepoReviewsTab"));
const MergeRoomPage = lazy(() => import("./pages/MergeRoomPage"));
const RepoIssuesTab = lazy(() => import("./components/repo/RepoIssuesTab"));
const RepoDiscussionsTab = lazy(() => import("./components/repo/RepoDiscussionsTab"));
const RepoBranchesTab = lazy(() => import("./components/repo/RepoBranchesTab"));
const RepoIntegrityTab = lazy(() => import("./components/repo/RepoIntegrityTab"));
const RepoMembersTab = lazy(() => import("./components/repo/RepoMembersTab"));
const RepoSettingsTab = lazy(() => import("./components/repo/RepoSettingsTab"));

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-xs text-slate-400">
      Loading workspace...
    </div>
  );
}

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
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Public landing & auth routes */}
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
        <Route
          path="/forgot-password"
          element={
            <AuthPage
              key="forgot"
              initialMode="forgot"
              onAuthenticated={handleAuthenticated}
            />
          }
        />
        <Route path="/auth" element={<Navigate to="/login" replace />} />

        {/* Protected workspace routes */}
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
            path="/repositories"
            element={<ExplorePage mode="repositories" repositories={repositories} />}
          />
          <Route
            path="/pull-requests"
            element={<GlobalCollabPage mode="pulls" repositories={repositories} user={user} />}
          />
          <Route
            path="/issues"
            element={<GlobalCollabPage mode="issues" repositories={repositories} user={user} />}
          />
          <Route
            path="/discussions"
            element={<GlobalCollabPage mode="discussions" repositories={repositories} user={user} />}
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
                onUserUpdate={setUser}
              />
            }
          />
        </Route>

        {/* Publicly browsable shell (Explore, Public Repos, Public Profiles) */}
        <Route
          element={
            <AppShell
              user={user}
              repositories={repositories}
              onLogout={handleLogout}
            />
          }
        >
          <Route
            path="/explore"
            element={<ExplorePage mode="explore" repositories={repositories} />}
          />
          <Route
            path="/:owner/:repo"
            element={
              <RepoLayout
                currentUser={user}
                repositories={repositories}
                onRepositoryCreated={handleRepositoryCreated}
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
            <Route path="issues" element={<RepoIssuesTab />} />
            <Route path="discussions" element={<RepoDiscussionsTab />} />
            <Route path="branches" element={<RepoBranchesTab />} />
            <Route path="integrity" element={<RepoIntegrityTab />} />
            <Route path="members" element={<RepoMembersTab />} />
            <Route path="settings" element={<RepoSettingsTab />} />
          </Route>

          <Route
            path="/:username"
            element={
              <ProfilePage
                user={user}
                repositories={repositories}
                onUserUpdate={setUser}
              />
            }
          />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
