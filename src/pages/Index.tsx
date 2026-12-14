import { Navigate } from "react-router-dom";
import ChatBox from "@/components/ChatBox";
import BannedPage from "@/components/BannedPage";
import { ChatSkeleton } from "@/components/ChatSkeleton";
import { useAuth } from "@/contexts/AuthContext";

const Index = () => {
  const { user, profile, setProfile, loading, isBanned, banInfo, handleLogout, handleBanned } = useAuth();

  if (loading) {
    return <ChatSkeleton />;
  }

  if (!user || !profile) {
    return <Navigate to="/auth" replace />;
  }

  if (isBanned) {
    return (
      <BannedPage
        userDisplayName={`${profile.full_name} (@${profile.username})`}
        reason={banInfo.reason}
        bannedBy={banInfo.banned_by}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <ChatBox
      profile={profile}
      onProfileUpdated={setProfile}
      onLogout={handleLogout}
      onBanned={handleBanned}
    />
  );
};

export default Index;
