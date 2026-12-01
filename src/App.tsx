import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { SalesDataProvider } from './hooks/useSalesData';
import { AuthProvider, useAuth } from './hooks/useAuth';
import Layout from './components/Layout';
import RouteGuard from './components/RouteGuard';
import { redirectToMainApp, resolveInitialSsoSession } from './lib/sso';
import { getFirstAllowedPath } from './lib/permissions';

const SalesOrderDashboard = lazy(() => import('./pages/SalesOrderDashboard'));
const SalesOrderPrediction = lazy(() => import('./pages/SalesOrderPrediction'));
const SalesInvoiceDashboard = lazy(() => import('./pages/SalesInvoiceDashboard'));
const SalesInvoicePrediction = lazy(() => import('./pages/SalesInvoicePrediction'));
const FulfillmentDashboard = lazy(() => import('./pages/FulfillmentDashboard'));
const SuppliersMaster = lazy(() => import('./pages/SuppliersMaster'));
const RawMaterials = lazy(() => import('./pages/RawMaterials'));
const UserManagement = lazy(() => import('./pages/UserManagement'));

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="flex items-center gap-2.5 rounded-full border border-[#c79754]/30 bg-[#37150f] px-4 py-2 text-xs font-bold text-[#f5d275] shadow-sm">
        <span className="size-2.5 animate-pulse rounded-full bg-[#f5d275]" />
        <span>Loading view…</span>
      </div>
    </div>
  );
}

function DefaultRedirect() {
  const { user, loadingUser } = useAuth();
  if (loadingUser) return <PageLoader />;
  return <Navigate to={getFirstAllowedPath(user)} replace />;
}

export default function App() {
  const [ssoUser] = useState(() => resolveInitialSsoSession());

  useEffect(() => {
    if (!ssoUser) {
      redirectToMainApp(true);
    }
  }, [ssoUser]);

  if (!ssoUser) {
    return null;
  }

  return (
    <AuthProvider ssoUser={ssoUser}>
      <SalesDataProvider>
        <Layout>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<DefaultRedirect />} />

              {/* Existing Sales Orders, Sales Invoices & SO vs SI — preserved intact */}
              <Route path="/so" element={<Navigate to="/so/dashboard" replace />} />
              <Route
                path="/so/dashboard"
                element={
                  <RouteGuard moduleKey="so">
                    <SalesOrderDashboard />
                  </RouteGuard>
                }
              />
              <Route
                path="/so/prediction"
                element={
                  <RouteGuard moduleKey="so">
                    <SalesOrderPrediction />
                  </RouteGuard>
                }
              />

              <Route path="/si" element={<Navigate to="/si/dashboard" replace />} />
              <Route
                path="/si/dashboard"
                element={
                  <RouteGuard moduleKey="si">
                    <SalesInvoiceDashboard />
                  </RouteGuard>
                }
              />
              <Route
                path="/si/prediction"
                element={
                  <RouteGuard moduleKey="si">
                    <SalesInvoicePrediction />
                  </RouteGuard>
                }
              />

              <Route
                path="/fulfillment"
                element={
                  <RouteGuard moduleKey="fulfillment">
                    <FulfillmentDashboard />
                  </RouteGuard>
                }
              />

              {/* Supplier & Halal Module */}
              <Route path="/suppliers" element={<Navigate to="/suppliers/master" replace />} />
              <Route
                path="/suppliers/master"
                element={
                  <RouteGuard moduleKey="suppliers_master">
                    <SuppliersMaster />
                  </RouteGuard>
                }
              />
              <Route
                path="/suppliers/raw-materials"
                element={
                  <RouteGuard moduleKey="suppliers_raw_materials">
                    <RawMaterials />
                  </RouteGuard>
                }
              />

              {/* User Management (Admin only) */}
              <Route
                path="/users"
                element={
                  <RouteGuard moduleKey="users">
                    <UserManagement />
                  </RouteGuard>
                }
              />

              <Route path="*" element={<DefaultRedirect />} />
            </Routes>
          </Suspense>
        </Layout>
      </SalesDataProvider>
    </AuthProvider>
  );
}
