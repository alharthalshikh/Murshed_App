import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { LanguageProvider } from "@/context/LanguageContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { MainLayout } from "./components/layout/MainLayout";

import { InstallPrompt } from "./components/pwa/InstallPrompt";
import { Loader2 } from "lucide-react";
import { Suspense, lazy } from "react";

// Lazy Load Pages
const Home = lazy(() => import("./pages/Home"));
const Reports = lazy(() => import("./pages/Reports"));
const NewReport = lazy(() => import("./pages/NewReport"));
const ReportDetails = lazy(() => import("./pages/ReportDetails"));
const Notifications = lazy(() => import("./pages/Notifications"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Profile = lazy(() => import("./pages/Profile"));
const MyReports = lazy(() => import("./pages/MyReports"));
const EditReport = lazy(() => import("./pages/EditReport"));
const Achievements = lazy(() => import("./pages/Achievements"));
const ContactPage = lazy(() => import("./pages/ContactPage"));
const HowItWorks = lazy(() => import("./pages/HowItWorks"));

// Admin Pages
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminReports = lazy(() => import("./pages/admin/AdminReports"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminMatches = lazy(() => import("./pages/admin/AdminMatches"));
const AdminNotifications = lazy(() => import("./pages/admin/AdminNotifications"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminContactPage = lazy(() => import("./pages/admin/AdminContactPage"));
const MatchDebugger = lazy(() => import("./pages/admin/MatchDebugger"));

// Moderator Pages
const ModeratorDashboard = lazy(() => import("./pages/moderator/ModeratorDashboard"));
const ModeratorReports = lazy(() => import("./pages/moderator/ModeratorReports"));
const ModeratorMatches = lazy(() => import("./pages/moderator/ModeratorMatches"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // ✅ لا تجعلها Infinity حتى لا يعلق كاش بيانات المستخدم
      staleTime: 1000 * 60 * 10, // 10 minutes
      gcTime: 1000 * 60 * 60 * 24, // 24 hours
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <ThemeProvider>
        <AuthProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner position="top-center" />
            <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Suspense
                fallback={
                  <div className="h-screen w-full flex items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                }
              >
                <Routes>
                  {/* Main app with layout */}
                  <Route element={<MainLayout />}>
                    <Route path="/" element={<Home />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/achievements" element={<Achievements />} />
                    <Route path="/how-it-works" element={<HowItWorks />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />

                    {/* Protected User Routes */}
                    <Route
                      path="/reports"
                      element={
                        <ProtectedRoute>
                          <Reports />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/reports/:id"
                      element={
                        <ProtectedRoute>
                          <ReportDetails />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/new-report"
                      element={
                        <ProtectedRoute>
                          <NewReport />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/reports/:id/edit"
                      element={
                        <ProtectedRoute>
                          <EditReport />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/notifications"
                      element={
                        <ProtectedRoute>
                          <Notifications />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/my-reports"
                      element={
                        <ProtectedRoute>
                          <MyReports />
                        </ProtectedRoute>
                      }
                    />
                  </Route>

                  {/* Profile Route - Separate Layout */}
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <Profile />
                      </ProtectedRoute>
                    }
                  />

                  {/* ✅ Admin Routes (بدون الاعتماد على Outlet داخل ProtectedRoute) */}
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminDashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/reports"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminReports />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/users"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminUsers />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/matches"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminMatches />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/notifications"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminNotifications />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/settings"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminSettings />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/contact"
                    element={
                      <ProtectedRoute requireAdmin>
                        <AdminContactPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/debug"
                    element={
                      <ProtectedRoute requireAdmin>
                        <MatchDebugger />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/achievements"
                    element={
                      <ProtectedRoute requireAdmin>
                        <Achievements />
                      </ProtectedRoute>
                    }
                  />

                  {/* ✅ Moderator Routes */}
                  <Route
                    path="/moderator"
                    element={
                      <ProtectedRoute requireModerator>
                        <ModeratorDashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/moderator/reports"
                    element={
                      <ProtectedRoute requireModerator>
                        <ModeratorReports />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/moderator/matches"
                    element={
                      <ProtectedRoute requireModerator>
                        <ModeratorMatches />
                      </ProtectedRoute>
                    }
                  />

                  {/* 404 */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>

              <InstallPrompt />
            </BrowserRouter>
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
    </LanguageProvider>
  </QueryClientProvider>
);

export default App;
