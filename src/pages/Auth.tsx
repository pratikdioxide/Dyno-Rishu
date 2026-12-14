import { Navigate, useNavigate } from "react-router-dom";
import LoginPage from "@/components/LoginPage";
import { AuthSkeleton } from "@/components/ChatSkeleton";
import { useAuth } from "@/contexts/AuthContext";

const Auth = () => {
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();

  if (loading) {
    return <AuthSkeleton />;
  }

  if (user && profile) {
    return <Navigate to="/" replace />;
  }

  return <LoginPage onLogin={() => navigate("/", { replace: true })} />;
};

export default Auth;
