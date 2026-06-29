import React, { useState } from 'react';
import { Lock, User, Eye, EyeOff, ShieldAlert } from 'lucide-react';
import { type Language, getTranslation } from '../translations';
import { getCleanErrorMessage } from '../utils';


interface LoginProps {
  onLoginSuccess: () => void;
  apiBase: string;
  lang: Language;
}

const Login: React.FC<LoginProps> = ({ onLoginSuccess, apiBase, lang }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [logoHovered, setLogoHovered] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError(getTranslation(lang, 'username_password_required'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || getTranslation(lang, 'login_err'));
      }

      // Save token
      localStorage.setItem('token', data.access_token);
      onLoginSuccess();
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message || getTranslation(lang, 'backend_unreachable'), lang));
    } finally {
      setLoading(false);
    }
  };

  const isRtl = lang === 'fa';

  return (
    <div className="login-container animate-scale-in" style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '100vh',
      padding: '24px',
      position: 'relative',
      zIndex: 1,
    }}>
      {/* Background glow orb */}
      <div style={{
        position: 'absolute',
        width: '350px',
        height: '350px',
        background: 'var(--accent-gradient-glow)',
        filter: 'blur(100px)',
        borderRadius: '50%',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: -1,
        opacity: 0.6,
        pointerEvents: 'none'
      }}></div>

      <div className="glass-panel hover-glow-card animate-slide-up" style={{
        width: '100%',
        maxWidth: '430px',
        padding: '45px 35px',
        position: 'relative',
        overflow: 'hidden',
        border: '1px solid rgba(255, 255, 255, 0.08)',
      }}>
        {/* Top visual neon border stripe */}
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '3px',
          background: 'var(--accent-gradient)',
        }}></div>

        <div style={{ textAlign: 'center', marginBottom: '35px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ position: 'relative', marginBottom: '20px' }}>
            {/* Glowing ring behind logo */}
            <div style={{
              position: 'absolute',
              top: '-6px',
              left: '-6px',
              right: '-6px',
              bottom: '-6px',
              background: 'var(--accent-gradient)',
              borderRadius: '28px',
              filter: 'blur(8px)',
              opacity: logoHovered ? 0.6 : 0.2,
              transition: 'opacity 350ms ease'
            }}></div>
            <img 
              src="/logo.png" 
              alt="ApexPanel Logo" 
              style={{ 
                width: '100px', 
                height: '100px', 
                borderRadius: '24px', 
                objectFit: 'cover', 
                position: 'relative',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                transform: logoHovered ? 'scale(1.05) rotate(2deg)' : 'scale(1)',
                transition: 'all 350ms cubic-bezier(0.34, 1.56, 0.64, 1)',
                cursor: 'pointer',
                zIndex: 2
              }} 
              onMouseEnter={() => setLogoHovered(true)}
              onMouseLeave={() => setLogoHovered(false)}
            />
          </div>
          <h1 style={{ 
            fontSize: '28px', 
            fontWeight: 800, 
            letterSpacing: '-0.75px', 
            marginBottom: '8px', 
            background: 'linear-gradient(135deg, #ffffff 30%, #94a3b8 100%)', 
            WebkitBackgroundClip: 'text', 
            WebkitTextFillColor: 'transparent' 
          }}>
            {getTranslation(lang, 'system_name')}
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 500 }}>
            {getTranslation(lang, 'login_title')}
          </p>
        </div>

        {error && (
          <div className="glass-panel" style={{
            background: 'rgba(244, 63, 94, 0.08)',
            borderColor: 'rgba(244, 63, 94, 0.25)',
            padding: '14px 18px',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '25px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: 'var(--danger)',
            fontSize: '14.5px',
            boxShadow: '0 4px 15px rgba(244, 63, 94, 0.05)',
            animation: 'scale-in 200ms ease-out'
          }}>
            <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
          <div>
            <label style={{
              display: 'block',
              fontSize: '11.5px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.75px',
              color: 'var(--text-secondary)',
              marginBottom: '10px',
            }}>
              {getTranslation(lang, 'username_field')}
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{
                position: 'absolute',
                left: isRtl ? 'auto' : '15px',
                right: isRtl ? '15px' : 'auto',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                display: 'flex',
                pointerEvents: 'none',
                transition: 'color var(--transition-fast)'
              }} className="login-icon">
                <User size={18} />
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={getTranslation(lang, 'username_field')}
                style={{
                  width: '100%',
                  padding: isRtl ? '14px 44px 14px 15px' : '14px 15px 14px 44px',
                  background: 'rgba(5, 6, 12, 0.65)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: 'var(--radius-sm)',
                  color: '#fff',
                  fontSize: '15px',
                  outline: 'none',
                  transition: 'all var(--transition-normal)',
                }}
                disabled={loading}
              />
            </div>
          </div>

          <div>
            <label style={{
              display: 'block',
              fontSize: '11.5px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.75px',
              color: 'var(--text-secondary)',
              marginBottom: '10px',
            }}>
              {getTranslation(lang, 'password_field')}
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{
                position: 'absolute',
                left: isRtl ? 'auto' : '15px',
                right: isRtl ? '15px' : 'auto',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                display: 'flex',
                pointerEvents: 'none',
                transition: 'color var(--transition-fast)'
              }} className="login-icon">
                <Lock size={18} />
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{
                  width: '100%',
                  padding: isRtl ? '14px 44px 14px 44px' : '14px 44px 14px 44px',
                  background: 'rgba(5, 6, 12, 0.65)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: 'var(--radius-sm)',
                  color: '#fff',
                  fontSize: '15px',
                  outline: 'none',
                  transition: 'all var(--transition-normal)',
                }}
                disabled={loading}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: isRtl ? 'auto' : '15px',
                  left: isRtl ? '15px' : 'auto',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  display: 'flex',
                  padding: 0,
                  transition: 'color var(--transition-fast)'
                }}
                disabled={loading}
                onMouseEnter={(e) => e.currentTarget.style.color = '#fff'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn-glow"
            style={{
              width: '100%',
              padding: '15px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '15.5px',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '10px',
              marginTop: '12px',
              height: '50px'
            }}
            disabled={loading}
          >
            {loading ? (
              <span style={{
                width: '20px',
                height: '20px',
                border: '2px solid rgba(255,255,255,0.3)',
                borderTopColor: '#fff',
                borderRadius: '50%',
                animation: 'glow-spin 1s infinite linear',
              }}></span>
            ) : (
              getTranslation(lang, 'login_btn')
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
