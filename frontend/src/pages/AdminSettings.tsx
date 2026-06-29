import React, { useState, useEffect } from 'react';
import { Settings, Server, Key, Eye, EyeOff, CheckCircle, AlertCircle, Download, Upload, Layers, ShieldAlert, Globe, Sliders } from 'lucide-react';
import type { Reseller } from '../types';
import { type Language, getTranslation } from '../translations';
import { getCleanErrorMessage } from '../utils';

interface AdminSettingsProps {
  apiBase: string;
  lang: Language;
  currentUser: Reseller | null;
  onUserUpdate: (user: Reseller) => void;
}

type TabId = 'connection' | 'subscription' | 'environment' | 'profile' | 'backup' | 'rules';

const AdminSettings: React.FC<AdminSettingsProps> = ({ apiBase, lang, currentUser, onUserUpdate }) => {
  const isRtl = lang === 'fa';
  const [activeTab, setActiveTab] = useState<TabId>('connection');
  
  // Settings page states
  const [panelUrl, setPanelUrl] = useState('');
  const [subWebUrl, setSubWebUrl] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [systemName, setSystemName] = useState('ApexPanel');
  const [subDomain, setSubDomain] = useState('');
  const [subClientDomain, setSubClientDomain] = useState('');
  const [subPath, setSubPath] = useState('sub');
  const [showToken, setShowToken] = useState(false);
  
  // New .env settings states
  const [httpPort, setHttpPort] = useState(80);
  const [httpsPort, setHttpsPort] = useState(443);
  const [secretKey, setSecretKey] = useState('');
  const [envDomain, setEnvDomain] = useState('');
  const [certbotEmail, setCertbotEmail] = useState('');
  const [sslCert, setSslCert] = useState('');
  const [sslKey, setSslKey] = useState('');
  const [staging, setStaging] = useState(false);
  const [showSecretKey, setShowSecretKey] = useState(false);
  
  const [profileUsername, setProfileUsername] = useState(currentUser?.username || '');
  const [profilePassword, setProfilePassword] = useState('');
  const [showProfilePassword, setShowProfilePassword] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Reseller Selling Rules States
  const [allowedExpiryDays, setAllowedExpiryDays] = useState<number[]>([30, 60, 90, 180, 0]); // 0 = Custom/Unlimited
  const [allowedTrafficGB, setAllowedTrafficGB] = useState<number[]>([10, 20, 50, 100, 0]); // 0 = Custom/Unlimited
  const [allowedIpLimits, setAllowedIpLimits] = useState<number[]>([1, 2, 3, 5, 0]); // 0 = Unlimited

  useEffect(() => {
    if (currentUser) {
      setProfileUsername(currentUser.username);
    }
  }, [currentUser]);
  
  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Backup & Restore states
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState('');
  const [backupError, setBackupError] = useState('');

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const token = localStorage.getItem('token');
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  // Localized dictionary for tabbed settings
  const getLocalTranslation = (key: string) => {
    const localDict: Record<string, { en: string; fa: string }> = {
      server_settings_card_title: {
        en: "Server Environment Settings (.env)",
        fa: "تنظیمات محیطی سرور (.env)"
      },
      domain_label: {
        en: "Panel Domain Name (DOMAIN)",
        fa: "نام دامنه اصلی پنل (DOMAIN)"
      },
      http_port_label: {
        en: "HTTP Bind Port",
        fa: "پورت اتصال HTTP (HTTP_PORT)"
      },
      https_port_label: {
        en: "HTTPS Bind Port",
        fa: "پورت اتصال HTTPS (HTTPS_PORT)"
      },
      jwt_secret_label: {
        en: "JWT Secret Key (SECRET_KEY)",
        fa: "کلید امنیتی امضای توکن (SECRET_KEY)"
      },
      certbot_email_label: {
        en: "Let's Encrypt Email (CERTBOT_EMAIL)",
        fa: "ایمیل جهت هشدارهای Let's Encrypt"
      },
      ssl_cert_label: {
        en: "Custom SSL Certificate Path (on Host)",
        fa: "مسیر فایل گواهینامه SSL اختصاصی روی سرور (SSL_CERT)"
      },
      ssl_key_label: {
        en: "Custom SSL Private Key Path (on Host)",
        fa: "مسیر کلید خصوصی SSL اختصاصی روی سرور (SSL_KEY)"
      },
      staging_label: {
        en: "Certbot Staging Mode (Dry Run)",
        fa: "حالت آزمایشی (Staging) برای Certbot"
      },
      env_restart_warning: {
        en: "Notice: Modifying HTTP/HTTPS bind ports, main panel domain, or custom certificate paths updates the system configurations, but requires running 'apex restart' via CLI on the server host to apply container adjustments.",
        fa: "توجه: تغییر پورت‌ها، دامنه اصلی یا مسیرهای گواهینامه، فایل پیکربندی را به‌روزرسانی می‌کند؛ اما برای اعمال کامل تغییرات نیاز است دستور `apex restart` را در خط فرمان سرور اجرا نمایید."
      },
      sub_ssl_card_title: {
        en: "Subscription Domain SSL Setup",
        fa: "گواهینامه SSL دامنه ساب‌اسکریپشن"
      },
      connection_setup_title: {
        en: "3x-ui Panel Connection & Brand",
        fa: "اتصال به پنل 3x-ui و عنوان سیستم"
      },
      tab_connection: {
        en: "3x-ui Connection",
        fa: "اتصال به 3x-ui"
      },
      tab_subscription: {
        en: "Subscription Config",
        fa: "پیکربندی ساب‌اسکریپشن"
      },
      tab_environment: {
        en: "Server Environment",
        fa: "تنظیمات محیطی (.env)"
      },
      tab_profile: {
        en: "Security & Profile",
        fa: "امنیت و حساب کاربری"
      },
      tab_backup: {
        en: "Backup & Restore",
        fa: "پشتیبان‌گیری دیتابیس"
      },
      tab_rules: {
        en: "Reseller Rules",
        fa: "قوانین و دسترسی فروش"
      }
    };
    return localDict[key]?.[lang] || key;
  };

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const response = await fetch(`${apiBase}/admin/settings`, { headers });
        if (response.ok) {
          const data = await response.json();
          setPanelUrl(data.panel_url);
          setSubWebUrl(data.subscription_web_url || '');
          setApiToken(data.api_token);
          setSystemName(data.system_name);
          setSubDomain(data.subscription_domain || '');
          setSubClientDomain(data.subscription_client_domain || '');
          setSubPath((data.subscription_path || 'sub').replace(/['"/\\]/g, ''));

          // New env settings
          setHttpPort(data.http_port ?? 80);
          setHttpsPort(data.https_port ?? 443);
          setSecretKey(data.secret_key || '');
          setEnvDomain(data.domain || '');
          setCertbotEmail(data.certbot_email || '');
          setSslCert(data.ssl_cert || '');
          setSslKey(data.ssl_key || '');
          setStaging(!!data.staging);

          // Rules settings (Parse from JSON if exists in DB)
          if(data.allowed_expiry_days) setAllowedExpiryDays(JSON.parse(data.allowed_expiry_days));
          if(data.allowed_traffic_gb) setAllowedTrafficGB(JSON.parse(data.allowed_traffic_gb));
          if(data.allowed_ip_limits) setAllowedIpLimits(JSON.parse(data.allowed_ip_limits));
        }
      } catch (err) {
        console.error('Failed to load settings', err);
      }
    };
    fetchSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSaveSuccess(false);
    setSaveError('');

    try {
      const response = await fetch(`${apiBase}/admin/settings`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          panel_url: panelUrl.trim(),
          api_token: apiToken.trim(),
          system_name: systemName.trim(),
          subscription_domain: subDomain.trim() || null,
          subscription_client_domain: subClientDomain.trim() || null,
          subscription_web_url: subWebUrl.trim() || null,
          subscription_path: subPath.replace(/['"/\\]/g, '').trim() || 'sub',
          subscription_ssl_cert: null,
          subscription_ssl_key: null,
          http_port: Number(httpPort) || 80,
          https_port: Number(httpsPort) || 443,
          secret_key: secretKey.trim(),
          domain: envDomain.trim(),
          certbot_email: certbotEmail.trim(),
          ssl_cert: sslCert.trim(),
          ssl_key: sslKey.trim(),
          staging: !!staging,
          
          // Pack the arrays to JSON strings for backend
          allowed_expiry_days: JSON.stringify(allowedExpiryDays),
          allowed_traffic_gb: JSON.stringify(allowedTrafficGB),
          allowed_ip_limits: JSON.stringify(allowedIpLimits)
        })
      });

      if (!response.ok) {
        throw new Error(getTranslation(lang, 'settings_save_err'));
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setSaveError(err.message || getTranslation(lang, 'settings_save_err'));
    } finally {
      setLoading(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);

    try {
      const response = await fetch(`${apiBase}/admin/settings/test-connection`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          panel_url: panelUrl.trim(),
          api_token: apiToken.trim(),
          system_name: systemName.trim(),
          subscription_domain: subDomain.trim() || null,
          subscription_client_domain: subClientDomain.trim() || null,
          subscription_web_url: subWebUrl.trim() || null,
          subscription_path: subPath.replace(/['"/\\]/g, '').trim() || 'sub',
          subscription_ssl_cert: null,
          subscription_ssl_key: null,
          http_port: Number(httpPort) || 80,
          https_port: Number(httpsPort) || 443,
          secret_key: secretKey.trim(),
          domain: envDomain.trim(),
          certbot_email: certbotEmail.trim(),
          ssl_cert: sslCert.trim(),
          ssl_key: sslKey.trim(),
          staging: !!staging
        })
      });

      const data = await response.json();
      setTestResult({
        success: data.success,
        message: data.message
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        message: 'Could not reach reseller backend server'
      });
    } finally {
      setTesting(false);
    }
  };

  const generateSecretKey = () => {
    const chars = 'abcdef0123456789';
    let result = '';
    for (let i = 0; i < 64; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setSecretKey(result);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileLoading(true);
    setProfileSuccess(false);
    setProfileError('');
    try {
      const response = await fetch(`${apiBase}/admin/profile`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          username: profileUsername.trim() || null,
          password: profilePassword ? profilePassword : null
        })
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || getTranslation(lang, 'profile_update_err'));
      }
      const updatedUser: Reseller = await response.json();
      onUserUpdate(updatedUser);
      setProfileSuccess(true);
      setProfilePassword('');
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (err: any) {
      setProfileError(err.message || getTranslation(lang, 'profile_update_err'));
    } finally {
      setProfileLoading(false);
    }
  };

  const getTestResultMessage = (result: { success: boolean; message: string }) => {
    if (result.success || result.message === 'Connected successfully!') {
      return getTranslation(lang, 'connected_ok');
    }
    if (result.message === 'Failed to connect to 3x-ui panel') {
      return getTranslation(lang, 'connected_err');
    }
    if (result.message === 'Could not reach reseller backend server') {
      return getTranslation(lang, 'backend_unreachable');
    }
    return result.message;
  };

  const handleDownloadBackup = async () => {
    setBackupLoading(true);
    setBackupSuccess('');
    setBackupError('');
    try {
      const response = await fetch(`${apiBase}/admin/backup`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!response.ok) {
        throw new Error(lang === 'fa' ? 'دریافت فایل پشتیبان با خطا مواجه شد.' : 'Failed to download backup file.');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apex_panel_backup_${new Date().toISOString().slice(0, 10)}.db`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setBackupSuccess(lang === 'fa' ? 'فایل پشتیبان با موفقیت دانلود شد.' : 'Backup file downloaded successfully.');
    } catch (err: any) {
      setBackupError(getCleanErrorMessage(err.message, lang));
    } finally {
      setBackupLoading(false);
    }
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmMsg = lang === 'fa' 
      ? 'آیا مطمئن هستید که می‌خواهید این بکاپ را بازیابی کنید؟ تمامی اطلاعات فعلی سیستم بازنویسی خواهند شد.'
      : 'Are you sure you want to restore this backup? All current system settings and data will be overwritten.';
      
    setConfirmModal({
      isOpen: true,
      title: lang === 'fa' ? 'بازیابی فایل پشتیبان' : 'Restore Backup',
      message: confirmMsg,
      onConfirm: () => executeRestore(file)
    });
    
    e.target.value = '';
  };

  const executeRestore = async (file: File) => {
    setBackupLoading(true);
    setBackupSuccess('');
    setBackupError('');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch(`${apiBase}/admin/restore`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || (lang === 'fa' ? 'بازیابی نسخه پشتیبان با خطا مواجه شد.' : 'Failed to restore backup.'));
      }

      setBackupSuccess(lang === 'fa' ? 'دیتابیس با موفقیت بازیابی شد. لطفاً صفحه را رفرش کنید.' : 'Database restored successfully. Please refresh the page.');
    } catch (err: any) {
      setBackupError(getCleanErrorMessage(err.message, lang));
    } finally {
      setBackupLoading(false);
    }
  };

  // Helper function to toggle checkboxes in Arrays
  const toggleArrayItem = (setter: React.Dispatch<React.SetStateAction<number[]>>, currentArray: number[], value: number) => {
    if (currentArray.includes(value)) {
      setter(currentArray.filter(v => v !== value));
    } else {
      setter([...currentArray, value]);
    }
  };

  // Shared alerts for saving settings
  const renderSaveAlerts = () => (
    <>
      {saveSuccess && (
        <div className="glass-panel" style={{
          background: 'rgba(16, 185, 129, 0.08)',
          borderColor: 'rgba(16, 185, 129, 0.2)',
          padding: '12px 15px',
          borderRadius: 'var(--radius-sm)',
          color: 'var(--success)',
          fontSize: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '20px'
        }}>
          <CheckCircle size={18} />
          <span>{getTranslation(lang, 'settings_saved_ok')}</span>
        </div>
      )}

      {saveError && (
        <div className="glass-panel" style={{
          background: 'rgba(244, 63, 94, 0.08)',
          borderColor: 'rgba(244, 63, 94, 0.2)',
          padding: '12px 15px',
          borderRadius: 'var(--radius-sm)',
          color: 'var(--danger)',
          fontSize: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '20px'
        }}>
          <AlertCircle size={18} />
          <span>{saveError}</span>
        </div>
      )}
    </>
  );

  return (
    <div className="animate-slide-up page-container" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      
      {/* Header */}
      <div className="page-header" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '5px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
        <div style={{ width: '100%' }}>
          <h1 style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.5px', margin: 0, textAlign: lang === 'fa' ? 'right' : 'left' }}>{getTranslation(lang, 'settings_title')}</h1>
          <p style={{ color: 'var(--text-secondary)', margin: '5px 0 0 0', textAlign: lang === 'fa' ? 'right' : 'left' }}>{getTranslation(lang, 'system_settings_sub')}</p>
        </div>
      </div>

      {/* Tabbed Layout */}
      <div className="settings-tab-layout">
        
        {/* Left Side Sidebar - Tab Menu */}
        <div className="settings-tab-menu">
          <button 
            type="button" 
            className={`tab-menu-item ${activeTab === 'connection' ? 'active' : ''}`}
            onClick={() => setActiveTab('connection')}
          >
            <Server size={18} />
            <span>{getLocalTranslation('tab_connection')}</span>
          </button>
          
          <button 
            type="button" 
            className={`tab-menu-item ${activeTab === 'subscription' ? 'active' : ''}`}
            onClick={() => setActiveTab('subscription')}
          >
            <Globe size={18} />
            <span>{getLocalTranslation('tab_subscription')}</span>
          </button>
          
          <button 
            type="button" 
            className={`tab-menu-item ${activeTab === 'environment' ? 'active' : ''}`}
            onClick={() => setActiveTab('environment')}
          >
            <Settings size={18} />
            <span>{getLocalTranslation('tab_environment')}</span>
          </button>

          <button 
            type="button" 
            className={`tab-menu-item ${activeTab === 'rules' ? 'active' : ''}`}
            onClick={() => setActiveTab('rules')}
          >
            <Sliders size={18} />
            <span>{getLocalTranslation('tab_rules')}</span>
          </button>
          
          <button 
            type="button" 
            className={`tab-menu-item ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <Key size={18} />
            <span>{getLocalTranslation('tab_profile')}</span>
          </button>
          
          <button 
            type="button" 
            className={`tab-menu-item ${activeTab === 'backup' ? 'active' : ''}`}
            onClick={() => setActiveTab('backup')}
          >
            <Layers size={18} />
            <span>{getLocalTranslation('tab_backup')}</span>
          </button>
        </div>

        {/* Right Side Content - Active Panel */}
        <div className="settings-tab-content glass-panel" style={{ textAlign: lang === 'fa' ? 'right' : 'left' }}>
          
          {/* 1. CONNECTION SETUP TAB */}
          {activeTab === 'connection' && (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid var(--border-glass-bright)', paddingBottom: '15px', margin: '0 0 10px 0' }}>
                <Server size={20} color="var(--accent-primary)" />
                {getLocalTranslation('connection_setup_title')}
              </h2>
              
              {renderSaveAlerts()}

              {/* Panel URL */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '10px', textAlign: isRtl ? 'right' : 'left' }}>
                  {getTranslation(lang, 'panel_url_label')}
                </label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: isRtl ? 'auto' : '15px', right: isRtl ? '15px' : 'auto', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex', pointerEvents: 'none' }}>
                    <Server size={18} />
                  </span>
                  <input
                    type="url"
                    value={panelUrl}
                    onChange={(e) => setPanelUrl(e.target.value)}
                    placeholder="https://your-xui-server.com:2053"
                    required
                    style={{
                      width: '100%',
                      padding: isRtl ? '14px 44px 14px 15px' : '14px 15px 14px 44px',
                      background: 'rgba(5, 6, 12, 0.65)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '8px', textAlign: isRtl ? 'right' : 'left', lineHeight: '1.5' }}>
                  {getTranslation(lang, 'panel_url_hint')}
                </span>
              </div>

              {/* API Bearer Token */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '10px', textAlign: isRtl ? 'right' : 'left' }}>
                  {getTranslation(lang, 'api_token_label')}
                </label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: isRtl ? 'auto' : '15px', right: isRtl ? '15px' : 'auto', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex', pointerEvents: 'none' }}>
                    <Key size={18} />
                  </span>
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                    placeholder={getTranslation(lang, 'api_token_label')}
                    required
                    style={{
                      width: '100%',
                      padding: '14px 44px 14px 44px', 
                      background: 'rgba(5, 6, 12, 0.65)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr',
                      fontFamily: showToken ? 'JetBrains Mono' : 'inherit'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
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
                      transition: 'color var(--transition-fast)'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.color = '#fff'}
                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                  >
                    {showToken ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '8px', textAlign: isRtl ? 'right' : 'left', lineHeight: '1.5' }}>
                  {getTranslation(lang, 'api_token_hint')}
                </span>
              </div>

              {/* System Brand Name */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getTranslation(lang, 'brand_label')}
                </label>
                <input
                  type="text"
                  value={systemName}
                  onChange={(e) => setSystemName(e.target.value)}
                  placeholder="ApexPanel"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: lang === 'fa' ? 'right' : 'left'
                  }}
                />
              </div>

              {/* Test Connection and Submit Buttons */}
              {testResult && (
                <div className="glass-panel" style={{
                  background: testResult.success ? 'rgba(16, 185, 129, 0.06)' : 'rgba(244, 63, 94, 0.06)',
                  borderColor: testResult.success ? 'rgba(16, 185, 129, 0.2)' : 'rgba(244, 63, 94, 0.2)',
                  padding: '15px',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '14px',
                  color: testResult.success ? 'var(--success)' : 'var(--danger)',
                  justifyContent: 'flex-start'
                }}>
                  {testResult.success ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
                  <span>{getTestResultMessage(testResult)}</span>
                </div>
              )}

              <div className="settings-buttons" style={{ marginTop: '15px' }}>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testing || !panelUrl || !apiToken}
                  style={{
                    flexGrow: 1,
                    padding: '14px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid var(--border-glass)',
                    color: '#fff',
                    borderRadius: 'var(--radius-sm)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'background var(--transition-fast)'
                  }}
                  onMouseEnter={(e) => { if (!testing) e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'; }}
                >
                  {testing ? getTranslation(lang, 'testing_connection') : getTranslation(lang, 'test_connection_btn')}
                </button>

                <button
                  type="submit"
                  className="btn-glow"
                  disabled={loading}
                  style={{
                    flexGrow: 2,
                    padding: '14px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '15px'
                  }}
                >
                  {loading ? getTranslation(lang, 'saving_settings') : getTranslation(lang, 'save_settings_btn')}
                </button>
              </div>
            </form>
          )}

          {/* 2. SUBSCRIPTION TAB */}
          {activeTab === 'subscription' && (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid var(--border-glass-bright)', paddingBottom: '15px', margin: '0 0 10px 0' }}>
                <Globe size={20} color="var(--accent-primary)" />
                {getLocalTranslation('tab_subscription')}
              </h2>
              
              {renderSaveAlerts()}

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {lang === 'fa' ? 'پورت/آدرس پایه مجزا ساب‌اسکریپشن' : 'Subscription Base URL Override'}
                </label>
                <input
                  type="text"
                  value={subWebUrl}
                  onChange={(e) => setSubWebUrl(e.target.value)}
                  placeholder="https://sub.domain.com:2096"
                  required
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: 'left',
                    direction: 'ltr'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginTop: '6px', textAlign: lang === 'fa' ? 'right' : 'left', lineHeight: 1.4 }}>
                  {getTranslation(lang, 'sub_override_hint')}
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getTranslation(lang, 'sub_path_label')}
                </label>
                <input
                  type="text"
                  value={subPath}
                  onChange={(e) => setSubPath(e.target.value.replace(/['"/\\]/g, ''))}
                  placeholder="sub"
                  required
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: 'left',
                    direction: 'ltr'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginTop: '6px', textAlign: lang === 'fa' ? 'right' : 'left', lineHeight: 1.4 }}>
                  {getTranslation(lang, 'sub_path_hint')}
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getTranslation(lang, 'sub_domain_label')}
                </label>
                <input
                  type="text"
                  value={subDomain}
                  onChange={(e) => setSubDomain(e.target.value)}
                  placeholder="cdn.yourdomain.com"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: 'left',
                    direction: 'ltr'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginTop: '6px', textAlign: lang === 'fa' ? 'right' : 'left', lineHeight: 1.4 }}>
                  {getTranslation(lang, 'sub_domain_hint')}
                </span>
              </div>

              <div className="glass-panel" style={{
                padding: '20px',
                border: '1px solid var(--border-glass)',
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(255, 255, 255, 0.02)',
                display: 'flex',
                flexDirection: 'column',
                gap: '15px'
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: '6px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                    <Globe size={16} color="var(--accent-primary)" />
                    {lang === 'fa' ? 'استفاده از دامنه اختصاصی برای لینک‌های اشتراک' : 'Use a Dedicated Subdomain for Subscription Links'}
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, textAlign: lang === 'fa' ? 'right' : 'left', lineHeight: 1.4 }}>
                    {lang === 'fa' 
                      ? 'اگر می‌خواهید لینک‌های دانلود ساب‌اسکریپشن کاربران روی یک ساب‌دامین اختصاصی مجزا از پنل مدیریت (مثلاً sub.example.com) اجرا شود، آن را در فیلد زیر وارد کنید. توجه داشته باشید که اسکریپت نصب و مدیریت سرور، فرآیند صدور و تمدید خودکار SSL را برای این دامنه انجام می‌دهد.' 
                      : 'If you want subscription links to be downloaded via a dedicated subdomain separate from the main dashboard (e.g. sub.example.com), enter it below. The installation script and CLI manager will automatically handle SSL registration and renewal.'}
                  </p>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                    {getTranslation(lang, 'sub_client_domain_label')}
                  </label>
                  <input
                    type="text"
                    value={subClientDomain}
                    onChange={(e) => setSubClientDomain(e.target.value)}
                    placeholder="sub.example.com"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(9, 10, 16, 0.5)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                  <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginTop: '6px', textAlign: lang === 'fa' ? 'right' : 'left', lineHeight: 1.4 }}>
                    {getTranslation(lang, 'sub_client_domain_hint')}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="btn-glow"
                  disabled={loading}
                  style={{
                    padding: '14px 40px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '15px',
                    width: '100%'
                  }}
                >
                  {loading ? getTranslation(lang, 'saving_settings') : getTranslation(lang, 'save_settings_btn')}
                </button>
              </div>
            </form>
          )}

          {/* 3. SERVER ENVIRONMENT TAB */}
          {activeTab === 'environment' && (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid var(--border-glass-bright)', paddingBottom: '15px', margin: '0 0 10px 0' }}>
                <Settings size={20} color="var(--accent-primary)" />
                {getLocalTranslation('server_settings_card_title')}
              </h2>
              
              {renderSaveAlerts()}

              <div className="glass-panel" style={{
                background: 'rgba(234, 179, 8, 0.05)',
                borderColor: 'rgba(234, 179, 8, 0.2)',
                padding: '15px',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                alignItems: 'start',
                gap: '10px',
                fontSize: '13px',
                color: 'var(--accent-secondary)'
              }}>
                <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span style={{ lineHeight: 1.5 }}>{getLocalTranslation('env_restart_warning')}</span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getLocalTranslation('domain_label')}
                </label>
                <input
                  type="text"
                  value={envDomain}
                  onChange={(e) => setEnvDomain(e.target.value)}
                  placeholder="panel.yourdomain.com"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: 'left',
                    direction: 'ltr'
                  }}
                />
              </div>

              <div className="settings-grid">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                    {getLocalTranslation('http_port_label')}
                  </label>
                  <input
                    type="number"
                    value={httpPort}
                    onChange={(e) => setHttpPort(Number(e.target.value))}
                    placeholder="80"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(9, 10, 16, 0.5)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                    {getLocalTranslation('https_port_label')}
                  </label>
                  <input
                    type="number"
                    value={httpsPort}
                    onChange={(e) => setHttpsPort(Number(e.target.value))}
                    placeholder="443"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(9, 10, 16, 0.5)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', margin: 0 }}>
                    {getLocalTranslation('jwt_secret_label')}
                  </label>
                  <button
                    type="button"
                    onClick={generateSecretKey}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent-secondary)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    {isRtl ? 'تولید کلید تصادفی' : 'Generate Key'}
                  </button>
                </div>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '15px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex', pointerEvents: 'none' }}>
                    <Key size={18} />
                  </span>
                  <input
                    type={showSecretKey ? 'text' : 'password'}
                    value={secretKey}
                    onChange={(e) => setSecretKey(e.target.value)}
                    placeholder="Super-secret-apex-panel-token-key"
                    required
                    style={{
                      width: '100%',
                      padding: '12px 44px 12px 44px',
                      background: 'rgba(5, 6, 12, 0.65)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '14px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr',
                      fontFamily: showSecretKey ? 'JetBrains Mono' : 'inherit'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecretKey(!showSecretKey)}
                    style={{
                      position: 'absolute',
                      right: '15px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      display: 'flex',
                      transition: 'color var(--transition-fast)'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.color = '#fff'}
                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                  >
                    {showSecretKey ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-glass-bright)', paddingTop: '20px', marginTop: '10px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getLocalTranslation('certbot_email_label')}
                </label>
                <input
                  type="email"
                  value={certbotEmail}
                  onChange={(e) => setCertbotEmail(e.target.value)}
                  placeholder="admin@example.com"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: 'left',
                    direction: 'ltr'
                  }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px' }}>
                <input
                  type="checkbox"
                  id="certbot-staging"
                  checked={staging}
                  onChange={(e) => setStaging(e.target.checked)}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <label htmlFor="certbot-staging" style={{ fontSize: '13.5px', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
                  {getLocalTranslation('staging_label')}
                </label>
              </div>

              <div style={{ borderTop: '1px solid var(--border-glass-bright)', paddingTop: '20px', marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                    {getLocalTranslation('ssl_cert_label')}
                  </label>
                  <input
                    type="text"
                    value={sslCert}
                    onChange={(e) => setSslCert(e.target.value)}
                    placeholder="/home/certs/cert.pem"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(9, 10, 16, 0.5)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                    {getLocalTranslation('ssl_key_label')}
                  </label>
                  <input
                    type="text"
                    value={sslKey}
                    onChange={(e) => setSslKey(e.target.value)}
                    placeholder="/home/certs/key.pem"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(9, 10, 16, 0.5)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="btn-glow"
                  disabled={loading}
                  style={{
                    padding: '14px 40px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '15px',
                    width: '100%'
                  }}
                >
                  {loading ? getTranslation(lang, 'saving_settings') : getTranslation(lang, 'save_settings_btn')}
                </button>
              </div>
            </form>
          )}

          {/* 4. NEW: RESELLER RULES TAB */}
          {activeTab === 'rules' && (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid var(--border-glass-bright)', paddingBottom: '15px', margin: '0 0 10px 0' }}>
                <Sliders size={20} color="var(--accent-primary)" />
                {getLocalTranslation('tab_rules')}
              </h2>
              
              {renderSaveAlerts()}

              <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {lang === 'fa' 
                  ? 'از این بخش می‌توانید تعیین کنید نمایندگان شما هنگام ساخت کانفیگ به چه گزینه‌هایی برای روزها، حجم‌ها و اتصال همزمان دسترسی داشته باشند. تیک هر گزینه‌ای را بردارید، از پنل نمایندگان حذف خواهد شد.'
                  : 'Define the allowed preset options available to your resellers during client creation. Unchecked options will be hidden from their dashboard.'}
              </p>

              {/* 1. Expiry Days Restrictions */}
              <div className="glass-panel" style={{ padding: '20px', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', background: 'rgba(255, 255, 255, 0.02)' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#fff', marginBottom: '15px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {lang === 'fa' ? 'مدت زمان (روز)' : 'Allowed Durations (Days)'}
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px' }}>
                  {[1, 3, 7, 15, 30, 60, 90, 180, 365, 0].map(val => (
                    <label key={`days-${val}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={allowedExpiryDays.includes(val)} 
                        onChange={() => toggleArrayItem(setAllowedExpiryDays, allowedExpiryDays, val)}
                        style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }} 
                      />
                      <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                        {val === 0 ? (lang === 'fa' ? 'نامحدود / دلخواه' : 'Unlimited / Custom') : `${val} ${lang === 'fa' ? 'روزه' : 'Days'}`}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* 2. Traffic Quota Restrictions */}
              <div className="glass-panel" style={{ padding: '20px', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', background: 'rgba(255, 255, 255, 0.02)' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#fff', marginBottom: '15px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {lang === 'fa' ? 'حجم ترافیک (گیگابایت)' : 'Allowed Traffic (GB)'}
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px' }}>
                  {[1, 5, 10, 20, 30, 50, 100, 200, 500, 0].map(val => (
                    <label key={`gb-${val}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={allowedTrafficGB.includes(val)} 
                        onChange={() => toggleArrayItem(setAllowedTrafficGB, allowedTrafficGB, val)}
                        style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }} 
                      />
                      <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                        {val === 0 ? (lang === 'fa' ? 'نامحدود / دلخواه' : 'Unlimited / Custom') : `${val} GB`}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* 3. IP Limits Restrictions */}
              <div className="glass-panel" style={{ padding: '20px', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', background: 'rgba(255, 255, 255, 0.02)' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#fff', marginBottom: '15px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {lang === 'fa' ? 'کاربر همزمان (IP Limit)' : 'Concurrent Connections (IPs)'}
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px' }}>
                  {[1, 2, 3, 4, 5, 10, 0].map(val => (
                    <label key={`ip-${val}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={allowedIpLimits.includes(val)} 
                        onChange={() => toggleArrayItem(setAllowedIpLimits, allowedIpLimits, val)}
                        style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }} 
                      />
                      <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                        {val === 0 ? (lang === 'fa' ? 'نامحدود' : 'Unlimited') : `${val} ${lang === 'fa' ? 'کاربر' : 'Users'}`}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="btn-glow"
                  disabled={loading}
                  style={{
                    padding: '14px 40px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '15px',
                    width: '100%'
                  }}
                >
                  {loading ? getTranslation(lang, 'saving_settings') : getTranslation(lang, 'save_settings_btn')}
                </button>
              </div>
            </form>
          )}

          {/* 5. ADMIN SECURITY & PROFILE TAB */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid var(--border-glass-bright)', paddingBottom: '15px', margin: '0 0 10px 0' }}>
                <Key size={20} color="var(--accent-primary)" />
                {getTranslation(lang, 'account_settings')}
              </h2>

              {profileSuccess && (
                <div className="glass-panel" style={{
                  background: 'rgba(16, 185, 129, 0.08)',
                  borderColor: 'rgba(16, 185, 129, 0.2)',
                  padding: '12px 15px',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--success)',
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '10px'
                }}>
                  <CheckCircle size={18} />
                  <span>{getTranslation(lang, 'profile_updated')}</span>
                </div>
              )}

              {profileError && (
                <div className="glass-panel" style={{
                  background: 'rgba(244, 63, 94, 0.08)',
                  borderColor: 'rgba(244, 63, 94, 0.2)',
                  padding: '12px 15px',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--danger)',
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '10px'
                }}>
                  <AlertCircle size={18} />
                  <span>{profileError}</span>
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getTranslation(lang, 'username_field')}
                </label>
                <input
                  type="text"
                  required
                  value={profileUsername}
                  onChange={(e) => setProfileUsername(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(9, 10, 16, 0.5)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    fontSize: '15px',
                    outline: 'none',
                    textAlign: 'left',
                    direction: 'ltr'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                  {getTranslation(lang, 'password_label')}
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showProfilePassword ? 'text' : 'password'}
                    value={profilePassword}
                    onChange={(e) => setProfilePassword(e.target.value)}
                    placeholder={getTranslation(lang, 'password_hint')}
                    style={{
                      width: '100%',
                      padding: lang === 'fa' ? '12px 14px 12px 42px' : '12px 42px 12px 14px',
                      background: 'rgba(9, 10, 16, 0.5)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '15px',
                      outline: 'none',
                      textAlign: 'left',
                      direction: 'ltr'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowProfilePassword(!showProfilePassword)}
                    style={{
                      position: 'absolute',
                      right: lang === 'fa' ? 'auto' : '14px',
                      left: lang === 'fa' ? '14px' : 'auto',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                  >
                    {showProfilePassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="btn-glow"
                  disabled={profileLoading}
                  style={{
                    padding: '14px 40px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '15px',
                    width: '100%'
                  }}
                >
                  {profileLoading ? getTranslation(lang, 'saving_settings') : getTranslation(lang, 'save_profile')}
                </button>
              </div>
            </form>
          )}

          {/* 6. DATABASE BACKUP & RESTORE TAB */}
          {activeTab === 'backup' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', borderBottom: '1px solid var(--border-glass-bright)', paddingBottom: '15px', margin: '0 0 10px 0' }}>
                <Layers size={20} color="var(--accent-primary)" />
                {lang === 'fa' ? 'پشتیبان‌گیری و بازیابی دیتابیس' : 'Database Backup & Restore'}
              </h2>

              <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {lang === 'fa' 
                  ? 'از این بخش می‌توانید یک نسخه پشتیبان کامل از تمامی اطلاعات دیتابیس شامل تنظیمات سوپرادمین، کل نمایندگان فروش و اطلاعات کانفیگ‌های کاربران تهیه کنید یا یک فایل بکاپ قبلی را بازیابی کنید.'
                  : 'From this section, you can download a complete backup of all database records (including SuperAdmin configs, resellers, and client metadata) or restore an existing backup.'}
              </p>

              {backupSuccess && (
                <div className="glass-panel" style={{
                  background: 'rgba(16, 185, 129, 0.08)',
                  borderColor: 'rgba(16, 185, 129, 0.2)',
                  padding: '12px 15px',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--success)',
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <CheckCircle size={18} />
                  <span>{backupSuccess}</span>
                </div>
              )}

              {backupError && (
                <div className="glass-panel" style={{
                  background: 'rgba(244, 63, 94, 0.08)',
                  borderColor: 'rgba(244, 63, 94, 0.2)',
                  padding: '12px 15px',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--danger)',
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <AlertCircle size={18} />
                  <span>{backupError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', flexDirection: 'column', marginTop: '10px' }}>
                <button
                  onClick={handleDownloadBackup}
                  disabled={backupLoading}
                  className="btn-glow"
                  style={{
                    padding: '12px 24px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    width: '100%'
                  }}
                >
                  <Download size={16} className={backupLoading ? "animate-spin" : ""} style={{ animation: backupLoading ? 'glow-spin 1s infinite linear' : 'none' }} />
                  {lang === 'fa' ? 'دانلود فایل پشتیبان (بکاپ)' : 'Download Backup File'}
                </button>

                <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
                  <label
                    htmlFor="restore-file-input"
                    className="btn-secondary"
                    style={{
                      padding: '12px 24px',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      margin: 0,
                      width: '100%'
                    }}
                  >
                    <Upload size={16} />
                    {lang === 'fa' ? 'بارگذاری و بازیابی بکاپ' : 'Upload & Restore Backup'}
                  </label>
                  <input
                    type="file"
                    id="restore-file-input"
                    accept=".db"
                    onChange={handleRestoreBackup}
                    disabled={backupLoading}
                    style={{ display: 'none' }}
                  />
                </div>
              </div>
            </div>
          )}

        </div>

      </div>

      {confirmModal.isOpen && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content glass-panel" style={{ padding: '25px', maxWidth: '450px' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '15px', color: '#fff' }}>
              {confirmModal.title}
            </h3>
            <p style={{ fontSize: '14.5px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '25px' }}>
              {confirmModal.message}
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                className="btn-secondary"
                style={{ padding: '8px 16px', fontSize: '14px' }}
              >
                {getTranslation(lang, 'cancel')}
              </button>
              <button
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal(prev => ({ ...prev, isOpen: false }));
                }}
                className="btn-glow"
                style={{ padding: '8px 16px', fontSize: '14px', background: 'var(--danger)', boxShadow: '0 0 15px rgba(244, 63, 94, 0.3)' }}
              >
                {getTranslation(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default AdminSettings;
