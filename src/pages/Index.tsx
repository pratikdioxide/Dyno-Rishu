import LoginPage from "@/components/LoginPage";
import ChatBox from "@/components/ChatBox";
import BannedPage from "@/components/BannedPage";
import { useAuth } from "@/contexts/AuthContext";

const Index = () => {
  const { user, profile, setProfile, loading, isBanned, banInfo, handleLogout, handleBanned } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-black">
        <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user || !profile) {
    return <LoginPage onLogin={() => {}} />;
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
