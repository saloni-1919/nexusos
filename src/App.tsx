import { lazy, Suspense, type ReactNode } from "react";
import { Routes, Route, Navigate } from "react-router";
import { AuthProvider, useAuth } from "@/providers/auth";
import { TRPCProvider } from "@/providers/trpc";
import Layout from "@/components/Layout";
import { Toaster } from "sonner";
import { appSurface, isAdminSurface, isCustomerSurface, surfaceHome } from "@/lib/surface";

const Home = lazy(() => import("@/pages/Home"));
const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const VerifyEmail = lazy(() => import("@/pages/VerifyEmail"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const SecuritySettings = lazy(() => import("@/pages/SecuritySettings"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Products = lazy(() => import("@/pages/Products"));
const Suppliers = lazy(() => import("@/pages/Suppliers"));
const Orders = lazy(() => import("@/pages/Orders"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const AIAnalyst = lazy(() => import("@/pages/AIAnalyst"));
const Customers = lazy(() => import("@/pages/Customers"));
const Finance = lazy(() => import("@/pages/Finance"));
const DataIntegration = lazy(() => import("@/pages/DataIntegration"));
const Workflows = lazy(() => import("@/pages/Workflows"));
const AdminPanel = lazy(() => import("@/pages/AdminPanel"));
const BIDashboardBuilder = lazy(() => import("@/pages/BIDashboardBuilder"));
const DataTransformation = lazy(() => import("@/pages/DataTransformation"));
const PeopleProjects = lazy(() => import("@/pages/PeopleProjects"));

function RouteLoading() {
  return (
    <div
      className="flex min-h-screen items-center justify-center"
      role="status"
    >
      Loading…
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading)
    return (
      <div className="min-h-screen flex items-center justify-center">
        Loading...
      </div>
    );
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isSuperAdmin, isLoading } = useAuth();
  if (isLoading)
    return (
      <div className="min-h-screen flex items-center justify-center">
        Loading...
      </div>
    );
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!isSuperAdmin) return <Navigate to={isAdminSurface ? "/login" : "/dashboard"} replace />;
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        <Route path="/" element={appSurface === "full" ? <Home /> : <Navigate to={surfaceHome} replace />} />
        <Route path="/login" element={<Login />} />
        {!isAdminSurface && <Route path="/register" element={<Register />} />}
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<Layout />}>
          <Route path="/settings" element={<ProtectedRoute><SecuritySettings /></ProtectedRoute>} />
          {!isAdminSurface && (<>
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/products"
            element={
              <ProtectedRoute>
                <Products />
              </ProtectedRoute>
            }
          />
          <Route
            path="/suppliers"
            element={
              <ProtectedRoute>
                <Suppliers />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders"
            element={
              <ProtectedRoute>
                <Orders />
              </ProtectedRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute>
                <Analytics />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bi"
            element={
              <ProtectedRoute>
                <BIDashboardBuilder />
              </ProtectedRoute>
            }
          />
          <Route
            path="/transform"
            element={
              <ProtectedRoute>
                <DataTransformation />
              </ProtectedRoute>
            }
          />
          <Route
            path="/people"
            element={
              <ProtectedRoute>
                <PeopleProjects />
              </ProtectedRoute>
            }
          />
          <Route
            path="/workflows"
            element={
              <ProtectedRoute>
                <Workflows />
              </ProtectedRoute>
            }
          />
          <Route
            path="/data"
            element={
              <ProtectedRoute>
                <DataIntegration />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance"
            element={
              <ProtectedRoute>
                <Finance />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customers"
            element={
              <ProtectedRoute>
                <Customers />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-analysis"
            element={
              <ProtectedRoute>
                <AIAnalyst />
              </ProtectedRoute>
            }
          />
          </>)}
          {!isCustomerSurface && (
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminPanel />
              </AdminRoute>
            }
          />
          )}
          {appSurface !== "full" && <Route path="*" element={<Navigate to={surfaceHome} replace />} />}
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TRPCProvider>
        <AppRoutes />
        <Toaster richColors position="bottom-right" />
      </TRPCProvider>
    </AuthProvider>
  );
}
