import { Routes, Route, Navigate } from "react-router-dom";
import AppShell from "@/components/AppShell";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import RequireAuth from "@/components/auth/RequireAuth";
import AuthPage from "@/pages/AuthPage";
import EgridDashboard from "@/pages/EgridDashboard";
import Dashboard from "@/pages/Dashboard";
import Transactions from "@/pages/Transactions";
import Anomalies from "@/pages/Anomalies";
import Scenarios from "@/pages/Scenarios";
import Advisor from "@/pages/Advisor";
import Decisions from "@/pages/Decisions";
import Upload from "@/pages/Upload";
import Exports from "@/pages/Exports";
import Capstone from "@/pages/Capstone";
import Users from "@/pages/Users";
import MobileAnalysis from "@/pages/MobileAnalysis";
import SocialProfiles from "@/pages/SocialProfiles";
import Billing from "@/pages/Billing";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<AuthPage mode="sign-in" />} />
        <Route path="/sign-up/*" element={<AuthPage mode="sign-up" />} />
        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="/" element={<EgridDashboard />} />
          <Route path="/mobile" element={<EgridDashboard />} />
          <Route path="/spend" element={<Dashboard />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/anomalies" element={<Anomalies />} />
          <Route path="/scenarios" element={<Scenarios />} />
          <Route path="/advisor" element={<Advisor />} />
          <Route path="/decisions" element={<Decisions />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/exports" element={<Exports />} />
          <Route path="/capstone" element={<Capstone />} />
          <Route path="/users" element={<Users />} />
          <Route path="/mobile/spend" element={<MobileAnalysis />} />
          <Route path="/social-profiles" element={<SocialProfiles />} />
          <Route path="/billing" element={<Billing />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ClerkAuthProvider>
  );
}
