import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import MainLayout from './components/layouts/MainLayout';
import PostList from './pages/PostList';
import PostForm from './pages/PostForm';
import SocialAccounts from './pages/SocialAccounts';
import Profile from './pages/Profile';
import Categories from './pages/Categories';
import Tenants from './pages/admin/Tenants';
import CompanyProfile from './pages/settings/CompanyProfile';
import Users from './pages/Users';
import Keywords from './pages/Keywords';
import GoogleConnect from './pages/marketing/GoogleConnect';
import GoogleCallback from './pages/marketing/GoogleCallback';
import MarketingDashboard from './pages/marketing/MarketingDashboard';
import GscReport from './pages/marketing/GscReport';
import Ga4Report from './pages/marketing/Ga4Report';
import ReportSchedules from './pages/marketing/ReportSchedules';
import Alerts from './pages/marketing/Alerts';
import AuditLog from './pages/marketing/AuditLog';
import FacebookCallback from './pages/social/FacebookCallback';
import FacebookManager from './pages/social/FacebookManager';
import FacebookInsights from './pages/social/FacebookInsights';
import InstagramManager from './pages/social/InstagramManager';
import Calendar from './pages/Calendar';
import MediaLibrary from './pages/MediaLibrary';

function App() {
  const isAuthenticated = !!localStorage.getItem('token');

  return (
    <Router>
      <Routes>
        {/* Public routes — no layout shell */}
        <Route path="/login" element={isAuthenticated ? <Navigate to="/dashboard" /> : <Login />} />
        <Route path="/marketing/google/callback" element={<GoogleCallback />} />
        <Route path="/platforms/facebook/callback" element={<FacebookCallback />} />

        {/* Authenticated routes — wrapped by MainLayout (MasterPage) */}
        <Route element={isAuthenticated ? <MainLayout /> : <Navigate to="/login" />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/posts" element={<PostList />} />
          <Route path="/posts/create" element={<PostForm />} />
          <Route path="/posts/edit/:id" element={<PostForm />} />
          <Route path="/platforms" element={<SocialAccounts />} />
          <Route path="/social" element={<FacebookManager />} />
          <Route path="/social/insights" element={<FacebookInsights />} />
          <Route path="/platforms/facebook" element={<FacebookManager />} />
          <Route path="/platforms/instagram" element={<InstagramManager />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/media" element={<MediaLibrary />} />
          <Route path="/categories" element={<Categories />} />
          <Route path="/keywords" element={<Keywords />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/admin/tenants" element={<Tenants />} />
          <Route path="/settings/company" element={<CompanyProfile />} />
          <Route path="/users" element={<Users />} />
          {/* Marketing */}
          <Route path="/marketing/connect" element={<GoogleConnect />} />
          <Route path="/marketing/dashboard" element={<MarketingDashboard />} />
          <Route path="/marketing/gsc" element={<GscReport />} />
          <Route path="/marketing/ga4" element={<Ga4Report />} />
          <Route path="/marketing/reports" element={<ReportSchedules />} />
          <Route path="/marketing/alerts" element={<Alerts />} />
          <Route path="/marketing/audit-log" element={<AuditLog />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to={isAuthenticated ? "/dashboard" : "/login"} />} />
      </Routes>
      <Toaster position="top-right" />
    </Router>
  );
}

export default App;
