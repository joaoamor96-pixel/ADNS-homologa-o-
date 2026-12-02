import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { CHURCH_OFFICIAL_NAME, CHURCH_SECTOR_NAME } from './constants/churchData';
import { auth } from './firebase';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { PublicRegistrationPage } from './pages/PublicRegistrationPage';
import { subscribeBranding } from './services/memberService';
import type { AppView, ChurchBranding } from './types/church';

function getViewFromHash(): AppView {
  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (hash === 'secretaria' || hash === 'admin') return 'admin';
  return 'public';
}

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>(() => getViewFromHash());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [branding, setBranding] = useState<ChurchBranding>({
    churchName: CHURCH_OFFICIAL_NAME,
    sectorName: CHURCH_SECTOR_NAME,
    logoDataUrl: '',
  });

  useEffect(() => {
    const handleHashChange = () => {
      setCurrentView(getViewFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    const unsubBranding = subscribeBranding((nextBranding) => {
      setBranding(nextBranding);
    });
    return () => {
      unsubAuth();
      unsubBranding();
    };
  }, []);

  const handleNavigate = (view: AppView) => {
    setCurrentView(view);
    const nextHash = view === 'admin' ? '#secretaria' : '#cadastro';
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#0B0B0E] text-[#FAFAFA]">
        <Navbar
          currentView={currentView}
          onNavigate={handleNavigate}
          branding={branding}
          isAdminSignedIn={Boolean(user)}
        />

        <div className="flex-1">
          {currentView === 'public' ? (
            <PublicRegistrationPage branding={branding} />
          ) : (
            <AdminDashboardPage
              user={user}
              authReady={authReady}
              branding={branding}
            />
          )}
        </div>

        <Footer onNavigate={handleNavigate} />
      </div>
    </ErrorBoundary>
  );
}
