import React, { useState, useEffect } from 'react';
import { LayoutDashboard, Settings, LogOut, User, Calendar, Globe, Menu, X } from 'lucide-react';
import Background from './components/Background';

import Login from './pages/Login';
import AdminDashboard from './pages/AdminDashboard';
import ResellerDashboard from './pages/ResellerDashboard';
import AdminSettings from './pages/AdminSettings';
import type { Reseller } from './types';
import { type Language, getTranslation } from './translations';
import { formatDate } from './utils';

const API_BASE = window.location.port === '5173'
  ? `http://${window.location.hostname}:8000/api`
  : (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? 'http://localhost:8000/api'
      : `${window.location.origin}/api`);

const App: React.FC = () => {
  const [user, setUser] = useState<Reseller | null>(null);
  const [activePage, setActivePage] = useState<'dashboard' | 'settings'>('dashboard');
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState<Language>('en');
  
  // State for mobile hamburger menu
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    let savedLang = localStorage.getItem('lang') as Language;
    if (!savedLang || (savedLang !== 'en' && savedLang !== 'fa')) {
      savedLang = 'en';
      localStorage.setItem('lang', 'en');
    }
    setLang(savedLang);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (lang === 'fa') {
      document.body.classList.add('rtl');
      document.body.dir = 'rtl';
    } else {
      document.body.classList.remove('rtl');
      document.body.dir = 'ltr';
    }
  }, [lang]);

  const fetchUser = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        const userData: Reseller = await response.json();
        setUser(userData);
      } else {
        // Token invalid or expired
        localStorage.removeItem('token');
        setUser(null);
      }
    } catch (err) {
      console.error('Failed to authenticate token', err);
      // Don't remove token on network failures
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUser();
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setActivePage('dashboard');
    setIsMobileMenuOpen(false);
  };

  if (loading) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        background: 'var(--bg-primary)',
        color: 'var(--text-secondary)',
        gap: '15px'
      }}>
        <div style={{
          width: '40px',
          height: '40px',
          border: '3px solid rgba(99, 102, 241, 0.2)',
          borderTopColor: 'var(--accent-primary)',
          borderRadius: '50%',
          animation: 'shimmer 1s infinite linear'
        }}></div>
        <span style={{ fontSize: '14px', fontWeight: 500 }}>{getTranslation(lang, 'authenticating')}</span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <Background />
        <Login onLoginSuccess={fetchUser} apiBase={API_BASE} lang={lang} />
      </>
    );
  }

  return (
    <>
      <Background />
      <div className="app-layout">
        
        {/* Mobile Header (Visible only on mobile via CSS) */}
        <div className="mobile-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img 
              src="/logo.png" 
              alt="Logo" 
              style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid rgba(6, 182, 212, 0.25)' }} 
            />
            <span style={{ fontSize: '18px', fontWeight: 700, background: 'linear-gradient(120deg, #fff 40%, var(--text-secondary) 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              {getTranslation(lang, 'system_name')}
            </span>
          </div>
          <button 
            onClick={() => setIsMobileMenuOpen(true)}
            style={{
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-glass)',
              borderRadius: '8px',
              padding: '6px',
              color: '#fff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Menu size={24} />
          </button>
        </div>

        {/* Sidebar Overlay for Mobile */}
        <div 
          className={`sidebar-overlay ${isMobileMenuOpen ? 'open' : ''}`} 
          onClick={() => setIsMobileMenuOpen(false)}
        ></div>
        
        {/* Floating Glass Dock Sidebar */}
        <aside className={`glass-panel sidebar-dock ${isMobileMenuOpen ? 'open' : ''}`}>
          {/* Logo & Mobile Close Btn */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '40px', padding: '0 5px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <img 
                src="/logo.png" 
                alt="Logo" 
                style={{ 
                  width: '40px', 
                  height: '40px', 
                  borderRadius: '10px', 
                  objectFit: 'cover', 
                  border: '1px solid rgba(6, 182, 212, 0.25)',
                  boxShadow: '0 0 12px rgba(6, 182, 212, 0.15)',
                  transition: 'transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1)',
                  cursor: 'pointer'
                }} 
                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.1) rotate(-3deg)'}
                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
              />
              <span style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.5px', background: 'linear-gradient(120deg, #fff 40%, var(--text-secondary) 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                {getTranslation(lang, 'system_name')}
              </span>
            </div>
            
            <button 
              className="mobile-close-btn" 
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <X size={20} />
            </button>
          </div>

          {/* Nav Links */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '10px', flexGrow: 1 }}>
            <button
              onClick={() => {
                setActivePage('dashboard');
                setIsMobileMenuOpen(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '14px 18px',
                border: '1px solid',
                borderColor: activePage === 'dashboard' ? 'rgba(99, 102, 241, 0.25)' : 'transparent',
                borderRadius: 'var(--radius-sm)',
                background: activePage === 'dashboard' ? 'rgba(99, 102, 241, 0.12)' : 'transparent',
                color: activePage === 'dashboard' ? '#fff' : 'var(--text-secondary)',
                fontWeight: activePage === 'dashboard' ? 600 : 400,
                cursor: 'pointer',
                textAlign: lang === 'fa' ? 'right' : 'left',
                fontSize: '14.5px',
                transition: 'all 200ms var(--ease-out-decay)',
                boxShadow: activePage === 'dashboard' ? '0 0 15px rgba(99, 102, 241, 0.15)' : 'none'
              }}
              onMouseEnter={(e) => { 
                if (activePage !== 'dashboard') {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                  e.currentTarget.style.color = '#fff';
                }
              }}
              onMouseLeave={(e) => { 
                if (activePage !== 'dashboard') {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.color = 'var(--text-secondary)';
                }
              }}
            >
              <LayoutDashboard size={18} color={activePage === 'dashboard' ? 'var(--accent-secondary)' : 'currentColor'} />
              {getTranslation(lang, 'dashboard')}
            </button>

            {user.is_superadmin && (
              <button
                onClick={() => {
                  setActivePage('settings');
                  setIsMobileMenuOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  width: '100%',
                  padding: '14px 18px',
                  border: '1px solid',
                  borderColor: activePage === 'settings' ? 'rgba(99, 102, 241, 0.25)' : 'transparent',
                  borderRadius: 'var(--radius-sm)',
                  background: activePage === 'settings' ? 'rgba(99, 102, 241, 0.12)' : 'transparent',
                  color: activePage === 'settings' ? '#fff' : 'var(--text-secondary)',
                  fontWeight: activePage === 'settings' ? 600 : 400,
                  cursor: 'pointer',
                  textAlign: lang === 'fa' ? 'right' : 'left',
                  fontSize: '14.5px',
                  transition: 'all 200ms var(--ease-out-decay)',
                  boxShadow: activePage === 'settings' ? '0 0 15px rgba(99, 102, 241, 0.15)' : 'none'
                }}
                onMouseEnter={(e) => { 
                  if (activePage !== 'settings') {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                    e.currentTarget.style.color = '#fff';
                  }
                }}
                onMouseLeave={(e) => { 
                  if (activePage !== 'settings') {
                    e.currentTarget.style.background = 'transparent';
                    e.currentTarget.style.color = 'var(--text-secondary)';
                  }
                }}
              >
                <Settings size={18} color={activePage === 'settings' ? 'var(--accent-secondary)' : 'currentColor'} />
                {getTranslation(lang, 'settings')}
              </button>
            )}

            {/* Language Switcher */}
            <button
              onClick={() => {
                const nextLang = lang === 'en' ? 'fa' : 'en';
                setLang(nextLang);
                localStorage.setItem('lang', nextLang);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '14px 18px',
                border: '1px solid var(--border-glass)',
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(255, 255, 255, 0.02)',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                direction: lang === 'en' ? 'rtl' : 'ltr',
                fontSize: '14.5px',
                transition: 'all 200ms var(--ease-out-decay)',
                marginTop: 'auto',
                marginBottom: '15px'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                e.currentTarget.style.color = '#fff';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)';
                e.currentTarget.style.color = 'var(--text-secondary)';
              }}
            >
              <Globe size={18} color="var(--accent-secondary)" />
              {lang === 'en' ? 'فارسی (FA)' : 'English (EN)'}
            </button>
          </nav>

          {/* Footer User Info */}
          <div style={{
            borderTop: '1px solid var(--border-glass-bright)',
            paddingTop: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: '50%',
                background: 'rgba(255, 255, 255, 0.04)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-glass)'
              }}>
                <User size={18} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                <span style={{ fontSize: '14px', fontWeight: 600, color: '#fff', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                  {user.username}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {user.is_superadmin ? getTranslation(lang, 'owner_admin') : getTranslation(lang, 'reseller_agent')}
                </span>
                {!user.is_superadmin && (
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Calendar size={10} color="var(--accent-secondary)" />
                    {user.expiry_date ? `${getTranslation(lang, 'exp_date')}: ${formatDate(user.expiry_date, lang)}` : getTranslation(lang, 'permanent')}
                  </span>
                )}
              </div>
            </div>
            
            <button
              onClick={handleLogout}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                background: 'none',
                border: 'none',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                fontSize: '13px',
                padding: '6px 8px',
                borderRadius: '6px',
                transition: 'all var(--transition-fast)',
                justifyContent: 'flex-start'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--danger)';
                e.currentTarget.style.background = 'rgba(244, 63, 94, 0.08)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--text-secondary)';
                e.currentTarget.style.background = 'transparent';
              }}
            >
              <LogOut size={14} />
              {getTranslation(lang, 'sign_out')}
            </button>
          </div>
        </aside>

        {/* Main Panel Content with Slide-up Page Transitions */}
        <main 
          key={activePage} 
          className="animate-slide-up main-content"
        >
          {activePage === 'dashboard' && (
            user.is_superadmin 
              ? <AdminDashboard apiBase={API_BASE} onLogout={handleLogout} lang={lang} />
              : <ResellerDashboard apiBase={API_BASE} onLogout={handleLogout} lang={lang} />
          )}
          {activePage === 'settings' && user.is_superadmin && (
            <AdminSettings apiBase={API_BASE} lang={lang} currentUser={user} onUserUpdate={setUser} />
          )}
        </main>
        
      </div>
    </>
  );
};

export default App;
