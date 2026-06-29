import React, { useState, useEffect } from 'react';
import { 
  Users, Layers, Activity, Wifi, WifiOff, Trash2, Edit, 
  ShieldAlert, Megaphone, UserPlus, X, Lock, Check, AlertTriangle,
  Search, RefreshCw
} from 'lucide-react';
import type { Reseller, SuperAdminStats, NewsItem, Inbound, ClientConfig } from '../types';
import { formatBytes, formatDate, formatTimestamp, getCleanErrorMessage } from '../utils';
import { type Language, getTranslation } from '../translations';

interface AdminDashboardProps {
  apiBase: string;
  onLogout: () => void;
  lang: Language;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({ apiBase, onLogout, lang }) => {
  const [stats, setStats] = useState<SuperAdminStats | null>(null);
  const [onlineHistory, setOnlineHistory] = useState<number[]>([]);
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [inbounds, setInbounds] = useState<Inbound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Admin client actions state
  const [activeTab, setActiveTab] = useState<'resellers' | 'clients'>('resellers');
  const [clients, setClients] = useState<ClientConfig[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [clientIps, setClientIps] = useState<string[]>([]);
  const [loadingIps, setLoadingIps] = useState(false);
  const [clearingIps, setClearingIps] = useState(false);
  const [isIpModalOpen, setIsIpModalOpen] = useState(false);
  const [ipModalClientEmail, setIpModalClientEmail] = useState<string>('');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedReseller, setSelectedReseller] = useState<Reseller | null>(null);
  const [newsMsg, setNewsMsg] = useState('');
  const [modalError, setModalError] = useState('');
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
  
  // Form fields for Create/Edit
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [trafficLimitGB, setTrafficLimitGB] = useState<number | string>(''); // Limit in GB
  const [clientLimit, setClientLimit] = useState<number | string>('');
  const [expiryDays, setExpiryDays] = useState<number>(30);
  const [customExpiryDays, setCustomExpiryDays] = useState<string>('');
  const [customExpiryDate, setCustomExpiryDate] = useState<string>('');
  const [selectedInbounds, setSelectedInbounds] = useState<number[]>([]);
  const [isActive, setIsActive] = useState(true);

  const token = localStorage.getItem('token');
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  const fetchClients = async () => {
    try {
      const response = await fetch(`${apiBase}/admin/clients`, { headers });
      if (response.ok) {
        const data = await response.json();
        setClients(data);
      }
    } catch (err) {
      console.error("Failed to fetch admin clients", err);
    }
  };

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [statsRes, resellersRes, newsRes, inboundsRes] = await Promise.all([
        fetch(`${apiBase}/admin/stats`, { headers }),
        fetch(`${apiBase}/admin/resellers`, { headers }),
        fetch(`${apiBase}/admin/news`, { headers }),
        fetch(`${apiBase}/admin/inbounds`, { headers })
      ]);

      if (!statsRes.ok || !resellersRes.ok || !newsRes.ok || !inboundsRes.ok) {
        throw new Error('Failed to fetch data from backend');
      }

      const statsData = await statsRes.json();
      const resellersData = await resellersRes.json();
      const newsData = await newsRes.json();
      const inboundsData = await inboundsRes.json();

      setStats(statsData);
      
      const currentOnlines = statsData.total_onlines || 0;
      setOnlineHistory(prev => {
        if (prev.length === 0) {
          return Array(15).fill(currentOnlines);
        } else {
          const next = [...prev, currentOnlines];
          if (next.length > 15) {
            next.shift();
          }
          return next;
        }
      });

      setResellers(resellersData);
      setNews(newsData);
      setInbounds(inboundsData);
      setError('');
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message || 'Failed to load panel data', lang));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    fetchClients();

    // Auto-refresh stats silently every 10 seconds to update online status
    const interval = setInterval(() => {
      fetchData(true);
      fetchClients();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  const fetchClientIps = async (email: string) => {
    setLoadingIps(true);
    setClientIps([]);
    try {
      const response = await fetch(`${apiBase}/admin/clients/${email}/ips`, { headers });
      if (response.ok) {
        const data = await response.json();
        setClientIps(data);
      }
    } catch (err) {
      console.error("Failed to fetch admin active client IPs", err);
    } finally {
      setLoadingIps(false);
    }
  };

  const handleClearClientIps = async (email: string) => {
    setClearingIps(true);
    try {
      const response = await fetch(`${apiBase}/admin/clients/${email}/clear-ips`, {
        method: 'POST',
        headers
      });
      if (response.ok) {
        await fetchClientIps(email);
      }
    } catch (err) {
      console.error("Failed to clear client IPs", err);
    } finally {
      setClearingIps(false);
    }
  };

  const handleRetrySync = async (email: string) => {
    try {
      const response = await fetch(`${apiBase}/admin/clients/${email}/retry-sync`, {
        method: 'POST',
        headers
      });
      if (response.ok) {
        // Silently reload clients
        fetchClients();
      }
    } catch (err) {
      console.error("Failed to retry client sync", err);
    }
  };

  const openIpModal = (email: string) => {
    setIpModalClientEmail(email);
    setIsIpModalOpen(true);
    fetchClientIps(email);
  };

  const handleDeleteClient = (email: string) => {
    setConfirmModal({
      isOpen: true,
      title: getTranslation(lang, 'delete_client_title'),
      message: getTranslation(lang, 'delete_client_msg', { email }),
      onConfirm: () => executeDeleteClient(email)
    });
  };

  const executeDeleteClient = async (email: string) => {
    try {
      const response = await fetch(`${apiBase}/admin/clients/${email}`, {
        method: 'DELETE',
        headers
      });
      if (response.ok) {
        fetchClients();
        fetchData();
      }
    } catch (err) {
      console.error("Failed to delete client", err);
    }
  };

  const handleResetClientTraffic = (email: string) => {
    setConfirmModal({
      isOpen: true,
      title: getTranslation(lang, 'reset_traffic_title'),
      message: getTranslation(lang, 'reset_traffic_msg', { email }),
      onConfirm: () => executeResetClientTraffic(email)
    });
  };

  const executeResetClientTraffic = async (email: string) => {
    try {
      const response = await fetch(`${apiBase}/admin/clients/${email}/reset`, {
        method: 'POST',
        headers
      });
      if (response.ok) {
        fetchClients();
      }
    } catch (err) {
      console.error("Failed to reset client traffic", err);
    }
  };

  const filteredClients = clients.filter(c => {
    const matchesSearch = c.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ((c as any).reseller_username || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSearch;
  });

  const handleCreateReseller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setModalError(getTranslation(lang, 'username_password_required'));
      return;
    }

    let expiryDateStr: string | null = null;
    if (expiryDays === -2) {
      if (!customExpiryDate) {
        setModalError(getTranslation(lang, 'custom_exp_date_required'));
        return;
      }
      expiryDateStr = new Date(customExpiryDate).toISOString();
    } else if (expiryDays === -3) {
      if (!customExpiryDays || isNaN(Number(customExpiryDays)) || Number(customExpiryDays) <= 0) {
        setModalError(getTranslation(lang, 'custom_exp_days_required'));
        return;
      }
      expiryDateStr = new Date(Date.now() + Number(customExpiryDays) * 24 * 60 * 60 * 1000).toISOString();
    } else if (expiryDays > 0) {
      expiryDateStr = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
    } else if (expiryDays === -1) {
      expiryDateStr = null;
    }

    try {
      const trafficBytes = trafficLimitGB !== '' && Number(trafficLimitGB) > 0 ? Number(trafficLimitGB) * 1024 * 1024 * 1024 : 0;
      const payload = {
        username,
        password,
        is_active: isActive,
        traffic_limit: trafficBytes,
        client_limit: clientLimit !== '' ? Number(clientLimit) : 0,
        expiry_date: expiryDateStr,
        inbound_ids: selectedInbounds.join(',')
      };

      const response = await fetch(`${apiBase}/admin/resellers`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to create reseller');
      }

      setIsAddModalOpen(false);
      resetForm();
      fetchData();
    } catch (err: any) {
      setModalError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleUpdateReseller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReseller) return;

    let expiryDateStr: string | null = null;
    if (expiryDays === -2) {
      if (!customExpiryDate) {
        setModalError(getTranslation(lang, 'custom_exp_date_required'));
        return;
      }
      expiryDateStr = new Date(customExpiryDate).toISOString();
    } else if (expiryDays === -3) {
      if (!customExpiryDays || isNaN(Number(customExpiryDays)) || Number(customExpiryDays) <= 0) {
        setModalError(getTranslation(lang, 'custom_exp_days_required'));
        return;
      }
      expiryDateStr = new Date(Date.now() + Number(customExpiryDays) * 24 * 60 * 60 * 1000).toISOString();
    } else if (expiryDays > 0) {
      expiryDateStr = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
    } else if (expiryDays === -1) {
      expiryDateStr = null;
    } else if (expiryDays === 0) {
      expiryDateStr = selectedReseller.expiry_date;
    }

    try {
      const trafficBytes = trafficLimitGB !== '' && Number(trafficLimitGB) > 0 ? Number(trafficLimitGB) * 1024 * 1024 * 1024 : 0;
      const payload: any = {
        is_active: isActive,
        traffic_limit: trafficBytes,
        client_limit: clientLimit !== '' ? Number(clientLimit) : 0,
        expiry_date: expiryDateStr,
        inbound_ids: selectedInbounds.join(',')
      };

      if (password) {
        payload.password = password;
      }

      const response = await fetch(`${apiBase}/admin/resellers/${selectedReseller.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to update reseller');
      }

      setIsEditModalOpen(false);
      resetForm();
      fetchData();
    } catch (err: any) {
      setModalError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleDeleteReseller = (id: number, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: getTranslation(lang, 'delete_reseller_title'),
      message: getTranslation(lang, 'delete_reseller_msg', { username: name }),
      onConfirm: () => executeDeleteReseller(id)
    });
  };

  const executeDeleteReseller = async (id: number) => {
    try {
      const response = await fetch(`${apiBase}/admin/resellers/${id}`, {
        method: 'DELETE',
        headers
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to delete reseller');
      }

      fetchData();
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handlePostNews = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsMsg.trim()) return;

    try {
      const response = await fetch(`${apiBase}/admin/news`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: newsMsg })
      });

      if (!response.ok) {
        throw new Error('Failed to post news');
      }

      setNewsMsg('');
      fetchData();
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleDeleteNews = async (id: number) => {
    try {
      const response = await fetch(`${apiBase}/admin/news/${id}`, {
        method: 'DELETE',
        headers
      });

      if (!response.ok) {
        throw new Error('Failed to delete news');
      }

      fetchData();
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message, lang));
    }
  };

  const openEditModal = (r: Reseller) => {
    setSelectedReseller(r);
    setUsername(r.username);
    setPassword('');
    setTrafficLimitGB(r.traffic_limit > 0 ? r.traffic_limit / (1024 * 1024 * 1024) : '');
    setClientLimit(r.client_limit > 0 ? r.client_limit : '');
    if (r.expiry_date) {
      setExpiryDays(-2); // Custom date option
      const localDate = new Date(r.expiry_date);
      const offset = localDate.getTimezoneOffset();
      const localISO = new Date(localDate.getTime() - offset * 60 * 1000).toISOString().substring(0, 16);
      setCustomExpiryDate(localISO);
    } else {
      setExpiryDays(-1); // Permanent/never expires
      setCustomExpiryDate('');
    }
    setCustomExpiryDays('');
    setSelectedInbounds(r.inbound_ids ? r.inbound_ids.split(',').map(Number) : []);
    setIsActive(r.is_active);
    setIsEditModalOpen(true);
  };

  const toggleInboundSelection = (id: number) => {
    setSelectedInbounds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const resetForm = () => {
    setUsername('');
    setPassword('');
    setTrafficLimitGB('');
    setClientLimit('');
    setExpiryDays(30);
    setCustomExpiryDays('');
    setCustomExpiryDate('');
    setSelectedInbounds([]);
    setIsActive(true);
    setSelectedReseller(null);
    setModalError('');
  };

  const getExpiryDaysText = (dateStr: string | null) => {
    if (!dateStr) return getTranslation(lang, 'permanent');
    const exp = new Date(dateStr);
    const now = new Date();
    const diff = exp.getTime() - now.getTime();
    if (diff <= 0) return getTranslation(lang, 'expired');
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    if (days === 1) return getTranslation(lang, 'expires_tomorrow');
    return getTranslation(lang, 'expires_in_days', { days });
  };

  if (loading && resellers.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
        <div style={{ width: '40px', height: '40px', border: '3px solid rgba(99, 102, 241, 0.2)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%', animation: 'shimmer 1s infinite linear' }}></div>
      </div>
    );
  }

  return (
    <div className="page-container">
      
      {/* Top Bar */}
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.5px' }}>{getTranslation(lang, 'owner_dashboard')}</h1>
          <p style={{ color: 'var(--text-secondary)' }}>{getTranslation(lang, 'admin_sub')}</p>
        </div>
        <button 
          onClick={onLogout}
          style={{
            background: 'rgba(244, 63, 94, 0.1)',
            border: '1px solid rgba(244, 63, 94, 0.2)',
            color: 'var(--danger)',
            padding: '10px 20px',
            borderRadius: 'var(--radius-sm)',
            cursor: 'pointer',
            fontWeight: 500,
            transition: 'background var(--transition-fast)'
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(244, 63, 94, 0.2)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(244, 63, 94, 0.1)'}
        >
          {getTranslation(lang, 'sign_out')}
        </button>
      </div>

      {error && (
        <div className="glass-panel" style={{ padding: '15px', borderColor: 'var(--danger)', background: 'rgba(244, 63, 94, 0.08)', color: 'var(--danger)', marginBottom: '30px', display: 'flex', gap: '10px', alignItems: 'center' }}>
          <ShieldAlert />
          <span>{error}</span>
        </div>
      )}
      {/* Stats Grid */}
      <div className="stats-grid">
        
        {/* Panel connection status */}
        <div className="glass-panel hover-glow-card animate-slide-up stagger-1" style={{ padding: '25px', display: 'flex', flexDirection: 'column', gap: '15px', position: 'relative', overflow: 'hidden', textAlign: lang === 'fa' ? 'right' : 'left' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>
                {getTranslation(lang, 'server_sync_status')}
              </span>
              <h2 style={{ fontSize: '22px', fontWeight: 700, marginTop: '5px', letterSpacing: '-0.5px' }}>
                {stats?.panel_connected ? getTranslation(lang, 'synchronized') : getTranslation(lang, 'sync_error')}
              </h2>
            </div>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: stats?.panel_connected ? 'rgba(16, 185, 129, 0.12)' : 'rgba(244, 63, 94, 0.12)',
              border: stats?.panel_connected ? '1px solid rgba(16, 185, 129, 0.2)' : '1px solid rgba(244, 63, 94, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: stats?.panel_connected ? '0 0 15px rgba(16, 185, 129, 0.15)' : '0 0 15px rgba(244, 63, 94, 0.15)'
            }}>
              {stats?.panel_connected ? <Wifi size={22} color="var(--success)" /> : <WifiOff size={22} color="var(--danger)" />}
            </div>
          </div>
          <div style={{ marginTop: 'auto' }}>
            <span style={{ fontSize: '12.5px', fontWeight: 500, color: stats?.panel_connected ? 'var(--success)' : 'var(--danger)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className={`glow-dot ${stats?.panel_connected ? 'glow-dot-online' : 'glow-dot-offline'}`} style={{ width: '8px', height: '8px' }}></span>
              {stats?.panel_connected ? getTranslation(lang, 'xui_online') : getTranslation(lang, 'configure_xui_hint')}
            </span>
          </div>
        </div>

        {/* Total Resellers */}
        <div className="glass-panel hover-glow-card animate-slide-up stagger-2" style={{ padding: '25px', display: 'flex', flexDirection: 'column', gap: '15px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>
                {getTranslation(lang, 'total_resellers')}
              </span>
              <h2 className="tabular-nums" style={{ fontSize: '32px', fontWeight: 800, marginTop: '5px', letterSpacing: '-0.5px' }}>
                {stats?.total_resellers || 0}
              </h2>
            </div>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: 'rgba(99, 102, 241, 0.12)',
              border: '1px solid rgba(99, 102, 241, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 15px rgba(99, 102, 241, 0.15)'
            }}>
              <Users size={22} color="var(--accent-primary)" />
            </div>
          </div>
          <div style={{ marginTop: 'auto' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>{getTranslation(lang, 'resellers_registered')}</span>
          </div>
        </div>

        {/* Total Clients */}
        <div className="glass-panel hover-glow-card animate-slide-up stagger-3" style={{ padding: '25px', display: 'flex', flexDirection: 'column', gap: '15px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>
                {getTranslation(lang, 'total_vpn_configs')}
              </span>
              <h2 className="tabular-nums" style={{ fontSize: '32px', fontWeight: 800, marginTop: '5px', letterSpacing: '-0.5px' }}>
                {stats?.total_clients || 0}
              </h2>
            </div>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: 'rgba(6, 182, 212, 0.12)',
              border: '1px solid rgba(6, 182, 212, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 15px rgba(6, 182, 212, 0.15)'
            }}>
              <Layers size={22} color="var(--accent-secondary)" />
            </div>
          </div>
          <div style={{ marginTop: 'auto' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>{getTranslation(lang, 'xray_clients')}</span>
          </div>
        </div>

        {/* Total Onlines */}
        <div className="glass-panel hover-glow-card animate-slide-up stagger-4" style={{ padding: '25px', display: 'flex', flexDirection: 'column', gap: '10px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="glow-dot glow-dot-online" style={{ width: '8px', height: '8px', flexShrink: 0 }}></span>
                {getTranslation(lang, 'global_online_users')}
              </span>
              <h2 className="tabular-nums" style={{ fontSize: '32px', fontWeight: 800, marginTop: '5px', color: 'var(--success)', letterSpacing: '-0.5px' }}>
                {stats?.total_onlines || 0}
              </h2>
            </div>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 15px rgba(16, 185, 129, 0.15)'
            }}>
              <Activity size={22} color="var(--success)" />
            </div>
          </div>
          
          {/* Wave sparkline background chart for aesthetics */}
          <div style={{ marginTop: 'auto', paddingTop: '10px' }}>
            {(() => {
              const { linePath, areaPath } = (() => {
                const history = onlineHistory.length > 0 ? onlineHistory : [stats?.total_onlines || 0];
                if (history.length < 2) {
                  return { linePath: "M0,12.5 L100,12.5", areaPath: "M0,12.5 L100,12.5 L100,25 L0,25 Z" };
                }
                const min = Math.min(...history);
                const max = Math.max(...history);
                
                // Set a minimum scaling range (at least 10, or 20% of max value) to prevent tiny fluctuations from looking like massive spikes
                const range = Math.max(10, (max - min), max * 0.2);
                const mid = (max + min) / 2;
                const adjustedMin = Math.max(0, mid - range / 2);
                
                const padding = 4;
                const chartHeight = 25 - padding * 2;
                const points = history.map((val, idx) => {
                  const x = (idx / (history.length - 1)) * 100;
                  const y = padding + chartHeight - ((val - adjustedMin) / range) * chartHeight;
                  return { x, y };
                });
                const lPath = `M ${points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ')}`;
                const aPath = `${lPath} L 100,25 L 0,25 Z`;
                return { linePath: lPath, areaPath: aPath };
              })();

              return (
                <svg viewBox="0 0 100 25" style={{ width: '100%', height: '30px', overflow: 'visible' }}>
                  <path
                    d={linePath}
                    fill="none"
                    stroke="rgba(16, 185, 129, 0.65)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={areaPath}
                    fill="url(#onlineGlowAdmin)"
                    opacity="0.15"
                  />
                  <defs>
                    <linearGradient id="onlineGlowAdmin" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--success)" />
                      <stop offset="100%" stopColor="transparent" />
                    </linearGradient>
                  </defs>
                </svg>
              );
            })()}
          </div>
        </div>

        {/* Total Traffic Used */}
        <div className="glass-panel hover-glow-card animate-slide-up stagger-5" style={{ padding: '25px', display: 'flex', flexDirection: 'column', gap: '15px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-secondary)' }}>
                {getTranslation(lang, 'global_bandwidth')}
              </span>
              <h2 className="tabular-nums" style={{ fontSize: '26px', fontWeight: 800, marginTop: '5px', letterSpacing: '-0.5px' }}>
                {stats ? formatBytes(stats.total_traffic_used, 2, lang) : formatBytes(0, 2, lang)}
              </h2>
            </div>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: 'rgba(168, 85, 247, 0.12)',
              border: '1px solid rgba(168, 85, 247, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 15px rgba(168, 85, 247, 0.15)'
            }}>
              <Activity size={22} color="#a855f7" />
            </div>
          </div>
          
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {(() => {
              const trafficPct = stats && stats.total_traffic_limit > 0
                ? Math.min(100, Math.round((stats.total_traffic_used / stats.total_traffic_limit) * 100))
                : 0;
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    <span>{getTranslation(lang, 'allocated_bandwidth')}: {stats ? (stats.total_traffic_limit > 0 ? formatBytes(stats.total_traffic_limit, 2, lang) : getTranslation(lang, 'unlimited')) : formatBytes(0, 2, lang)}</span>
                    {stats && stats.total_traffic_limit > 0 && <span className="tabular-nums" style={{ fontWeight: 600 }}>{trafficPct}%</span>}
                  </div>
                  {stats && stats.total_traffic_limit > 0 && (
                    <div className="apex-progress-track">
                      <div 
                        className={`apex-progress-fill ${trafficPct > 90 ? 'danger' : trafficPct > 70 ? 'warning' : 'success'}`} 
                        style={{ width: `${trafficPct}%` }}
                      ></div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Main Content Sections */}
      <div className="admin-grid">
        
        {/* Resellers or Clients Management Section */}
        <div className="glass-panel animate-slide-up stagger-5" style={{ padding: '30px' }}>
          {/* Tab headers */}
          <div style={{ display: 'flex', gap: '15px', marginBottom: '25px', borderBottom: '1px solid var(--border-glass)', justifyContent: 'flex-start' }}>
            <button
              onClick={() => setActiveTab('resellers')}
              style={{
                padding: '10px 15px',
                background: 'none',
                border: 'none',
                color: activeTab === 'resellers' ? '#fff' : 'var(--text-secondary)',
                borderBottom: activeTab === 'resellers' ? '2px solid var(--accent-primary)' : 'none',
                cursor: 'pointer',
                fontSize: '16px',
                fontWeight: activeTab === 'resellers' ? 600 : 400
              }}
            >
              {getTranslation(lang, 'resellers_mgmt')}
            </button>
            <button
              onClick={() => setActiveTab('clients')}
              style={{
                padding: '10px 15px',
                background: 'none',
                border: 'none',
                color: activeTab === 'clients' ? '#fff' : 'var(--text-secondary)',
                borderBottom: activeTab === 'clients' ? '2px solid var(--accent-primary)' : 'none',
                cursor: 'pointer',
                fontSize: '16px',
                fontWeight: activeTab === 'clients' ? 600 : 400
              }}
            >
              {getTranslation(lang, 'all_clients')}
            </button>
          </div>

          {activeTab === 'resellers' ? (
            <>
              <div className="section-header-bar">
                <h3 style={{ fontSize: '20px', fontWeight: 600 }}>{getTranslation(lang, 'resellers_mgmt')}</h3>
                <button 
                  onClick={() => { resetForm(); setIsAddModalOpen(true); }}
                  className="btn-glow"
                  style={{
                    padding: '10px 18px',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '14px'
                  }}
                >
                  <UserPlus size={16} />
                  {getTranslation(lang, 'add_reseller')}
                </button>
              </div>

              {resellers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--text-secondary)' }}>
                  {getTranslation(lang, 'registered_resellers_empty')}
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="cyber-table" style={{ minWidth: '750px' }}>
                    <thead>
                      <tr>
                        <th>{getTranslation(lang, 'username')}</th>
                        <th>{getTranslation(lang, 'traffic_used_limit')}</th>
                        <th>{getTranslation(lang, 'configs_count_limit')}</th>
                        <th>{getTranslation(lang, 'onlines')}</th>
                        <th>{getTranslation(lang, 'expiry')}</th>
                        <th>{getTranslation(lang, 'status')}</th>
                        <th style={{ textAlign: 'right' }}>{getTranslation(lang, 'actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resellers.map((r) => {
                        const trafficPercent = r.traffic_limit > 0 ? (r.traffic_used / r.traffic_limit) * 100 : 0;
                        const clientPercent = r.client_limit > 0 ? (r.client_count / r.client_limit) * 100 : 0;
                        const isExpired = r.expiry_date && new Date(r.expiry_date) < new Date();
                        
                        return (
                          <tr key={r.id} style={{ fontSize: '14px' }}>
                            <td style={{ padding: '16px 16px', fontWeight: 700, color: '#fff' }}>{r.username}</td>
                            <td style={{ padding: '16px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                <span className="tabular-nums" style={{ fontSize: '13px', fontWeight: 500 }}>
                                  {formatBytes(r.traffic_used, 2, lang)} <span style={{ color: 'var(--text-muted)', margin: '0 4px' }}>{lang === 'fa' ? 'از' : '/'}</span> {r.traffic_limit > 0 ? formatBytes(r.traffic_limit, 2, lang) : getTranslation(lang, 'unlimited')}
                                </span>
                                {r.traffic_limit > 0 && (
                                  <div className="apex-progress-track" style={{ width: '120px', height: '5px' }}>
                                    <div 
                                      className={`apex-progress-fill ${trafficPercent > 90 ? 'danger' : trafficPercent > 70 ? 'warning' : 'success'}`}
                                      style={{ width: `${Math.min(trafficPercent, 100)}%` }}
                                    ></div>
                                  </div>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                <span className="tabular-nums" style={{ fontSize: '13px', fontWeight: 500 }}>
                                  {r.client_count} <span style={{ color: 'var(--text-muted)' }}>/</span> {r.client_limit > 0 ? r.client_limit : '∞'}
                                </span>
                                {r.client_limit > 0 && (
                                  <div className="apex-progress-track" style={{ width: '100px', height: '5px' }}>
                                    <div 
                                      className={`apex-progress-fill ${clientPercent > 90 ? 'danger' : clientPercent > 70 ? 'warning' : 'success'}`}
                                      style={{ width: `${Math.min(clientPercent, 100)}%` }}
                                    ></div>
                                  </div>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              {r.online_count > 0 ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.15)', color: 'var(--success)', padding: '4px 10px', borderRadius: '20px', fontSize: '11.5px', fontWeight: 600 }}>
                                  <span className="glow-dot glow-dot-online" style={{ width: '6px', height: '6px' }}></span>
                                  {getTranslation(lang, 'online_count_text', { count: r.online_count })}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 500 }}>{lang === 'fa' ? '۰' : '0'}</span>
                              )}
                            </td>
                            <td style={{ padding: '16px 16px', color: isExpired ? 'var(--danger)' : 'inherit' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <span style={{ fontWeight: 500 }}>{formatDate(r.expiry_date, lang)}</span>
                                {r.expiry_date && (
                                  <span style={{ fontSize: '11px', fontWeight: 600, color: isExpired ? 'var(--danger)' : 'var(--text-secondary)' }}>
                                    {getExpiryDaysText(r.expiry_date)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              <span style={{
                                padding: '4px 10px',
                                borderRadius: '20px',
                                fontSize: '11px',
                                fontWeight: 700,
                                border: '1px solid',
                                background: (r.is_active && !isExpired) ? 'rgba(16, 185, 129, 0.08)' : 'rgba(244, 63, 94, 0.08)',
                                borderColor: (r.is_active && !isExpired) ? 'rgba(16, 185, 129, 0.2)' : 'rgba(244, 63, 94, 0.2)',
                                color: (r.is_active && !isExpired) ? 'var(--success)' : 'var(--danger)'
                              }}>
                                {isExpired ? getTranslation(lang, 'expired') : r.is_active ? getTranslation(lang, 'active') : getTranslation(lang, 'disabled')}
                              </span>
                            </td>
                            <td style={{ padding: '16px 16px', textAlign: 'right' }}>
                              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                                <button 
                                  onClick={() => openEditModal(r)}
                                  style={{
                                    background: 'rgba(255, 255, 255, 0.03)',
                                    border: '1px solid var(--border-glass)',
                                    borderRadius: '8px',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    padding: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    transition: 'all var(--transition-fast)'
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.color = '#fff';
                                    e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.color = 'var(--text-secondary)';
                                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
                                  }}
                                >
                                  <Edit size={14} />
                                </button>
                                <button 
                                  onClick={() => handleDeleteReseller(r.id, r.username)}
                                  style={{
                                    background: 'rgba(255, 255, 255, 0.03)',
                                    border: '1px solid var(--border-glass)',
                                    borderRadius: '8px',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    padding: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    transition: 'all var(--transition-fast)'
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.color = 'var(--danger)';
                                    e.currentTarget.style.borderColor = 'rgba(244, 63, 94, 0.2)';
                                    e.currentTarget.style.background = 'rgba(244, 63, 94, 0.08)';
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.color = 'var(--text-secondary)';
                                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="table-header-bar" style={{ marginBottom: '20px' }}>
                <div style={{ position: 'relative', width: '100%', maxWidth: '320px' }}>
                  <Search size={16} style={{ position: 'absolute', left: lang === 'fa' ? 'auto' : '12px', right: lang === 'fa' ? '12px' : 'auto', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input 
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={getTranslation(lang, 'search_placeholder')}
                    style={{
                      width: '100%',
                      padding: '10px 15px',
                      paddingLeft: lang === 'fa' ? '15px' : '38px',
                      paddingRight: lang === 'fa' ? '38px' : '15px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      fontSize: '13.5px',
                      outline: 'none',
                      textAlign: lang === 'fa' ? 'right' : 'left'
                    }}
                  />
                </div>
              </div>

              {filteredClients.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--text-secondary)' }}>
                  {searchQuery ? getTranslation(lang, 'no_configs_match') : getTranslation(lang, 'no_vpn_configs')}
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="cyber-table" style={{ minWidth: '950px' }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: lang === 'fa' ? 'right' : 'left' }}>{getTranslation(lang, 'email_uuid')}</th>
                        <th>{getTranslation(lang, 'reseller_username')}</th>
                        <th>{getTranslation(lang, 'status')}</th>
                        <th>{getTranslation(lang, 'ip_limit_label')}</th>
                        <th>{getTranslation(lang, 'traffic_usage')}</th>
                        <th>{getTranslation(lang, 'expiry')}</th>
                        <th style={{ textAlign: 'right' }}>{getTranslation(lang, 'actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredClients.map((c) => {
                        const isExpired = c.expiry_time > 0 && c.expiry_time < Date.now();
                        const resellerName = (c as any).reseller_username || '-';
                        const clientTrafficPct = c.total > 0 ? (c.total_used / c.total) * 100 : 0;
                        return (
                          <tr key={c.email} style={{ fontSize: '14px' }}>
                            <td style={{ padding: '16px 16px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                                <span style={{ fontWeight: 700, color: '#fff' }}>{c.email}</span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono' }}>
                                  {c.id ? (c.id.length > 24 ? `${c.id.substring(0, 24)}...` : c.id) : '-'}
                                </span>
                              </div>
                            </td>
                            <td style={{ padding: '16px 16px', color: 'var(--accent-secondary)', fontWeight: 600 }}>{resellerName}</td>
                            <td style={{ padding: '16px 16px' }}>
                              <div 
                                onClick={() => openIpModal(c.email)}
                                style={{ display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                                title={getTranslation(lang, 'active_ips')}
                              >
                                <div style={{
                                  width: '8px',
                                  height: '8px',
                                  borderRadius: '50%',
                                  background: c.is_online ? 'var(--success)' : 'var(--text-muted)',
                                  boxShadow: c.is_online ? '0 0 10px var(--success)' : 'none',
                                  animation: c.is_online ? 'pulse-green 2s infinite' : 'none'
                                }} title={c.is_online ? "Client Online" : "Client Offline"}></div>
                                
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'center' }}>
                                  <span style={{
                                    padding: '4px 10px',
                                    borderRadius: '20px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    border: '1px solid',
                                    background: (c.enable && !isExpired) ? 'rgba(16, 185, 129, 0.08)' : 'rgba(244, 63, 94, 0.08)',
                                    borderColor: (c.enable && !isExpired) ? 'rgba(16, 185, 129, 0.2)' : 'rgba(244, 63, 94, 0.2)',
                                    color: (c.enable && !isExpired) ? 'var(--success)' : 'var(--danger)'
                                  }}>
                                    {isExpired ? getTranslation(lang, 'expired') : c.enable ? getTranslation(lang, 'active') : getTranslation(lang, 'disabled')}
                                  </span>
                                  
                                  {(c as any).sync_status === 'PENDING' && (
                                    <span style={{
                                      padding: '2px 6px',
                                      borderRadius: '10px',
                                      fontSize: '10px',
                                      fontWeight: 600,
                                      background: 'rgba(245, 158, 11, 0.15)',
                                      color: 'var(--warning)',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px'
                                    }}>
                                      <RefreshCw size={10} className="animate-spin" />
                                      {lang === 'fa' ? 'در حال همگام‌سازی' : 'Syncing'}
                                    </span>
                                  )}
                                  {(c as any).sync_status === 'FAILED' && (
                                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                      <span 
                                        title={(c as any).sync_error || "Synchronization error"}
                                        style={{
                                          padding: '2px 6px',
                                          borderRadius: '10px',
                                          fontSize: '10px',
                                          fontWeight: 600,
                                          background: 'rgba(244, 63, 94, 0.15)',
                                          color: 'var(--danger)',
                                          cursor: 'help'
                                        }}
                                      >
                                        {lang === 'fa' ? 'خطای همگام‌سازی ⚠️' : 'Sync Error ⚠️'}
                                      </span>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleRetrySync(c.email);
                                        }}
                                        style={{
                                          border: 'none',
                                          background: 'rgba(99, 102, 241, 0.15)',
                                          color: 'var(--accent-secondary)',
                                          cursor: 'pointer',
                                          padding: '3px',
                                          borderRadius: '4px',
                                          display: 'flex'
                                        }}
                                        title={lang === 'fa' ? 'تلاش مجدد همگام‌سازی' : 'Retry Synchronization'}
                                      >
                                        <RefreshCw size={10} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              <span style={{ fontWeight: 600, color: c.limit_ip > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                                {c.limit_ip > 0 ? c.limit_ip : '∞'}
                              </span>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                <span className="tabular-nums" style={{ fontSize: '13px', fontWeight: 500 }}>
                                  {formatBytes(c.total_used, 2, lang)} <span style={{ color: 'var(--text-muted)', margin: '0 4px' }}>{lang === 'fa' ? 'از' : '/'}</span> {c.total > 0 ? formatBytes(c.total, 2, lang) : '∞'}
                                </span>
                                {c.total > 0 && (
                                  <div className="apex-progress-track" style={{ width: '120px', height: '5px' }}>
                                    <div 
                                      className={`apex-progress-fill ${clientTrafficPct > 90 ? 'danger' : clientTrafficPct > 70 ? 'warning' : 'success'}`}
                                      style={{ width: `${Math.min(clientTrafficPct, 100)}%` }}
                                    ></div>
                                  </div>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              <span className="tabular-nums" style={{ fontSize: '12.5px', fontWeight: 500 }}>
                                {c.expiry_time > 0 ? formatTimestamp(c.expiry_time, lang) : getTranslation(lang, 'permanent')}
                              </span>
                            </td>
                            <td style={{ padding: '16px 16px' }}>
                              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                                <button 
                                  onClick={() => handleResetClientTraffic(c.email)}
                                  style={{
                                    background: 'rgba(255, 255, 255, 0.03)',
                                    border: '1px solid var(--border-glass)',
                                    borderRadius: '8px',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    padding: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    transition: 'all var(--transition-fast)'
                                  }}
                                  title={getTranslation(lang, 'reset_traffic_tooltip')}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.color = '#fff';
                                    e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.color = 'var(--text-secondary)';
                                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
                                  }}
                                >
                                  <RefreshCw size={14} />
                                </button>
                                <button 
                                  onClick={() => handleDeleteClient(c.email)}
                                  style={{
                                    background: 'rgba(255, 255, 255, 0.03)',
                                    border: '1px solid var(--border-glass)',
                                    borderRadius: '8px',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    padding: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    transition: 'all var(--transition-fast)'
                                  }}
                                  title={getTranslation(lang, 'delete_config_tooltip')}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.color = 'var(--danger)';
                                    e.currentTarget.style.borderColor = 'rgba(244, 63, 94, 0.2)';
                                    e.currentTarget.style.background = 'rgba(244, 63, 94, 0.08)';
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.color = 'var(--text-secondary)';
                                    e.currentTarget.style.borderColor = 'var(--border-glass)';
                                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        {/* Announcements section */}
        <div className="animate-slide-up stagger-5" style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>
          
          {/* Post News */}
          <div className="glass-panel glass-panel-hover" style={{ padding: '25px' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Megaphone size={18} color="var(--accent-primary)" />
              {getTranslation(lang, 'broadcast_news')}
            </h3>
            <form onSubmit={handlePostNews} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <textarea 
                value={newsMsg}
                onChange={(e) => setNewsMsg(e.target.value)}
                placeholder={getTranslation(lang, 'broadcast_placeholder')}
                maxLength={250}
                style={{
                  width: '100%',
                  height: '80px',
                  background: 'rgba(9, 10, 16, 0.4)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: 'var(--radius-sm)',
                  color: '#fff',
                  padding: '10px',
                  outline: 'none',
                  fontSize: '14px',
                  resize: 'none'
                }}
              />
              <button 
                type="submit" 
                className="btn-glow" 
                style={{ padding: '8px 15px', borderRadius: 'var(--radius-sm)', fontSize: '13px', alignSelf: 'flex-end' }}
                disabled={!newsMsg.trim()}
              >
                {getTranslation(lang, 'broadcast_btn')}
              </button>
            </form>
          </div>

          {/* News Feed */}
          <div className="glass-panel glass-panel-hover" style={{ padding: '25px', maxHeight: '380px', overflowY: 'auto' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '15px' }}>{getTranslation(lang, 'active_broadcasts')}</h3>
            {news.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '20px 0' }}>{getTranslation(lang, 'no_broadcasts')}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                {news.map((item) => (
                  <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <p style={{ fontSize: '13.5px', color: 'var(--text-primary)', lineHeight: 1.4 }}>{item.message}</p>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{formatTimestamp(new Date(item.created_at).getTime(), lang)}</span>
                    </div>
                    <button 
                      onClick={() => handleDeleteNews(item.id)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', height: 'fit-content' }}
                      onMouseEnter={(e) => e.currentTarget.style.color = 'var(--danger)'}
                      onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* --- ADD / EDIT RESELLER MODAL --- */}
      {(isAddModalOpen || isEditModalOpen) && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '520px'
          }}>
            <button 
              onClick={() => { setIsAddModalOpen(false); setIsEditModalOpen(false); resetForm(); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
            
            <h2 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '20px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Lock size={20} color="var(--accent-primary)" />
              {isAddModalOpen ? getTranslation(lang, 'create_reseller_title') : getTranslation(lang, 'edit_reseller_title')}
            </h2>

            <form onSubmit={isAddModalOpen ? handleCreateReseller : handleUpdateReseller} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {modalError && (
                <div style={{
                  background: 'rgba(244, 63, 94, 0.1)',
                  border: '1px solid rgba(244, 63, 94, 0.2)',
                  color: 'var(--danger)',
                  padding: '10px 15px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '13px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <ShieldAlert size={14} />
                  <span>{modalError}</span>
                </div>
              )}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'username')}</label>
                <input 
                  type="text" 
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={isEditModalOpen}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: 'rgba(9, 10, 16, 0.4)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  {isAddModalOpen ? getTranslation(lang, 'password_label') : getTranslation(lang, 'password_hint')}
                </label>
                <input 
                  type="password" 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: 'rgba(9, 10, 16, 0.4)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    outline: 'none'
                  }}
                />
              </div>

              <div className="form-grid-2col">
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'traffic_limit_label')}</label>
                  <input 
                    type="number" 
                    value={trafficLimitGB}
                    onChange={(e) => setTrafficLimitGB(e.target.value)}
                    placeholder={getTranslation(lang, 'unlimited')}
                    min={0}
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none'
                    }}
                  />
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'empty_unlimited')}</span>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'client_limit_label')}</label>
                  <input 
                    type="number" 
                    value={clientLimit}
                    onChange={(e) => setClientLimit(e.target.value)}
                    placeholder={getTranslation(lang, 'unlimited')}
                    min={0}
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none'
                    }}
                  />
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'empty_unlimited')}</span>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'account_expiry_label')}</label>
                <select
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: 'rgba(9, 10, 16, 0.4)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    outline: 'none',
                    height: '38px'
                  }}
                >
                  {isEditModalOpen && <option value={0}>{getTranslation(lang, 'keep_unchanged')}</option>}
                  <option value={30}>{getTranslation(lang, 'days_30')}</option>
                  <option value={60}>{getTranslation(lang, 'days_60')}</option>
                  <option value={90}>{getTranslation(lang, 'days_90')}</option>
                  <option value={180}>{getTranslation(lang, 'days_180')}</option>
                  <option value={365}>{getTranslation(lang, 'year_1')}</option>
                  <option value={-3}>{getTranslation(lang, 'custom_days_opt')}</option>
                  <option value={-2}>{getTranslation(lang, 'custom_date_opt')}</option>
                  <option value={-1}>{getTranslation(lang, 'permanent_opt')}</option>
                </select>

                {/* Quick Expiration Action Buttons */}
                <div style={{ display: 'flex', gap: '4px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setExpiryDays(30);
                      setCustomExpiryDays('');
                      setCustomExpiryDate('');
                    }}
                    className="btn-secondary"
                    style={{
                      padding: '4px 6px',
                      fontSize: '11px',
                      flexGrow: 1,
                      border: expiryDays === 30 ? '1px solid var(--accent-primary)' : undefined,
                      background: expiryDays === 30 ? 'rgba(99, 102, 241, 0.12)' : undefined,
                    }}
                  >
                    +30
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpiryDays(90);
                      setCustomExpiryDays('');
                      setCustomExpiryDate('');
                    }}
                    className="btn-secondary"
                    style={{
                      padding: '4px 6px',
                      fontSize: '11px',
                      flexGrow: 1,
                      border: expiryDays === 90 ? '1px solid var(--accent-primary)' : undefined,
                      background: expiryDays === 90 ? 'rgba(99, 102, 241, 0.12)' : undefined,
                    }}
                  >
                    +90
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpiryDays(-1);
                      setCustomExpiryDays('');
                      setCustomExpiryDate('');
                    }}
                    className="btn-secondary"
                    style={{
                      padding: '4px 6px',
                      fontSize: '11px',
                      flexGrow: 1.5,
                      border: expiryDays === -1 ? '1px solid var(--accent-primary)' : undefined,
                      background: expiryDays === -1 ? 'rgba(99, 102, 241, 0.12)' : undefined,
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {getTranslation(lang, 'permanent')}
                  </button>
                </div>
              </div>

              {expiryDays === -3 && (
                <div style={{ marginTop: '5px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'custom_exp_days')}</label>
                  <input 
                    type="number" 
                    min={1}
                    value={customExpiryDays}
                    onChange={(e) => setCustomExpiryDays(e.target.value)}
                    placeholder={getTranslation(lang, 'custom_exp_days_placeholder')}
                    required
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none',
                      height: '38px'
                    }}
                  />
                </div>
              )}

              {expiryDays === -2 && (
                <div style={{ marginTop: '5px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'custom_exp_date')}</label>
                  <input 
                    type="datetime-local" 
                    value={customExpiryDate}
                    onChange={(e) => setCustomExpiryDate(e.target.value)}
                    required
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none',
                      height: '38px'
                    }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>{getTranslation(lang, 'allowed_inbounds')}</label>
                {inbounds.length === 0 ? (
                  <div style={{ display: 'flex', gap: '8px', color: 'var(--danger)', fontSize: '12px', alignItems: 'center' }}>
                    <AlertTriangle size={14} />
                    <span>{getTranslation(lang, 'configure_xui_hint')}</span>
                  </div>
                ) : (
                  <div style={{ 
                    maxHeight: '120px', 
                    overflowY: 'auto', 
                    border: '1px solid var(--border-glass)', 
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px',
                    background: 'rgba(9, 10, 16, 0.2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}>
                    {inbounds.map((ib) => {
                      const isSelected = selectedInbounds.includes(ib.id);
                      return (
                        <div 
                          key={ib.id} 
                          onClick={() => toggleInboundSelection(ib.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            cursor: 'pointer',
                            fontSize: '13.5px',
                            color: isSelected ? '#fff' : 'var(--text-secondary)',
                            fontWeight: isSelected ? 500 : 400
                          }}
                        >
                          <div style={{
                            width: '16px',
                            height: '16px',
                            border: '1px solid var(--border-glass)',
                            borderRadius: '4px',
                            background: isSelected ? 'var(--accent-primary)' : 'transparent',
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center'
                          }}>
                            {isSelected && <Check size={10} color="#fff" />}
                          </div>
                          <span>[{ib.protocol}] {ib.remark} (Port {ib.port})</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
                <input 
                  type="checkbox" 
                  id="isActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="isActive" style={{ fontSize: '14px', cursor: 'pointer', fontWeight: 500 }}>{getTranslation(lang, 'reseller_enabled')}</label>
              </div>

              <button 
                type="submit" 
                className="btn-glow" 
                style={{ padding: '12px', borderRadius: 'var(--radius-sm)', marginTop: '15px' }}
              >
                {isAddModalOpen ? getTranslation(lang, 'create') : getTranslation(lang, 'save_changes')}
              </button>
            </form>
          </div>
        </div>
      )}
      {isIpModalOpen && ipModalClientEmail && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '520px',
            width: '100%',
            textAlign: lang === 'fa' ? 'right' : 'left'
          }}>
            <button 
              onClick={() => { setIsIpModalOpen(false); setIpModalClientEmail(''); setClientIps([]); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
            
            <h2 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '20px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Wifi size={20} color="var(--accent-primary)" />
              {getTranslation(lang, 'ips_modal_title')}
            </h2>

            <div style={{ marginBottom: '20px' }}>
              <span style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>
                {lang === 'fa' ? 'کاربر:' : 'Client:'} <strong style={{ color: '#fff' }}>{ipModalClientEmail}</strong>
              </span>
            </div>

            <div style={{ 
              minHeight: '150px',
              maxHeight: '300px', 
              overflowY: 'auto', 
              border: '1px solid var(--border-glass)', 
              borderRadius: 'var(--radius-sm)',
              padding: '15px',
              background: 'rgba(9, 10, 16, 0.2)',
              marginBottom: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              {loadingIps ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '40px 0' }}>
                  <div style={{ width: '30px', height: '30px', border: '3px solid rgba(99, 102, 241, 0.2)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%', animation: 'glow-spin 1s infinite linear' }}></div>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{lang === 'fa' ? 'در حال دریافت لیست IPها...' : 'Fetching IP logs...'}</span>
                </div>
              ) : clientIps.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '40px 0', color: 'var(--text-muted)' }}>
                  <WifiOff size={32} style={{ opacity: 0.6 }} />
                  <span style={{ fontSize: '13.5px', textAlign: 'center' }}>
                    {getTranslation(lang, 'no_ips_recorded')}
                  </span>
                </div>
              ) : (
                clientIps.map((ip, idx) => (
                  <div 
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.05)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '14px',
                      fontFamily: 'JetBrains Mono',
                      color: 'var(--text-primary)'
                    }}
                  >
                    <span>{ip}</span>
                    <span style={{ 
                      fontSize: '11px', 
                      background: 'rgba(16, 185, 129, 0.1)', 
                      color: 'var(--success)', 
                      padding: '2px 6px', 
                      borderRadius: '10px' 
                    }}>
                      {lang === 'fa' ? 'فعال' : 'Active'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => handleClearClientIps(ipModalClientEmail)}
                disabled={clearingIps || clientIps.length === 0}
                className="btn-glow"
                style={{ 
                  flexGrow: 1, 
                  padding: '11px', 
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--danger)',
                  boxShadow: 'none',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: (clearingIps || clientIps.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (clearingIps || clientIps.length === 0) ? 0.6 : 1
                }}
              >
                <RefreshCw size={16} className={clearingIps ? "animate-spin" : ""} style={{ animation: clearingIps ? 'glow-spin 1s infinite linear' : 'none' }} />
                {getTranslation(lang, 'clear_ips')}
              </button>
              
              <button
                onClick={() => { setIsIpModalOpen(false); setIpModalClientEmail(''); setClientIps([]); }}
                className="btn-secondary"
                style={{ padding: '11px 20px', borderRadius: 'var(--radius-sm)' }}
              >
                {getTranslation(lang, 'cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmModal.isOpen && (
        <div className="modal-overlay">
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

export default AdminDashboard;
