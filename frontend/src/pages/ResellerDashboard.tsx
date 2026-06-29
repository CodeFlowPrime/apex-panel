import React, { useState, useEffect } from 'react';
import { 
  Plus, Trash2, Edit, Copy, RefreshCw, Search, Check, 
  X, Wifi, WifiOff, ShieldAlert, Megaphone, Terminal, Calendar, Users, QrCode
} from 'lucide-react';
import type { ClientConfig, ResellerStats, NewsItem, Inbound } from '../types';
import { formatBytes, formatDate, formatTimestamp, generateUUID, copyToClipboard, getCleanErrorMessage } from '../utils';
import { type Language, getTranslation } from '../translations';

interface ResellerDashboardProps {
  apiBase: string;
  onLogout: () => void;
  lang: Language;
}

const ResellerDashboard: React.FC<ResellerDashboardProps> = ({ apiBase, onLogout, lang }) => {
  const [stats, setStats] = useState<ResellerStats | null>(null);
  const [clients, setClients] = useState<ClientConfig[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [inbounds, setInbounds] = useState<Inbound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    hideCancel?: boolean;
    confirmText?: string;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });
  
  // Bulk selection state
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  
  // Sorting & Filtering state
  const [sortKey, setSortKey] = useState<'email' | 'traffic' | 'expiry' | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline' | 'active' | 'disabled' | 'expired'>('all');
  
  // QR & Connection Links modal state
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrModalClient, setQrModalClient] = useState<ClientConfig | null>(null);
  const [clientLinks, setClientLinks] = useState<string[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [qrTab, setQrTab] = useState<'sub' | 'configs'>('sub');
  const [selectedConfigLink, setSelectedConfigLink] = useState<string | null>(null);

  // IP connections modal state
  const [isIpModalOpen, setIsIpModalOpen] = useState(false);
  const [ipModalClientEmail, setIpModalClientEmail] = useState<string>('');
  const [clientIps, setClientIps] = useState<string[]>([]);
  const [loadingIps, setLoadingIps] = useState(false);
  const [clearingIps, setClearingIps] = useState(false);

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState<ClientConfig | null>(null);
  
  // Tools Menu & Batch Modal states
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  
  // Backup & Import states
  const [importAnalysis, setImportAnalysis] = useState<{
    total_backup_clients: number;
    will_create: number;
    will_replace: number;
    conflicting_duplicates: number;
    backup_version: number;
    schema_version: number;
    exported_at: string;
  } | null>(null);
  const [importBackupContent, setImportBackupContent] = useState<any>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importConflictMode, setImportConflictMode] = useState<'SKIP' | 'REPLACE' | 'RENAME'>('SKIP');
  const [importLoading, setImportLoading] = useState(false);
  
  // Job Progress Modal states
  const [isJobProgressOpen, setIsJobProgressOpen] = useState(false);
  const [jobProgress, setJobProgress] = useState(0);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobCompleted, setJobCompleted] = useState(0);
  const [jobStatus, setJobStatus] = useState<string>('');
  const [jobError, setJobError] = useState<string | null>(null);

  // Form fields for Batch Client Create
  const [batchPrefix, setBatchPrefix] = useState('');
  const [batchCount, setBatchCount] = useState(5);
  const [batchEnable, setBatchEnable] = useState(true);
  const [batchTrafficGB, setBatchTrafficGB] = useState<number | string>('50');
  const [batchExpiryDays, setBatchExpiryDays] = useState<number>(30);
  const [batchCustomExpiryDays, setBatchCustomExpiryDays] = useState<string>('');
  const [batchCustomExpiryDate, setBatchCustomExpiryDate] = useState('');
  const [batchLimitIp, setBatchLimitIp] = useState<number | string>('0');
  const [batchSelectedInbounds, setBatchSelectedInbounds] = useState<number[]>([]);

  // Generic Bulk Edit Modal states
  const [isBulkEditModalOpen, setIsBulkEditModalOpen] = useState(false);
  const [bulkActionType, setBulkActionType] = useState<'set_expiry' | 'set_quota' | 'change_inbounds' | null>(null);
  const [bulkExpiryDays, setBulkExpiryDays] = useState<number>(30);
  const [bulkCustomExpiryDays, setBulkCustomExpiryDays] = useState<string>('');
  const [bulkCustomExpiryDate, setBulkCustomExpiryDate] = useState('');
  const [bulkTrafficGB, setBulkTrafficGB] = useState<number | string>('50');
  const [bulkSelectedInbounds, setBulkSelectedInbounds] = useState<number[]>([]);
  
  // Form fields for Client Create/Edit
  const [email, setEmail] = useState('');
  const [clientUuid, setClientUuid] = useState('');
  const [trafficLimitGB, setTrafficLimitGB] = useState<number | string>('');
  const [limitIp, setLimitIp] = useState<number | string>('0');
  const [expiryDays, setExpiryDays] = useState<number>(30); // Pre-select 30 days
  const [customExpiryDays, setCustomExpiryDays] = useState<string>('');
  const [customExpiryDate, setCustomExpiryDate] = useState('');
  const [flow, setFlow] = useState('');
  const [selectedInbounds, setSelectedInbounds] = useState<number[]>([]);
  const [enable, setEnable] = useState(true);

  const token = localStorage.getItem('token');
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  // --- SMART PERMISSIONS (Parsed from DB settings) ---
  const allowedExpiry = React.useMemo(() => {
    try { return stats?.allowed_expiry_days ? JSON.parse(stats.allowed_expiry_days) : [1, 3, 7, 15, 30, 60, 90, 180, 365, 0]; } catch { return [30, 0]; }
  }, [stats]);
  const allowedTraffic = React.useMemo(() => {
    try { return stats?.allowed_traffic_gb ? JSON.parse(stats.allowed_traffic_gb) : [1, 5, 10, 20, 30, 50, 100, 200, 500, 0]; } catch { return [0]; }
  }, [stats]);
  const allowedIps = React.useMemo(() => {
    try { return stats?.allowed_ip_limits ? JSON.parse(stats.allowed_ip_limits) : [1, 2, 3, 4, 5, 10, 0]; } catch { return [0]; }
  }, [stats]);


  const showAlert = (title: string, message: string) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {},
      hideCancel: true,
      confirmText: lang === 'fa' ? 'بستن' : 'Close'
    });
  };

  const fetchClientLinks = async (email: string) => {
    setLoadingLinks(true);
    setClientLinks([]);
    setSelectedConfigLink(null);
    try {
      const response = await fetch(`${apiBase}/reseller/clients/${email}/links`, { headers });
      if (response.ok) {
        const data = await response.json();
        setClientLinks(data);
        if (data.length > 0) {
          setSelectedConfigLink(data[0]);
        }
      }
    } catch (err) {
      console.error("Failed to fetch client connection links", err);
    } finally {
      setLoadingLinks(false);
    }
  };

  const fetchClientIps = async (email: string) => {
    setLoadingIps(true);
    setClientIps([]);
    try {
      const response = await fetch(`${apiBase}/reseller/clients/${email}/ips`, { headers });
      if (response.ok) {
        const data = await response.json();
        setClientIps(data);
      }
    } catch (err) {
      console.error("Failed to fetch active client IPs", err);
    } finally {
      setLoadingIps(false);
    }
  };

  const handleClearClientIps = async (email: string) => {
    setClearingIps(true);
    try {
      const response = await fetch(`${apiBase}/reseller/clients/${email}/clear-ips`, {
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
      const response = await fetch(`${apiBase}/reseller/clients/${email}/retry-sync`, {
        method: 'POST',
        headers
      });
      if (response.ok) {
        fetchData();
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

  const toggleSelectClient = (clientEmail: string) => {
    setSelectedEmails(prev =>
      prev.includes(clientEmail) ? prev.filter(x => x !== clientEmail) : [...prev, clientEmail]
    );
  };

  const toggleSelectAll = (visibleClients: ClientConfig[]) => {
    const visibleEmails = visibleClients.map(c => c.email);
    const allSelected = visibleEmails.every(email => selectedEmails.includes(email));
    if (allSelected) {
      setSelectedEmails(prev => prev.filter(email => !visibleEmails.includes(email)));
    } else {
      setSelectedEmails(prev => {
        const newSelection = [...prev];
        visibleEmails.forEach(email => {
          if (!newSelection.includes(email)) {
            newSelection.push(email);
          }
        });
        return newSelection;
      });
    }
  };

  // Job Polling System
  const pollJobStatus = (jobId: string) => {
    setIsJobProgressOpen(true);
    setJobProgress(0);
    setJobCompleted(0);
    setJobTotal(0);
    setJobStatus('PENDING');
    setJobError(null);

    const interval = setInterval(async () => {
      try {
        const response = await fetch(`${apiBase}/reseller/jobs/${jobId}`, { headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } });
        if (response.ok) {
          const job = await response.json();
          setJobProgress(job.progress);
          setJobCompleted(job.completed_tasks);
          setJobTotal(job.total_tasks);
          setJobStatus(job.status);
          setJobError(job.error_message);

          if (job.status === 'COMPLETED' || job.status === 'FAILED') {
            clearInterval(interval);
            fetchData();
            if (job.status === 'COMPLETED') {
              setSelectedEmails([]);
            }
          }
        } else {
          clearInterval(interval);
          setJobStatus('FAILED');
          setJobError(lang === 'fa' ? 'خطا در دریافت وضعیت پروسه' : 'Failed to fetch job progress');
        }
      } catch (err) {
        clearInterval(interval);
        setJobStatus('FAILED');
        setJobError(lang === 'fa' ? 'خطا در ارتباط با سرور' : 'Error connecting to job tracker');
      }
    }, 800);
  };

  const handleBulkAction = async (action: string, value?: any) => {
    if (selectedEmails.length === 0) return;
    setBulkLoading(true);
    try {
      const response = await fetch(`${apiBase}/reseller/clients/bulk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          action,
          emails: selectedEmails,
          value
        })
      });
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to start bulk operation');
      }
      const job = await response.json();
      pollJobStatus(job.id);
    } catch (err: any) {
      showAlert(lang === 'fa' ? 'خطا' : 'Error', getCleanErrorMessage(err.message, lang));
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkStatus = (enableVal: boolean) => {
    handleBulkAction(enableVal ? 'enable' : 'disable');
  };

  const handleBulkDelete = () => {
    if (selectedEmails.length === 0) return;
    setConfirmModal({
      isOpen: true,
      title: getTranslation(lang, 'confirm_bulk_delete_title'),
      message: getTranslation(lang, 'confirm_bulk_delete_msg', { count: selectedEmails.length }),
      onConfirm: () => handleBulkAction('delete')
    });
  };

  const openBatchModal = () => {
    setModalError('');
    setBatchPrefix('');
    setBatchCount(5);
    setBatchEnable(true);
    
    // Apply dynamic defaults based on smart rules
    setBatchExpiryDays(allowedExpiry.includes(30) ? 30 : (allowedExpiry[0] !== undefined ? allowedExpiry[0] : 0));
    setBatchTrafficGB(allowedTraffic.includes(0) ? '' : (allowedTraffic.filter((v: number) => v !== 0)[0] || ''));
    setBatchLimitIp(allowedIps.includes(0) ? '0' : (allowedIps.filter((v: number) => v !== 0)[0] || '1'));
    
    setBatchCustomExpiryDays('');
    setBatchCustomExpiryDate('');
    
    const allowedIds = getResellerAllowedInboundIds();
    if (allowedIds.length > 0) {
      setBatchSelectedInbounds([allowedIds[0]]);
    } else {
      setBatchSelectedInbounds([]);
    }
    setIsBatchModalOpen(true);
  };

  const handleCreateBatchClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (batchSelectedInbounds.length === 0) {
      setModalError(getTranslation(lang, 'email_inbound_required'));
      return;
    }
    if (batchCount < 1 || batchCount > 50) {
      setModalError(lang === 'fa' ? 'تعداد کلاینت‌ها باید بین ۱ تا ۵۰ باشد.' : 'Client count must be between 1 and 50.');
      return;
    }

    try {
      const limitBytes = batchTrafficGB !== '' && Number(batchTrafficGB) > 0 ? Number(batchTrafficGB) * 1024 * 1024 * 1024 : 0;
      let expiryTimestamp = 0;
      if (batchExpiryDays === -2) {
        if (!batchCustomExpiryDate) {
          setModalError(getTranslation(lang, 'custom_exp_date_required'));
          return;
        }
        expiryTimestamp = new Date(batchCustomExpiryDate).getTime();
      } else if (batchExpiryDays === -3) {
        if (!batchCustomExpiryDays || isNaN(Number(batchCustomExpiryDays)) || Number(batchCustomExpiryDays) <= 0) {
          setModalError(getTranslation(lang, 'custom_exp_days_required'));
          return;
        }
        expiryTimestamp = Date.now() + Number(batchCustomExpiryDays) * 24 * 60 * 60 * 1000;
      } else if (batchExpiryDays > 0) {
        expiryTimestamp = Date.now() + batchExpiryDays * 24 * 60 * 60 * 1000;
      }

      const payload = {
        prefix: batchPrefix.trim(),
        count: Number(batchCount),
        enable: batchEnable,
        expiry_time: expiryTimestamp,
        total: limitBytes,
        flow: "",
        inbound_ids: batchSelectedInbounds,
        limit_ip: batchLimitIp !== '' ? Number(batchLimitIp) : 0
      };

      const response = await fetch(`${apiBase}/reseller/clients/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to start batch creation');
      }

      const job = await response.json();
      setIsBatchModalOpen(false);
      pollJobStatus(job.id);
    } catch (err: any) {
      setModalError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleExportJSON = async () => {
    setIsToolsOpen(false);
    try {
      const response = await fetch(`${apiBase}/reseller/backup/export`, { headers });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || 'Failed to export backup');
      }
      const data = await response.json();
      
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apex_reseller_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: any) {
      showAlert(lang === 'fa' ? 'خطا' : 'Error', getCleanErrorMessage(err.message, lang));
    }
  };

  const handleExportCSV = async () => {
    setIsToolsOpen(false);
    try {
      const response = await fetch(`${apiBase}/reseller/backup/export-csv`, { headers });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || 'Failed to export CSV');
      }
      const blob = await response.blob();
      
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apex_clients_export_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: any) {
      showAlert(lang === 'fa' ? 'خطا' : 'Error', getCleanErrorMessage(err.message, lang));
    }
  };

  const handleFileImportClick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsToolsOpen(false);
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const json = JSON.parse(evt.target?.result as string);
        setImportBackupContent(json);
        
        const response = await fetch(`${apiBase}/reseller/backup/import/analyze`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify(json)
        });
        
        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.detail || 'Failed to analyze backup file');
        }
        
        const analysis = await response.json();
        setImportAnalysis(analysis);
        setImportConflictMode('SKIP');
        setIsImportModalOpen(true);
      } catch (err: any) {
        showAlert(lang === 'fa' ? 'خطا' : 'Error', getCleanErrorMessage(err.message, lang));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const executeImportBackup = async () => {
    if (!importBackupContent || !importConflictMode) return;
    setImportLoading(true);
    try {
      const response = await fetch(`${apiBase}/reseller/backup/import/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          backup: importBackupContent,
          mode: importConflictMode
        })
      });
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to execute restore');
      }
      const job = await response.json();
      setIsImportModalOpen(false);
      setImportBackupContent(null);
      setImportAnalysis(null);
      pollJobStatus(job.id);
    } catch (err: any) {
      showAlert(lang === 'fa' ? 'خطا' : 'Error', getCleanErrorMessage(err.message, lang));
    } finally {
      setImportLoading(false);
    }
  };

  const fetchData = async () => {
    try {
      const [statsRes, clientsRes, newsRes, inboundsRes] = await Promise.all([
        fetch(`${apiBase}/reseller/stats`, { headers }),
        fetch(`${apiBase}/reseller/clients`, { headers }),
        fetch(`${apiBase}/reseller/news`, { headers }),
        fetch(`${apiBase}/reseller/inbounds`, { headers })
      ]);

      if (!statsRes.ok || !clientsRes.ok || !newsRes.ok) {
        throw new Error('Failed to load reseller data');
      }

      const statsData = await statsRes.json();
      const clientsData = await clientsRes.json();
      const newsData = await newsRes.json();
      
      let inboundsData = [];
      if (inboundsRes.ok) {
        inboundsData = await inboundsRes.json();
      }

      setStats(statsData);
      setClients(clientsData);
      setNews(newsData);
      setInbounds(inboundsData);
      setError('');
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message || 'Error connecting to server', lang));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => {
      fetchData();
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedInbounds.length === 0) {
      setModalError(lang === 'fa' ? 'لطفاً حداقل یک اینباند انتخاب کنید' : 'Please select at least one inbound');
      return;
    }

    try {
      const uuidToUse = clientUuid || generateUUID();
      const limitBytes = trafficLimitGB !== '' && Number(trafficLimitGB) > 0 ? Number(trafficLimitGB) * 1024 * 1024 * 1024 : 0;
      let expiryTimestamp = 0;
      if (expiryDays === -2) {
        if (!customExpiryDate) {
          setModalError(getTranslation(lang, 'custom_exp_date_required'));
          return;
        }
        expiryTimestamp = new Date(customExpiryDate).getTime();
      } else if (expiryDays === -3) {
        if (!customExpiryDays || isNaN(Number(customExpiryDays)) || Number(customExpiryDays) <= 0) {
          setModalError(getTranslation(lang, 'custom_exp_days_required'));
          return;
        }
        expiryTimestamp = Date.now() + Number(customExpiryDays) * 24 * 60 * 60 * 1000;
      } else if (expiryDays > 0) {
        expiryTimestamp = Date.now() + expiryDays * 24 * 60 * 60 * 1000;
      }

      const payload = {
        email: email.trim(),
        id: uuidToUse,
        enable,
        expiry_time: expiryTimestamp,
        total: limitBytes,
        sub_id: '',
        flow,
        inbound_ids: selectedInbounds,
        limit_ip: limitIp !== '' ? Number(limitIp) : 0
      };

      const response = await fetch(`${apiBase}/reseller/clients`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to create config');
      }

      setIsAddModalOpen(false);
      resetForm();
      fetchData();
    } catch (err: any) {
      setModalError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleUpdateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;

    try {
      const limitBytes = trafficLimitGB !== '' && Number(trafficLimitGB) > 0 ? Number(trafficLimitGB) * 1024 * 1024 * 1024 : 0;
      
      let expiryTimestamp = selectedClient.expiry_time;
      if (expiryDays === -2) {
        if (!customExpiryDate) {
          setModalError(getTranslation(lang, 'custom_exp_date_required'));
          return;
        }
        expiryTimestamp = new Date(customExpiryDate).getTime();
      } else if (expiryDays === -3) {
        if (!customExpiryDays || isNaN(Number(customExpiryDays)) || Number(customExpiryDays) <= 0) {
          setModalError(getTranslation(lang, 'custom_exp_days_required'));
          return;
        }
        expiryTimestamp = Date.now() + Number(customExpiryDays) * 24 * 60 * 60 * 1000;
      } else if (expiryDays > 0) {
        expiryTimestamp = Date.now() + expiryDays * 24 * 60 * 60 * 1000;
      } else if (expiryDays === -1) {
        expiryTimestamp = 0;
      }

      const payload = {
        enable,
        expiry_time: expiryTimestamp,
        total: limitBytes,
        sub_id: selectedClient.sub_id,
        flow,
        inbound_ids: selectedInbounds,
        limit_ip: limitIp !== '' ? Number(limitIp) : 0
      };

      const response = await fetch(`${apiBase}/reseller/clients/${selectedClient.email}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Failed to update config');
      }

      setIsEditModalOpen(false);
      resetForm();
      fetchData();
    } catch (err: any) {
      setModalError(getCleanErrorMessage(err.message, lang));
    }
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
      const response = await fetch(`${apiBase}/reseller/clients/${email}`, {
        method: 'DELETE',
        headers
      });

      if (!response.ok) {
        throw new Error('Failed to delete configuration');
      }

      fetchData();
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleResetTraffic = (email: string) => {
    setConfirmModal({
      isOpen: true,
      title: getTranslation(lang, 'reset_traffic_title'),
      message: getTranslation(lang, 'reset_traffic_msg', { email }),
      onConfirm: () => executeResetTraffic(email)
    });
  };

  const executeResetTraffic = async (email: string) => {
    try {
      const response = await fetch(`${apiBase}/reseller/clients/${email}/reset`, {
        method: 'POST',
        headers
      });

      if (!response.ok) {
        throw new Error('Failed to reset traffic');
      }

      fetchData();
    } catch (err: any) {
      setError(getCleanErrorMessage(err.message, lang));
    }
  };

  const handleCopy = (text: string, id: string) => {
    copyToClipboard(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const openAddModal = () => {
    resetForm();
    setClientUuid(generateUUID());
    
    // Apply dynamic defaults based on smart rules
    setExpiryDays(allowedExpiry.includes(30) ? 30 : (allowedExpiry[0] !== undefined ? allowedExpiry[0] : -1));
    setTrafficLimitGB(allowedTraffic.includes(0) ? '' : (allowedTraffic.filter((v: number) => v !== 0)[0] || ''));
    setLimitIp(allowedIps.includes(0) ? '0' : (allowedIps.filter((v: number) => v !== 0)[0] || '1'));
    
    if (stats?.is_active) {
      const allowedIds = getResellerAllowedInboundIds();
      if (allowedIds.length > 0) {
        setSelectedInbounds([allowedIds[0]]);
      }
    }
    setIsAddModalOpen(true);
  };

  const openEditModal = (c: ClientConfig) => {
    setSelectedClient(c);
    setEmail(c.email);
    setClientUuid(c.id);
    
    const cTraffic = c.total > 0 ? c.total / (1024 * 1024 * 1024) : 0;
    // Set traffic appropriately based on rules
    if (!allowedTraffic.includes(0) && !allowedTraffic.includes(cTraffic)) {
        // If current value is not in allowed list, force it to closest allowed
        setTrafficLimitGB(allowedTraffic.filter((v: number) => v !== 0)[0] || '');
    } else {
        setTrafficLimitGB(cTraffic === 0 ? '' : cTraffic);
    }
    
    if (c.expiry_time > 0) {
      setExpiryDays(-2); 
      const localDate = new Date(c.expiry_time);
      const offset = localDate.getTimezoneOffset();
      const localISO = new Date(localDate.getTime() - offset * 60 * 1000).toISOString().substring(0, 16);
      setCustomExpiryDate(localISO);
    } else {
      setExpiryDays(-1); 
      setCustomExpiryDate('');
    }
    setFlow(c.flow);
    setSelectedInbounds(c.inbound_ids);
    setEnable(c.enable);
    
    if (!allowedIps.includes(0) && !allowedIps.includes(c.limit_ip || 0)) {
        setLimitIp(allowedIps.filter((v: number) => v !== 0)[0] || '1');
    } else {
        setLimitIp(c.limit_ip || '0');
    }
    
    setIsEditModalOpen(true);
  };

  const getResellerAllowedInboundIds = (): number[] => {
    return inbounds.map(ib => ib.id);
  };

  const resetForm = () => {
    setEmail('');
    setClientUuid('');
    setTrafficLimitGB('');
    setLimitIp('0');
    setExpiryDays(30);
    setCustomExpiryDays('');
    setCustomExpiryDate('');
    setFlow('');
    setSelectedInbounds([]);
    setEnable(true);
    setSelectedClient(null);
    setModalError('');
  };

  // Filter client configs based on search query & advanced status
  const filteredClients = clients.filter(c => {
    const matchesSearch = c.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          c.id.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    const isExpired = c.expiry_time > 0 && c.expiry_time < Date.now();
    const isActive = c.enable && !isExpired;

    switch (statusFilter) {
      case 'online':
        return c.is_online;
      case 'offline':
        return !c.is_online;
      case 'active':
        return isActive;
      case 'disabled':
        return !c.enable;
      case 'expired':
        return isExpired;
      case 'all':
      default:
        return true;
    }
  });

  // Sort filtered clients
  const sortedClients = [...filteredClients].sort((a, b) => {
    if (!sortKey) return 0;
    
    let comparison = 0;
    if (sortKey === 'email') {
      comparison = a.email.localeCompare(b.email);
    } else if (sortKey === 'traffic') {
      comparison = a.total_used - b.total_used;
    } else if (sortKey === 'expiry') {
      const expA = a.expiry_time <= 0 ? Infinity : a.expiry_time;
      const expB = b.expiry_time <= 0 ? Infinity : b.expiry_time;
      comparison = expA - expB;
    }
    
    return sortOrder === 'asc' ? comparison : -comparison;
  });

  const getSubscriptionLink = (subId: string) => {
    let base = window.location.origin;
    if (stats?.subscription_client_domain) {
      const dom = stats.subscription_client_domain.trim();
      base = dom.includes('://') ? dom : `https://${dom}`;
    } else if (window.location.port === '5173') {
      base = `http://${window.location.hostname}:8000`;
    }
    const path = stats?.subscription_path || 'sub';
    return `${base.replace(/\/$/, '')}/${path}/${subId}`;
  };

  if (loading && clients.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
        <div style={{ width: '40px', height: '40px', border: '3px solid rgba(99, 102, 241, 0.2)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%', animation: 'shimmer 1s infinite linear' }}></div>
      </div>
    );
  }

  const getExpiryDaysText = (dateStr: string | null) => {
    if (!dateStr) return getTranslation(lang, 'expires_never');
    const exp = new Date(dateStr);
    const now = new Date();
    const diff = exp.getTime() - now.getTime();
    if (diff <= 0) return getTranslation(lang, 'account_expired');
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    if (days === 1) return getTranslation(lang, 'expires_tomorrow');
    return getTranslation(lang, 'expires_in_days', { days });
  };

  const trafficUsedPercent = stats?.traffic_limit ? (stats.traffic_used / stats.traffic_limit) * 100 : 0;
  const clientLimitPercent = stats?.client_limit ? (stats.client_count / stats.client_limit) * 100 : 0;

  return (
    <div className="page-container">
      
      {/* Top Bar */}
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.5px' }}>
            {getTranslation(lang, 'welcome')}{lang === 'fa' ? '، ' : ', '}<span style={{ direction: 'ltr', display: 'inline-block' }}>{stats?.username}</span>
          </h1>
          <p style={{ color: 'var(--text-secondary)' }}>{getTranslation(lang, 'reseller_sub')}</p>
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

      {stats?.expiry_date && new Date(stats.expiry_date).getTime() - new Date().getTime() < 7 * 24 * 60 * 60 * 1000 && (
        <div className="glass-panel animate-slide-up" style={{ padding: '15px 20px', borderColor: 'var(--warning)', background: 'rgba(245, 158, 11, 0.08)', color: 'var(--warning)', marginBottom: '30px', display: 'flex', gap: '12px', alignItems: 'center' }}>
          <ShieldAlert size={20} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <span style={{ fontWeight: 600, fontSize: '14px' }}>{getTranslation(lang, 'reseller_expired_alert')}</span>
            <span style={{ fontSize: '13px', opacity: 0.9 }}>
              {getTranslation(lang, 'reseller_expired_desc', { days: getExpiryDaysText(stats.expiry_date) })}
            </span>
          </div>
        </div>
      )}

      {stats && stats.traffic_limit > 0 && trafficUsedPercent >= 90 && (
        <div className="glass-panel animate-slide-up" style={{ padding: '15px 20px', borderColor: 'var(--danger)', background: 'rgba(244, 63, 94, 0.08)', color: 'var(--danger)', marginBottom: '30px', display: 'flex', gap: '12px', alignItems: 'center' }}>
          <ShieldAlert size={20} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <span style={{ fontWeight: 600, fontSize: '14px' }}>
              {lang === 'fa' ? 'هشدار اتمام حجم ترافیک' : 'Bandwidth Quota Exhaustion Warning'}
            </span>
            <span style={{ fontSize: '13px', opacity: 0.9 }}>
              {lang === 'fa' 
                ? `شما ${Math.round(trafficUsedPercent)}٪ از کل حجم ترافیک اختصاص داده شده به خود را مصرف کرده‌اید. لطفا قبل از اتمام ترافیک با مدیریت تماس بگیرید.`
                : `You have consumed ${Math.round(trafficUsedPercent)}% of your allowed bandwidth. Please contact system owner to renew your quota.`}
            </span>
          </div>
        </div>
      )}

      {/* Stats Rings Grid */}
      <div className="stats-grid">
        
        {/* Bandwidth Quota */}
        <div className="glass-panel glass-panel-hover animate-slide-up stagger-1" style={{ padding: '25px', display: 'flex', gap: '20px', alignItems: 'center' }}>
          <div style={{ position: 'relative', width: '80px', height: '80px', flexShrink: 0 }}>
            <svg width="80" height="80" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="6" />
              <circle 
                cx="40" 
                cy="40" 
                r="34" 
                fill="none" 
                stroke="var(--accent-primary)" 
                strokeWidth="6" 
                strokeDasharray="213.6"
                strokeDashoffset={stats?.traffic_limit ? 213.6 - (213.6 * Math.min(trafficUsedPercent, 100)) / 100 : 0}
                strokeLinecap="round"
                transform="rotate(-90 40 40)"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
            </svg>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', fontSize: '13px', fontWeight: 600 }}>
              {stats?.traffic_limit ? `${Math.round(trafficUsedPercent)}%` : '∞'}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: 500 }}>{getTranslation(lang, 'bandwidth_consumed')}</span>
            <h3 style={{ fontSize: '20px', fontWeight: 700 }} className="tabular-nums">
              {stats ? formatBytes(stats.traffic_used, 2, lang) : formatBytes(0, 2, lang)}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {getTranslation(lang, 'limit_quota')}: {stats?.traffic_limit ? formatBytes(stats.traffic_limit, 2, lang) : getTranslation(lang, 'unlimited')}
            </span>
          </div>
        </div>

        {/* Configurations Quota */}
        <div className="glass-panel glass-panel-hover animate-slide-up stagger-2" style={{ padding: '25px', display: 'flex', gap: '20px', alignItems: 'center' }}>
          <div style={{ position: 'relative', width: '80px', height: '80px', flexShrink: 0 }}>
            <svg width="80" height="80" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="6" />
              <circle 
                cx="40" 
                cy="40" 
                r="34" 
                fill="none" 
                stroke="var(--accent-secondary)" 
                strokeWidth="6" 
                strokeDasharray="213.6"
                strokeDashoffset={stats?.client_limit ? 213.6 - (213.6 * Math.min(clientLimitPercent, 100)) / 100 : 0}
                strokeLinecap="round"
                transform="rotate(-90 40 40)"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
            </svg>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', fontSize: '13px', fontWeight: 600 }}>
              {stats?.client_limit ? `${Math.round(clientLimitPercent)}%` : '∞'}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <div>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: 500 }}>{getTranslation(lang, 'created_configs')}</span>
            </div>
            <h3 style={{ fontSize: '20px', fontWeight: 700 }} className="tabular-nums">
              {stats?.client_count || 0}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {getTranslation(lang, 'max_limit')}: {stats?.client_limit ? `${stats.client_limit} ${getTranslation(lang, 'configs_unit')}` : getTranslation(lang, 'unlimited')}
            </span>
          </div>
        </div>

        {/* Active Online Clients */}
        <div className="glass-panel glass-panel-hover animate-slide-up stagger-3" style={{ padding: '25px', display: 'flex', gap: '15px', alignItems: 'center' }}>
          <div style={{
            padding: '12px',
            borderRadius: '50%',
            background: 'rgba(16, 185, 129, 0.1)',
            color: 'var(--success)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Users size={24} />
          </div>
          <div style={{ textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{getTranslation(lang, 'active_online_clients')}</span>
            <h3 style={{ fontSize: '20px', fontWeight: 700, marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="glow-dot glow-dot-online" style={{ width: '8px', height: '8px' }}></span>
              {stats?.online_count || 0}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {getTranslation(lang, 'active_tunnels')}
            </span>
          </div>
        </div>

        {/* Panel Sync status */}
        <div className="glass-panel glass-panel-hover animate-slide-up stagger-4" style={{ padding: '25px', display: 'flex', gap: '15px', alignItems: 'center' }}>
          <div style={{
            padding: '12px',
            borderRadius: '50%',
            background: stats?.panel_connected ? 'rgba(16, 185, 129, 0.1)' : 'rgba(244, 63, 94, 0.1)',
            color: stats?.panel_connected ? 'var(--success)' : 'var(--danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            {stats?.panel_connected ? <Wifi size={24} /> : <WifiOff size={24} />}
          </div>
          <div style={{ textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{getTranslation(lang, 'server_sync_status')}</span>
            <h3 style={{ fontSize: '18px', fontWeight: 600, marginTop: '2px' }}>
              {stats?.panel_connected ? getTranslation(lang, 'synchronized') : getTranslation(lang, 'sync_error')}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {stats?.panel_connected ? getTranslation(lang, 'xui_online') : getTranslation(lang, 'contact_owner')}
            </span>
          </div>
        </div>

        {/* Account Expiry */}
        <div className="glass-panel glass-panel-hover animate-slide-up stagger-5" style={{ padding: '25px', display: 'flex', gap: '15px', alignItems: 'center' }}>
          <div style={{
            padding: '12px',
            borderRadius: '50%',
            background: stats?.expiry_date && new Date(stats.expiry_date) < new Date() ? 'rgba(244, 63, 94, 0.1)' : 'rgba(168, 85, 247, 0.1)',
            color: stats?.expiry_date && new Date(stats.expiry_date) < new Date() ? 'var(--danger)' : '#a855f7',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Calendar size={24} />
          </div>
          <div style={{ textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{getTranslation(lang, 'reseller_expiry')}</span>
            <h3 style={{ fontSize: '18px', fontWeight: 600, marginTop: '2px', color: stats?.expiry_date && new Date(stats.expiry_date) < new Date() ? 'var(--danger)' : '#fff' }}>
              {stats?.expiry_date ? formatDate(stats.expiry_date, lang) : getTranslation(lang, 'permanent')}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {stats?.expiry_date ? getExpiryDaysText(stats.expiry_date) : getTranslation(lang, 'expires_never')}
            </span>
          </div>
        </div>
      </div>

      {/* News Board (Broadcasting from Owner) */}
      {news.length > 0 && (
        <div className="glass-panel animate-slide-up stagger-4" style={{ padding: '20px 25px', marginBottom: '30px', display: 'flex', gap: '15px', alignItems: 'flex-start', background: 'rgba(99, 102, 241, 0.05)', borderColor: 'rgba(99, 102, 241, 0.15)' }}>
          <Megaphone size={20} color="var(--accent-primary)" style={{ flexShrink: 0, marginTop: '3px' }} />
          <div style={{ flexGrow: 1, textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--accent-primary)', marginBottom: '5px' }}>{getTranslation(lang, 'admin_announcement')}</h4>
            <p style={{ fontSize: '13.5px', color: 'var(--text-primary)', lineHeight: 1.4 }}>{news[0].message}</p>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block', marginTop: '5px' }}>{getTranslation(lang, 'posted')} {formatDate(news[0].created_at, lang)}</span>
          </div>
        </div>
      )}

      {/* Configs Table Panel */}
      <div className="glass-panel animate-slide-up stagger-5" style={{ padding: '30px' }}>
        
        {/* Actions header bar */}
        <div className="table-header-bar">
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <h2 style={{ fontSize: '22px', fontWeight: 600 }}>{getTranslation(lang, 'configurations')}</h2>
            <span style={{ fontSize: '12px', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '10px', color: 'var(--text-secondary)' }}>
              {getTranslation(lang, 'total_configs', { count: filteredClients.length })}
            </span>
          </div>
          
          <div className="table-actions-bar">
            {/* Search Input */}
            <div style={{ position: 'relative', flexGrow: 1 }}>
              <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex' }}>
                <Search size={16} />
              </span>
              <input 
                type="text" 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={getTranslation(lang, 'search_placeholder')}
                style={{
                  width: '100%',
                  padding: '8px 12px 8px 32px',
                  background: 'rgba(9, 10, 16, 0.4)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: 'var(--radius-sm)',
                  color: '#fff',
                  fontSize: '14px',
                  outline: 'none'
                }}
              />
            </div>

            {/* Status Filter Dropdown */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              style={{
                padding: '8px 12px',
                background: 'rgba(9, 10, 16, 0.4)',
                border: '1px solid var(--border-glass)',
                borderRadius: 'var(--radius-sm)',
                color: '#fff',
                fontSize: '13px',
                cursor: 'pointer',
                height: '38px'
              }}
            >
              <option value="all">{getTranslation(lang, 'filter_all')}</option>
              <option value="online">{getTranslation(lang, 'filter_online')}</option>
              <option value="offline">{getTranslation(lang, 'filter_offline')}</option>
              <option value="active">{getTranslation(lang, 'filter_active')}</option>
              <option value="disabled">{getTranslation(lang, 'filter_disabled')}</option>
              <option value="expired">{getTranslation(lang, 'filter_expired')}</option>
            </select>

            {/* Sort Key Dropdown */}
            <select
              value={sortKey || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') {
                  setSortKey(null);
                } else {
                  setSortKey(val as any);
                }
              }}
              style={{
                padding: '8px 12px',
                background: 'rgba(9, 10, 16, 0.4)',
                border: '1px solid var(--border-glass)',
                borderRadius: 'var(--radius-sm)',
                color: '#fff',
                fontSize: '13px',
                cursor: 'pointer',
                height: '38px'
              }}
            >
              <option value="">{getTranslation(lang, 'sort_by')}</option>
              <option value="email">{getTranslation(lang, 'sort_name')}</option>
              <option value="traffic">{getTranslation(lang, 'sort_traffic')}</option>
              <option value="expiry">{getTranslation(lang, 'sort_expiry')}</option>
            </select>

            {/* Sort Order Toggle */}
            {sortKey && (
              <button
                onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                style={{
                  padding: '8px 12px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--text-secondary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  height: '38px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {sortOrder === 'asc' ? '↑' : '↓'}
              </button>
            )}
            <div style={{ display: 'flex', gap: '10px', position: 'relative' }}>
              <div style={{ position: 'relative' }}>
                <button 
                  onClick={() => setIsToolsOpen(!isToolsOpen)}
                  className="btn-secondary"
                  style={{
                    padding: '9px 18px',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13.5px',
                    flexShrink: 0,
                    cursor: 'pointer',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid var(--border-glass)'
                  }}
                >
                  <span>{lang === 'fa' ? 'ابزارها' : 'Tools'}</span>
                  <span style={{ fontSize: '9px', opacity: 0.7 }}>▼</span>
                </button>
                
                {isToolsOpen && (
                  <div className="glass-panel" style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: lang === 'fa' ? 'auto' : 0,
                    left: lang === 'fa' ? 0 : 'auto',
                    zIndex: 50,
                    minWidth: '170px',
                    padding: '6px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
                    border: '1px solid var(--border-glass-bright)',
                    background: 'rgba(10, 12, 22, 0.96)',
                    borderRadius: '8px'
                  }}>
                    <button 
                      onClick={() => { setIsToolsOpen(false); openBatchModal(); }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-primary)',
                        padding: '10px 14px',
                        textAlign: lang === 'fa' ? 'right' : 'left',
                        cursor: 'pointer',
                        fontSize: '13px',
                        borderRadius: '6px',
                        width: '100%',
                        display: 'block'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
                    >
                      {lang === 'fa' ? 'ایجاد گروهی اکانت' : 'Batch Create'}
                    </button>
                    
                    <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                    
                    <button 
                      onClick={handleExportJSON}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-primary)',
                        padding: '10px 14px',
                        textAlign: lang === 'fa' ? 'right' : 'left',
                        cursor: 'pointer',
                        fontSize: '13px',
                        borderRadius: '6px',
                        width: '100%',
                        display: 'block'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
                    >
                      {lang === 'fa' ? 'خروجی بکاپ (JSON)' : 'Export JSON'}
                    </button>
                    <button 
                      onClick={handleExportCSV}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-primary)',
                        padding: '10px 14px',
                        textAlign: lang === 'fa' ? 'right' : 'left',
                        cursor: 'pointer',
                        fontSize: '13px',
                        borderRadius: '6px',
                        width: '100%',
                        display: 'block'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
                    >
                      {lang === 'fa' ? 'خروجی اکسل (CSV)' : 'Export CSV'}
                    </button>
                    
                    <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                    
                    <label 
                      style={{
                        color: 'var(--text-primary)',
                        padding: '10px 14px',
                        textAlign: lang === 'fa' ? 'right' : 'left',
                        cursor: 'pointer',
                        fontSize: '13px',
                        borderRadius: '6px',
                        display: 'block',
                        margin: 0
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
                    >
                      {lang === 'fa' ? 'بازیابی بکاپ (Import)' : 'Import Backup'}
                      <input 
                        type="file" 
                        accept=".json"
                        onChange={handleFileImportClick}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>
                )}
              </div>

              <button 
                onClick={openAddModal}
                className="btn-glow"
                style={{
                  padding: '9px 18px',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13.5px',
                  flexShrink: 0
                }}
              >
                <Plus size={16} />
                {getTranslation(lang, 'create_config')}
              </button>
            </div>
          </div>
        </div>

        {/* Configs table */}
        {sortedClients.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-secondary)' }}>
            {searchQuery ? getTranslation(lang, 'no_configs_match') : getTranslation(lang, 'no_vpn_configs')}
          </div>
        ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="cyber-table" style={{ minWidth: '920px' }}>
              <thead>
                <tr>
                  <th style={{ width: '40px', padding: '12px 16px', textAlign: 'center' }}>
                    <input 
                      type="checkbox"
                      checked={sortedClients.length > 0 && sortedClients.every(c => selectedEmails.includes(c.email))}
                      onChange={() => toggleSelectAll(sortedClients)}
                      style={{ cursor: 'pointer' }}
                    />
                  </th>
                  <th style={{ cursor: 'pointer', userSelect: 'none', textAlign: lang === 'fa' ? 'right' : 'left' }} onClick={() => {
                    setSortKey('email');
                    setSortOrder(prev => sortKey === 'email' && prev === 'asc' ? 'desc' : 'asc');
                  }}>
                    {getTranslation(lang, 'email_uuid')} {sortKey === 'email' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th>{getTranslation(lang, 'status')}</th>
                  <th>{getTranslation(lang, 'ip_limit_label')}</th>
                  <th style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => {
                    setSortKey('traffic');
                    setSortOrder(prev => sortKey === 'traffic' && prev === 'asc' ? 'desc' : 'asc');
                  }}>
                    {getTranslation(lang, 'traffic_usage')} {sortKey === 'traffic' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => {
                    setSortKey('expiry');
                    setSortOrder(prev => sortKey === 'expiry' && prev === 'asc' ? 'desc' : 'asc');
                  }}>
                    {getTranslation(lang, 'expiry')} {sortKey === 'expiry' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th>{getTranslation(lang, 'subscription_link')}</th>
                  <th style={{ textAlign: 'right' }}>{getTranslation(lang, 'actions')}</th>
                </tr>
              </thead>
              <tbody>
                {sortedClients.map((c) => {
                  const usagePercent = c.total > 0 ? (c.total_used / c.total) * 100 : 0;
                  const isExpired = c.expiry_time > 0 && c.expiry_time < Date.now();
                  const subUrl = getSubscriptionLink(c.sub_id);
                  const isSelected = selectedEmails.includes(c.email);
                  
                  return (
                    <tr key={c.email} style={{ fontSize: '14px', background: isSelected ? 'rgba(99, 102, 241, 0.08)' : undefined }}>
                      <td style={{ padding: '16px 16px', textAlign: 'center' }}>
                        <input 
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectClient(c.email)}
                          style={{ cursor: 'pointer', width: '15px', height: '15px', accentColor: 'var(--accent-primary)' }}
                        />
                      </td>
                      <td style={{ padding: '16px 16px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
                          <span style={{ fontWeight: 700, color: '#fff' }}>{c.email}</span>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono' }}>
                            {c.id.length > 24 ? `${c.id.substring(0, 24)}...` : c.id}
                          </span>
                        </div>
                      </td>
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
                            
                            {((c as any).sync_status === 'PENDING' || (c as any).sync_status === 'SYNCING') && (
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '10px',
                                fontSize: '10px',
                                fontWeight: 600,
                                background: 'rgba(245, 158, 11, 0.08)',
                                border: '1px solid rgba(245, 158, 11, 0.2)',
                                color: 'var(--warning)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px'
                              }}>
                                <div style={{
                                  width: '6px',
                                  height: '6px',
                                  borderRadius: '50%',
                                  background: 'var(--warning)',
                                  boxShadow: '0 0 8px var(--warning)',
                                  animation: 'pulse-yellow 2s infinite'
                                }} />
                                {lang === 'fa' ? 'در حال همگام‌سازی' : 'Syncing'}
                              </span>
                            )}
                            {(c as any).sync_status === 'FAILED' && (
                              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                <span 
                                  title={`[${(c as any).sync_error_code || 'ERROR'}] ${(c as any).sync_error || "Synchronization error"}`}
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    fontSize: '10px',
                                    fontWeight: 600,
                                    background: 'rgba(244, 63, 94, 0.08)',
                                    border: '1px solid rgba(244, 63, 94, 0.2)',
                                    color: 'var(--danger)',
                                    cursor: 'help',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px'
                                  }}
                                >
                                  <div style={{
                                    width: '6px',
                                    height: '6px',
                                    borderRadius: '50%',
                                    background: 'var(--danger)',
                                    boxShadow: '0 0 8px var(--danger)',
                                    animation: 'pulse-red 2s infinite'
                                  }} />
                                  {lang === 'fa' ? 'خطای همگام‌سازی' : 'Sync Error'}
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
                                    padding: '3px 6px',
                                    borderRadius: '4px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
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
                                className={`apex-progress-fill ${usagePercent > 90 ? 'danger' : usagePercent > 70 ? 'warning' : 'success'}`}
                                style={{ width: `${Math.min(usagePercent, 100)}%` }}
                              ></div>
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '16px 16px', fontSize: '13px', color: isExpired ? 'var(--danger)' : 'inherit', fontWeight: 500 }}>
                        {formatTimestamp(c.expiry_time, lang)}
                      </td>
                      <td style={{ padding: '16px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center' }}>
                          <button
                            onClick={() => handleCopy(subUrl, c.sub_id)}
                            style={{
                              background: copiedText === c.sub_id ? 'rgba(16, 185, 129, 0.08)' : 'rgba(255, 255, 255, 0.03)',
                              border: '1px solid',
                              borderColor: copiedText === c.sub_id ? 'rgba(16, 185, 129, 0.2)' : 'var(--border-glass)',
                              color: copiedText === c.sub_id ? 'var(--success)' : 'var(--text-secondary)',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontSize: '12px',
                              fontWeight: 600,
                              transition: 'all var(--transition-fast)'
                            }}
                            onMouseEnter={(e) => {
                              if (copiedText !== c.sub_id) {
                                e.currentTarget.style.color = '#fff';
                                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (copiedText !== c.sub_id) {
                                e.currentTarget.style.color = 'var(--text-secondary)';
                                e.currentTarget.style.borderColor = 'var(--border-glass)';
                              }
                            }}
                          >
                            {copiedText === c.sub_id ? (
                              <>
                                <Check size={13} />
                                {getTranslation(lang, 'copied')}
                              </>
                            ) : (
                              <>
                                <Copy size={13} />
                                {getTranslation(lang, 'copy_sub_link')}
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: '16px 16px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button 
                            onClick={() => {
                              setQrModalClient(c);
                              setIsQrModalOpen(true);
                              setQrTab('sub');
                              fetchClientLinks(c.email);
                            }}
                            title={getTranslation(lang, 'qr_config_tooltip')}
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
                              e.currentTarget.style.color = 'var(--accent-secondary)';
                              e.currentTarget.style.borderColor = 'rgba(6, 182, 212, 0.2)';
                              e.currentTarget.style.background = 'rgba(6, 182, 212, 0.08)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.color = 'var(--text-secondary)';
                              e.currentTarget.style.borderColor = 'var(--border-glass)';
                              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
                            }}
                          >
                            <QrCode size={14} />
                          </button>
                          <button 
                            onClick={() => handleResetTraffic(c.email)}
                            title={getTranslation(lang, 'reset_traffic_tooltip')}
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
                              e.currentTarget.style.color = 'var(--accent-secondary)';
                              e.currentTarget.style.borderColor = 'rgba(6, 182, 212, 0.2)';
                              e.currentTarget.style.background = 'rgba(6, 182, 212, 0.08)';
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
                            onClick={() => openEditModal(c)}
                            title={getTranslation(lang, 'edit_config_tooltip')}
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
                            onClick={() => handleDeleteClient(c.email)}
                            title={getTranslation(lang, 'delete_config_tooltip')}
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
      </div>

      {/* Floating Bulk Actions Bar */}
      <div className={`bulk-actions-bar ${selectedEmails.length > 0 ? 'active' : ''}`} style={{
        position: 'fixed',
        bottom: '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        gap: '20px',
        padding: '12px 24px',
        background: 'rgba(8, 10, 18, 0.85)',
        backdropFilter: 'blur(20px)',
        border: '1px solid var(--border-glass-bright)',
        borderRadius: 'var(--radius-md)',
        boxShadow: '0 20px 40px rgba(0,0,0,0.6), 0 0 25px rgba(99, 102, 241, 0.1)',
        opacity: selectedEmails.length > 0 ? 1 : 0,
        pointerEvents: selectedEmails.length > 0 ? 'auto' : 'none',
        transition: 'all 300ms cubic-bezier(0.34, 1.56, 0.64, 1)'
      }}>
        <span style={{ fontSize: '13.5px', fontWeight: 600, color: '#fff', whiteSpace: 'nowrap' }} className="tabular-nums">
          {selectedEmails.length} {lang === 'fa' ? 'انتخاب شده' : 'selected'}
        </span>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            onClick={() => handleBulkStatus(true)}
            className="btn-secondary"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            {getTranslation(lang, 'bulk_enable')}
          </button>
          <button
            onClick={() => handleBulkStatus(false)}
            className="btn-secondary"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            {getTranslation(lang, 'bulk_disable')}
          </button>
          <button
            onClick={() => {
              setConfirmModal({
                isOpen: true,
                title: lang === 'fa' ? 'تصفیه ترافیک گروهی' : 'Reset Traffic for Selected',
                message: lang === 'fa' ? 'آیا از ریست کردن مصرف ترافیک کلاینت‌های انتخاب شده مطمئن هستید؟' : 'Are you sure you want to reset traffic usage for all selected clients?',
                onConfirm: () => handleBulkAction('reset_traffic')
              });
            }}
            className="btn-secondary"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            {lang === 'fa' ? 'ریست ترافیک' : 'Reset Traffic'}
          </button>
          <button
            onClick={() => {
              setBulkExpiryDays(allowedExpiry.includes(30) ? 30 : (allowedExpiry[0] !== undefined ? allowedExpiry[0] : 0));
              setBulkCustomExpiryDays('');
              setBulkCustomExpiryDate('');
              setBulkActionType('set_expiry');
              setIsBulkEditModalOpen(true);
            }}
            className="btn-secondary"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            {lang === 'fa' ? 'تغییر انقضا' : 'Set Expiry'}
          </button>
          <button
            onClick={() => {
              setBulkTrafficGB(allowedTraffic.includes(0) ? '50' : (allowedTraffic.filter((v: number) => v !== 0)[0] || ''));
              setBulkActionType('set_quota');
              setIsBulkEditModalOpen(true);
            }}
            className="btn-secondary"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            {lang === 'fa' ? 'تغییر ترافیک' : 'Set Traffic'}
          </button>
          <button
            onClick={() => {
              const allowedIds = getResellerAllowedInboundIds();
              setBulkSelectedInbounds(allowedIds.length > 0 ? [allowedIds[0]] : []);
              setBulkActionType('change_inbounds');
              setIsBulkEditModalOpen(true);
            }}
            className="btn-secondary"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            {lang === 'fa' ? 'انتقال پروتکل' : 'Migrate Protocol'}
          </button>
          <button
            onClick={handleBulkDelete}
            className="btn-glow"
            disabled={bulkLoading}
            style={{ padding: '6px 12px', fontSize: '12px', background: 'var(--danger)', boxShadow: '0 0 10px rgba(244, 63, 94, 0.2)' }}
          >
            {getTranslation(lang, 'bulk_delete')}
          </button>
        </div>
      </div>

      {/* --- CREATE / EDIT CLIENT CONFIG MODAL --- */}
      {(isAddModalOpen || isEditModalOpen) && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '520px',
            textAlign: lang === 'fa' ? 'right' : 'left'
          }}>
            <button 
              onClick={() => { setIsAddModalOpen(false); setIsEditModalOpen(false); resetForm(); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
            
            <h2 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '20px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Terminal size={20} color="var(--accent-primary)" />
              {getTranslation(lang, isAddModalOpen ? 'create_vpn_config' : 'edit_vpn_config')}
            </h2>

            <form onSubmit={isAddModalOpen ? handleCreateClient : handleUpdateClient} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'client_name_label')}</label>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <input 
                    type="text" 
                    value={email}
                    onChange={(e) => setEmail(e.target.value.replace(/\s+/g, ''))}
                    disabled={isEditModalOpen}
                    placeholder={lang === 'fa' ? 'برای مثال clientname' : 'e.g. clientname'}
                    style={{
                      flexGrow: 1,
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none',
                      height: '38px'
                    }}
                  />
                  {!isEditModalOpen && (
                    <button
                      type="button"
                      onClick={() => setEmail('user-' + Math.random().toString(36).substring(2, 6))}
                      className="btn-secondary"
                      style={{
                        padding: '0 15px',
                        height: '38px',
                        fontSize: '12.5px',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                      title={lang === 'fa' ? 'تولید نام تصادفی' : 'Generate Random Name'}
                    >
                      <RefreshCw size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'client_id_label')}</label>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <input 
                    type="text" 
                    value={clientUuid}
                    onChange={(e) => setClientUuid(e.target.value)}
                    placeholder="Leave empty to auto-generate"
                    style={{
                      flexGrow: 1,
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none',
                      fontFamily: 'JetBrains Mono',
                      fontSize: '13.5px',
                      height: '38px'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setClientUuid(generateUUID())}
                    className="btn-secondary"
                    style={{
                      padding: '0 15px',
                      height: '38px',
                      fontSize: '12.5px',
                      flexShrink: 0
                    }}
                  >
                    {getTranslation(lang, 'regenerate')}
                  </button>
                </div>
              </div>

              <div className="form-grid-2col">
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'traffic_limit_label')}</label>
                  {allowedTraffic.includes(0) ? (
                    <>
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
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'unlimited_hint')}</span>
                    </>
                  ) : (
                    <select
                      value={trafficLimitGB}
                      onChange={(e) => setTrafficLimitGB(e.target.value)}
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
                      {allowedTraffic.filter((v: number) => v !== 0).map((v: number) => (
                        <option key={`traf-${v}`} value={v}>{v} GB</option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'expiration_label')}</label>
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
                    {allowedExpiry.includes(1) && <option value={1}>1 {lang === 'fa' ? 'روزه' : 'Day'}</option>}
                    {allowedExpiry.includes(3) && <option value={3}>3 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(7) && <option value={7}>7 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(15) && <option value={15}>15 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(30) && <option value={30}>30 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(60) && <option value={60}>60 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(90) && <option value={90}>90 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(180) && <option value={180}>180 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(365) && <option value={365}>365 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                    {allowedExpiry.includes(0) && <option value={-3}>{getTranslation(lang, 'custom_days_opt')}</option>}
                    {allowedExpiry.includes(0) && <option value={-2}>{getTranslation(lang, 'custom_date_opt')}</option>}
                    {allowedExpiry.includes(0) && <option value={-1}>{getTranslation(lang, 'permanent_opt')}</option>}
                  </select>

                  <div style={{ display: 'flex', gap: '4px', marginTop: '6px' }}>
                    {allowedExpiry.includes(30) && (
                      <button
                        type="button"
                        onClick={() => { setExpiryDays(30); setCustomExpiryDays(''); setCustomExpiryDate(''); }}
                        className="btn-secondary"
                        style={{
                          padding: '4px 6px', fontSize: '11px', flexGrow: 1,
                          border: expiryDays === 30 ? '1px solid var(--accent-primary)' : undefined,
                          background: expiryDays === 30 ? 'rgba(99, 102, 241, 0.12)' : undefined,
                        }}
                      >+30</button>
                    )}
                    {allowedExpiry.includes(90) && (
                      <button
                        type="button"
                        onClick={() => { setExpiryDays(90); setCustomExpiryDays(''); setCustomExpiryDate(''); }}
                        className="btn-secondary"
                        style={{
                          padding: '4px 6px', fontSize: '11px', flexGrow: 1,
                          border: expiryDays === 90 ? '1px solid var(--accent-primary)' : undefined,
                          background: expiryDays === 90 ? 'rgba(99, 102, 241, 0.12)' : undefined,
                        }}
                      >+90</button>
                    )}
                    {allowedExpiry.includes(0) && (
                      <button
                        type="button"
                        onClick={() => { setExpiryDays(-1); setCustomExpiryDays(''); setCustomExpiryDate(''); }}
                        className="btn-secondary"
                        style={{
                          padding: '4px 6px', fontSize: '11px', flexGrow: 1.5,
                          border: expiryDays === -1 ? '1px solid var(--accent-primary)' : undefined,
                          background: expiryDays === -1 ? 'rgba(99, 102, 241, 0.12)' : undefined,
                          whiteSpace: 'nowrap'
                        }}
                      >{getTranslation(lang, 'permanent')}</button>
                    )}
                  </div>
                </div>
              </div>

              <div className="form-grid-2col">
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{getTranslation(lang, 'ip_limit_label')}</label>
                  {allowedIps.includes(0) ? (
                    <>
                      <input 
                        type="number" 
                        value={limitIp}
                        onChange={(e) => setLimitIp(e.target.value)}
                        placeholder="0"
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
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'ip_limit_hint')}</span>
                    </>
                  ) : (
                    <select
                      value={limitIp}
                      onChange={(e) => setLimitIp(e.target.value)}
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
                      {allowedIps.filter((v: number) => v !== 0).map((v: number) => (
                        <option key={`ip-${v}`} value={v}>{v} {lang === 'fa' ? 'کاربر' : 'Users'}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div></div>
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
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>{getTranslation(lang, 'select_inbound_protocol')}</label>
                {inbounds.length === 0 ? (
                  <div style={{ color: 'var(--danger)', fontSize: '12px' }}>
                    {getTranslation(lang, 'no_protocols_error')}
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
                          onClick={() => {
                            setSelectedInbounds(prev => 
                              prev.includes(ib.id) ? prev.filter(x => x !== ib.id) : [...prev, ib.id]
                            );
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            cursor: 'pointer',
                            fontSize: '13.5px',
                            color: isSelected ? '#fff' : 'var(--text-secondary)'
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
                  id="clientEnable"
                  checked={enable}
                  onChange={(e) => setEnable(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="clientEnable" style={{ fontSize: '14px', cursor: 'pointer', fontWeight: 500 }}>{getTranslation(lang, 'config_enabled')}</label>
              </div>

              <button 
                type="submit" 
                className="btn-glow" 
                style={{ padding: '12px', borderRadius: 'var(--radius-sm)', marginTop: '15px' }}
              >
                {getTranslation(lang, isAddModalOpen ? 'create' : 'save_changes')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- BATCH CREATE MODAL --- */}
      {isBatchModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '540px',
            textAlign: lang === 'fa' ? 'right' : 'left'
          }}>
            <button 
              onClick={() => { setIsBatchModalOpen(false); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>
            
            <h2 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '20px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Terminal size={20} color="var(--accent-primary)" />
              {lang === 'fa' ? 'ایجاد گروهی اکانت VPN' : 'Batch Create VPN Configs'}
            </h2>
            
            {modalError && (
              <div className="form-error-banner" style={{ background: 'rgba(244, 63, 94, 0.1)', border: '1px solid rgba(244, 63, 94, 0.2)', padding: '12px', borderRadius: 'var(--radius-sm)', marginBottom: '15px', color: 'var(--danger)', fontSize: '13px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                <ShieldAlert size={16} />
                <span>{modalError}</span>
              </div>
            )}
            
            <form onSubmit={handleCreateBatchClient} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    {lang === 'fa' ? 'پیشوند نام کاربری (اختیاری)' : 'Username Prefix (Optional)'}
                  </label>
                  <input 
                    type="text" 
                    placeholder={lang === 'fa' ? 'مثلا: vpn' : 'e.g. vpn'}
                    value={batchPrefix}
                    onChange={(e) => setBatchPrefix(e.target.value.replace(/\s+/g, ''))}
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
                    {lang === 'fa' ? 'تعداد' : 'Count'}
                  </label>
                  <input 
                    type="number" 
                    min={1}
                    max={50}
                    value={batchCount}
                    onChange={(e) => setBatchCount(Math.min(50, Math.max(1, Number(e.target.value))))}
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none'
                    }}
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  {getTranslation(lang, 'traffic_limit_label')}
                </label>
                {allowedTraffic.includes(0) ? (
                  <>
                    <input 
                      type="number" 
                      placeholder="50"
                      value={batchTrafficGB}
                      onChange={(e) => setBatchTrafficGB(e.target.value)}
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
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'unlimited_hint')}</span>
                  </>
                ) : (
                  <select
                    value={batchTrafficGB}
                    onChange={(e) => setBatchTrafficGB(e.target.value)}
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
                    {allowedTraffic.filter((v: number) => v !== 0).map((v: number) => (
                      <option key={`btraf-${v}`} value={v}>{v} GB</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  {getTranslation(lang, 'expiration_label')}
                </label>
                <select 
                  value={batchExpiryDays}
                  onChange={(e) => setBatchExpiryDays(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: 'rgba(9, 10, 16, 0.8)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: 'var(--radius-sm)',
                    color: '#fff',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  {allowedExpiry.includes(1) && <option value={1}>1 {lang === 'fa' ? 'روزه' : 'Day'}</option>}
                  {allowedExpiry.includes(3) && <option value={3}>3 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(7) && <option value={7}>7 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(15) && <option value={15}>15 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(30) && <option value={30}>30 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(60) && <option value={60}>60 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(90) && <option value={90}>90 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(180) && <option value={180}>180 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(365) && <option value={365}>365 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                  {allowedExpiry.includes(0) && <option value={-3}>{getTranslation(lang, 'custom_days_opt')}</option>}
                  {allowedExpiry.includes(0) && <option value={-2}>{getTranslation(lang, 'custom_date_opt')}</option>}
                  {allowedExpiry.includes(0) && <option value={0}>{getTranslation(lang, 'permanent_opt')}</option>}
                </select>
              </div>

              {batchExpiryDays === -3 && (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    {getTranslation(lang, 'custom_exp_days')}
                  </label>
                  <input 
                    type="number" 
                    placeholder={getTranslation(lang, 'custom_exp_days_placeholder')}
                    value={batchCustomExpiryDays}
                    onChange={(e) => setBatchCustomExpiryDays(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none'
                    }}
                    required
                  />
                </div>
              )}

              {batchExpiryDays === -2 && (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    {getTranslation(lang, 'custom_exp_date')}
                  </label>
                  <input 
                    type="date" 
                    value={batchCustomExpiryDate}
                    onChange={(e) => setBatchCustomExpiryDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'rgba(9, 10, 16, 0.4)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: 'var(--radius-sm)',
                      color: '#fff',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                    required
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  {getTranslation(lang, 'ip_limit_label')}
                </label>
                {allowedIps.includes(0) ? (
                  <>
                    <input 
                      type="number" 
                      value={batchLimitIp}
                      onChange={(e) => setBatchLimitIp(e.target.value)}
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
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'ip_limit_hint')}</span>
                  </>
                ) : (
                  <select
                    value={batchLimitIp}
                    onChange={(e) => setBatchLimitIp(e.target.value)}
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
                    {allowedIps.filter((v: number) => v !== 0).map((v: number) => (
                      <option key={`bip-${v}`} value={v}>{v} {lang === 'fa' ? 'کاربر' : 'Users'}</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  {getTranslation(lang, 'select_inbound_protocol')}
                </label>
                {inbounds.length === 0 ? (
                  <div style={{ padding: '10px', background: 'rgba(244, 63, 94, 0.08)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(244, 63, 94, 0.15)', color: 'var(--danger)', fontSize: '12px' }}>
                    {getTranslation(lang, 'no_protocols_error')}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '150px', overflowY: 'auto', padding: '10px', background: 'rgba(0,0,0,0.2)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-glass)' }}>
                    {inbounds.map((ib) => {
                      const isSelected = batchSelectedInbounds.includes(ib.id);
                      return (
                        <div 
                          key={ib.id} 
                          onClick={() => {
                            setBatchSelectedInbounds(prev => 
                              prev.includes(ib.id) 
                                ? prev.filter(id => id !== ib.id) 
                                : [...prev, ib.id]
                            );
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '8px 10px',
                            borderRadius: '6px',
                            background: isSelected ? 'rgba(99, 102, 241, 0.12)' : 'transparent',
                            border: '1px solid',
                            borderColor: isSelected ? 'rgba(99, 102, 241, 0.3)' : 'transparent',
                            cursor: 'pointer',
                            fontSize: '12.5px',
                            color: isSelected ? '#fff' : 'var(--text-secondary)',
                            transition: 'all 150ms ease'
                          }}
                        >
                          <div style={{
                            width: '14px',
                            height: '14px',
                            border: '1px solid var(--border-glass-bright)',
                            borderRadius: '3px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: isSelected ? 'var(--accent-primary)' : 'transparent',
                            borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-glass-bright)'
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

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px' }}>
                <input 
                  type="checkbox" 
                  id="batchEnable"
                  checked={batchEnable}
                  onChange={(e) => setBatchEnable(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="batchEnable" style={{ fontSize: '14px', cursor: 'pointer', fontWeight: 500 }}>{getTranslation(lang, 'config_enabled')}</label>
              </div>

              <button 
                type="submit" 
                className="btn-glow" 
                style={{ padding: '12px', borderRadius: 'var(--radius-sm)', marginTop: '10px' }}
              >
                {getTranslation(lang, 'create')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- JOB PROGRESS MODAL --- */}
      {isJobProgressOpen && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '460px',
            textAlign: 'center'
          }}>
            {jobStatus !== 'RUNNING' && jobStatus !== 'PENDING' && (
              <button 
                onClick={() => setIsJobProgressOpen(false)}
                style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            )}
            
            <h3 style={{ marginBottom: '15px', fontSize: '18px', fontWeight: 700 }}>
              {jobStatus === 'COMPLETED' && (lang === 'fa' ? 'عملیات با موفقیت انجام شد' : 'Operation Completed Successfully')}
              {jobStatus === 'FAILED' && (lang === 'fa' ? 'عملیات با خطا مواجه شد' : 'Operation Failed')}
              {(jobStatus === 'RUNNING' || jobStatus === 'PENDING') && (lang === 'fa' ? 'در حال اجرای عملیات در پس‌زمینه' : 'Executing Background Operation')}
            </h3>

            <div style={{ margin: '25px 0' }}>
              {(jobStatus === 'RUNNING' || jobStatus === 'PENDING') && (
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '15px' }}>
                  <RefreshCw size={36} className="animate-spin" style={{ color: 'var(--accent-secondary)', animation: 'shimmer 1.5s infinite linear' }} />
                </div>
              )}
              {jobStatus === 'COMPLETED' && (
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '15px', color: 'var(--success)' }}>
                  <div className="glow-dot glow-dot-online" style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid var(--success)' }}>
                    <Check size={22} />
                  </div>
                </div>
              )}
              {jobStatus === 'FAILED' && (
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '15px', color: 'var(--danger)' }}>
                  <div style={{ width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', background: 'rgba(244, 63, 94, 0.1)', border: '1px solid var(--danger)', boxShadow: '0 0 15px rgba(244, 63, 94, 0.3)', animation: 'pulse-red 2s infinite' }}>
                    <ShieldAlert size={22} />
                  </div>
                </div>
              )}

              <div className="apex-progress-track" style={{ height: '8px', margin: '15px 0 8px 0' }}>
                <div 
                  className={`apex-progress-fill ${jobStatus === 'FAILED' ? 'danger' : jobStatus === 'COMPLETED' ? 'success' : 'warning'}`}
                  style={{ width: `${jobProgress}%` }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--text-secondary)' }}>
                <span className="tabular-nums">{jobProgress}%</span>
                <span>{jobCompleted} / {jobTotal} {lang === 'fa' ? 'کانفیگ' : 'configs'}</span>
              </div>
            </div>

            {jobError && (
              <div style={{
                background: 'rgba(244, 63, 94, 0.08)',
                border: '1px solid rgba(244, 63, 94, 0.15)',
                borderRadius: '8px',
                padding: '12px',
                color: 'var(--danger)',
                fontSize: '12.5px',
                textAlign: 'left',
                maxHeight: '100px',
                overflowY: 'auto',
                marginBottom: '15px'
              }}>
                <strong>Error:</strong> {jobError}
              </div>
            )}

            {(jobStatus === 'COMPLETED' || jobStatus === 'FAILED') && (
              <button 
                onClick={() => setIsJobProgressOpen(false)}
                className="btn-secondary"
                style={{ width: '100%', padding: '10px', borderRadius: 'var(--radius-sm)' }}
              >
                {lang === 'fa' ? 'بستن' : 'Close'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* --- BULK EDIT MODAL --- */}
      {isBulkEditModalOpen && bulkActionType && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '500px',
            textAlign: lang === 'fa' ? 'right' : 'left'
          }}>
            <button 
              onClick={() => { setIsBulkEditModalOpen(false); setBulkActionType(null); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>
            
            <h3 style={{ marginBottom: '20px', fontSize: '18px', fontWeight: 700 }}>
              {bulkActionType === 'set_expiry' && (lang === 'fa' ? `تغییر تاریخ انقضای ${selectedEmails.length} کلاینت` : `Change Expiry for ${selectedEmails.length} Clients`)}
              {bulkActionType === 'set_quota' && (lang === 'fa' ? `تغییر ترافیک ${selectedEmails.length} کلاینت` : `Change Traffic Limit for ${selectedEmails.length} Clients`)}
              {bulkActionType === 'change_inbounds' && (lang === 'fa' ? `انتقال ${selectedEmails.length} کلاینت به پروتکل جدید` : `Migrate ${selectedEmails.length} Clients to New Protocol`)}
            </h3>

            <form onSubmit={async (e) => {
              e.preventDefault();
              setIsBulkEditModalOpen(false);
              
              if (bulkActionType === 'set_expiry') {
                let expiryTimestamp = 0;
                if (bulkExpiryDays === -2) {
                  if (!bulkCustomExpiryDate) return;
                  expiryTimestamp = new Date(bulkCustomExpiryDate).getTime();
                } else if (bulkExpiryDays === -3) {
                  if (!bulkCustomExpiryDays || isNaN(Number(bulkCustomExpiryDays))) return;
                  expiryTimestamp = Date.now() + Number(bulkCustomExpiryDays) * 24 * 60 * 60 * 1000;
                } else if (bulkExpiryDays > 0) {
                  expiryTimestamp = Date.now() + bulkExpiryDays * 24 * 60 * 60 * 1000;
                }
                handleBulkAction('set_expiry', { expiry_time: expiryTimestamp });
              }
              
              else if (bulkActionType === 'set_quota') {
                const limitBytes = bulkTrafficGB !== '' && Number(bulkTrafficGB) > 0 ? Number(bulkTrafficGB) * 1024 * 1024 * 1024 : 0;
                handleBulkAction('set_quota', { total: limitBytes });
              }
              
              else if (bulkActionType === 'change_inbounds') {
                if (bulkSelectedInbounds.length === 0) return;
                handleBulkAction('change_inbounds', { inbound_ids: bulkSelectedInbounds });
              }
              
              setBulkActionType(null);
            }} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {bulkActionType === 'set_expiry' && (
                <>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                      {getTranslation(lang, 'expiration_label')}
                    </label>
                    <select 
                      value={bulkExpiryDays}
                      onChange={(e) => setBulkExpiryDays(Number(e.target.value))}
                      className="cyber-input"
                      style={{ width: '100%', cursor: 'pointer' }}
                    >
                      {allowedExpiry.includes(1) && <option value={1}>1 {lang === 'fa' ? 'روزه' : 'Day'}</option>}
                      {allowedExpiry.includes(3) && <option value={3}>3 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(7) && <option value={7}>7 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(15) && <option value={15}>15 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(30) && <option value={30}>30 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(60) && <option value={60}>60 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(90) && <option value={90}>90 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(180) && <option value={180}>180 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(365) && <option value={365}>365 {lang === 'fa' ? 'روزه' : 'Days'}</option>}
                      {allowedExpiry.includes(0) && <option value={-3}>{getTranslation(lang, 'custom_days_opt')}</option>}
                      {allowedExpiry.includes(0) && <option value={-2}>{getTranslation(lang, 'custom_date_opt')}</option>}
                      {allowedExpiry.includes(0) && <option value={0}>{getTranslation(lang, 'permanent_opt')}</option>}
                    </select>
                  </div>
                  {bulkExpiryDays === -3 && (
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                        {getTranslation(lang, 'custom_exp_days')}
                      </label>
                      <input 
                        type="number" 
                        value={bulkCustomExpiryDays}
                        onChange={(e) => setBulkCustomExpiryDays(e.target.value)}
                        className="cyber-input"
                        style={{ width: '100%' }}
                        required
                      />
                    </div>
                  )}
                  {bulkExpiryDays === -2 && (
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                        {getTranslation(lang, 'custom_exp_date')}
                      </label>
                      <input 
                        type="date" 
                        value={bulkCustomExpiryDate}
                        onChange={(e) => setBulkCustomExpiryDate(e.target.value)}
                        className="cyber-input"
                        style={{ width: '100%', cursor: 'pointer' }}
                        required
                      />
                    </div>
                  )}
                </>
              )}

              {bulkActionType === 'set_quota' && (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    {getTranslation(lang, 'traffic_limit_label')}
                  </label>
                  {allowedTraffic.includes(0) ? (
                    <>
                      <input 
                        type="number" 
                        value={bulkTrafficGB}
                        onChange={(e) => setBulkTrafficGB(e.target.value)}
                        className="cyber-input"
                        style={{ width: '100%' }}
                        required
                      />
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{getTranslation(lang, 'unlimited_hint')}</span>
                    </>
                  ) : (
                    <select
                      value={bulkTrafficGB}
                      onChange={(e) => setBulkTrafficGB(e.target.value)}
                      className="cyber-input"
                      style={{ width: '100%' }}
                    >
                      {allowedTraffic.filter((v: number) => v !== 0).map((v: number) => (
                        <option key={`blk-traf-${v}`} value={v}>{v} GB</option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {bulkActionType === 'change_inbounds' && (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                    {getTranslation(lang, 'select_inbound_protocol')}
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto', padding: '10px', background: 'rgba(0,0,0,0.2)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-glass)' }}>
                    {inbounds.map((ib) => {
                      const isSelected = bulkSelectedInbounds.includes(ib.id);
                      return (
                        <div 
                          key={ib.id} 
                          onClick={() => {
                            setBulkSelectedInbounds([ib.id]);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '8px 10px',
                            borderRadius: '6px',
                            background: isSelected ? 'rgba(99, 102, 241, 0.12)' : 'transparent',
                            border: '1px solid',
                            borderColor: isSelected ? 'rgba(99, 102, 241, 0.3)' : 'transparent',
                            cursor: 'pointer',
                            fontSize: '12.5px',
                            color: isSelected ? '#fff' : 'var(--text-secondary)'
                          }}
                        >
                          <div style={{
                            width: '14px',
                            height: '14px',
                            border: '1px solid var(--border-glass-bright)',
                            borderRadius: '3px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: isSelected ? 'var(--accent-primary)' : 'transparent',
                            borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-glass-bright)'
                          }}>
                            {isSelected && <Check size={10} color="#fff" />}
                          </div>
                          <span>[{ib.protocol}] {ib.remark} (Port {ib.port})</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button 
                type="submit" 
                className="btn-glow" 
                style={{ padding: '12px', borderRadius: 'var(--radius-sm)', marginTop: '10px' }}
              >
                {getTranslation(lang, 'confirm')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- IMPORT BACKUP PREVIEW MODAL --- */}
      {isImportModalOpen && importAnalysis && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '520px',
            textAlign: lang === 'fa' ? 'right' : 'left'
          }}>
            <button 
              onClick={() => { setIsImportModalOpen(false); setImportAnalysis(null); setImportBackupContent(null); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              disabled={importLoading}
            >
              <X size={18} />
            </button>
            
            <h3 style={{ marginBottom: '15px', fontSize: '20px', fontWeight: 700 }}>
              {lang === 'fa' ? 'بررسی فایل پشتیبان برای بازیابی' : 'Analyze Backup for Import'}
            </h3>

            <div style={{ marginBottom: '20px', padding: '12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', fontSize: '13.5px', color: 'var(--text-secondary)' }}>
              <div>{lang === 'fa' ? 'نسخه فایل پشتیبان:' : 'Backup Version:'} <span style={{ color: '#fff', fontWeight: 600 }}>{importAnalysis.backup_version}</span></div>
              <div>{lang === 'fa' ? 'نسخه دیتابیس پنل:' : 'DB Version:'} <span style={{ color: '#fff', fontWeight: 600 }}>{importAnalysis.schema_version}</span></div>
              {importAnalysis.exported_at && (
                <div>{lang === 'fa' ? 'تاریخ خروجی:' : 'Exported At:'} <span style={{ color: '#fff', fontWeight: 600 }}>{new Date(importAnalysis.exported_at).toLocaleString()}</span></div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(255,255,255,0.02)', borderRadius: '6px' }}>
                <span>{lang === 'fa' ? 'کل کلاینت‌های موجود در فایل:' : 'Total Backup Configs:'}</span>
                <strong style={{ color: '#fff' }} className="tabular-nums">{importAnalysis.total_backup_clients}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(16, 185, 129, 0.05)', borderRadius: '6px', color: 'var(--success)' }}>
                <span>{lang === 'fa' ? 'کلاینت‌های جدید (ایجاد خواهند شد):' : 'New Configs (Will Create):'}</span>
                <strong className="tabular-nums">{importAnalysis.will_create}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(245, 158, 11, 0.05)', borderRadius: '6px', color: 'var(--warning)' }}>
                <span>{lang === 'fa' ? 'کلاینت‌های تکراری شما (به‌روزرسانی):' : 'Your Duplicates (Will Replace):'}</span>
                <strong className="tabular-nums">{importAnalysis.will_replace}</strong>
              </div>
              {importAnalysis.conflicting_duplicates > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(244, 63, 94, 0.05)', borderRadius: '6px', color: 'var(--danger)' }}>
                  <span>{lang === 'fa' ? 'تداخل با کلاینت‌های همکاران (نادیده گرفته می‌شوند):' : 'Conflict with other resellers (Will Skip):'}</span>
                  <strong className="tabular-nums">{importAnalysis.conflicting_duplicates}</strong>
                </div>
              )}
            </div>

            {importAnalysis.will_replace > 0 && (
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  {lang === 'fa' ? 'نحوه حل تداخل کلاینت‌های تکراری:' : 'Duplicate Conflict Resolution Rule:'}
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input 
                      type="radio" 
                      name="conflictMode" 
                      value="SKIP" 
                      checked={importConflictMode === 'SKIP'}
                      onChange={() => setImportConflictMode('SKIP')}
                    />
                    <span>{lang === 'fa' ? 'نادیده گرفتن تکراری‌ها (Skip Existing)' : 'Skip Existing'}</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input 
                      type="radio" 
                      name="conflictMode" 
                      value="REPLACE" 
                      checked={importConflictMode === 'REPLACE'}
                      onChange={() => setImportConflictMode('REPLACE')}
                    />
                    <span>{lang === 'fa' ? 'جایگزینی تکراری‌ها (Replace Existing)' : 'Replace Existing'}</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input 
                      type="radio" 
                      name="conflictMode" 
                      value="RENAME" 
                      checked={importConflictMode === 'RENAME'}
                      onChange={() => setImportConflictMode('RENAME')}
                    />
                    <span>{lang === 'fa' ? 'تغییر نام تکراری‌ها (Rename with suffix)' : 'Rename Duplicates'}</span>
                  </label>
                </div>
              </div>
            )}

            <button 
              onClick={executeImportBackup}
              className="btn-glow" 
              style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-sm)' }}
              disabled={importLoading || (importAnalysis.will_create === 0 && importAnalysis.will_replace === 0)}
            >
              {importLoading ? (lang === 'fa' ? 'در حال بازیابی...' : 'Restoring...') : (lang === 'fa' ? 'شروع بازیابی' : 'Start Restore')}
            </button>
          </div>
        </div>
      )}

      {/* --- QR CODE & CONNECTION CONFIGS MODAL --- */}
      {isQrModalOpen && qrModalClient && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{
            padding: '30px',
            position: 'relative',
            maxWidth: '520px',
            textAlign: lang === 'fa' ? 'right' : 'left'
          }}>
            <button 
              onClick={() => { setIsQrModalOpen(false); setQrModalClient(null); setClientLinks([]); }}
              style={{ position: 'absolute', right: lang === 'fa' ? 'auto' : '20px', left: lang === 'fa' ? '20px' : 'auto', top: '20px', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
            
            <h2 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '20px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <QrCode size={20} color="var(--accent-primary)" />
              {getTranslation(lang, 'qr_modal_title')}
            </h2>

            <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', borderBottom: '1px solid var(--border-glass)' }}>
              <button
                onClick={() => setQrTab('sub')}
                style={{
                  padding: '10px 15px',
                  background: 'none',
                  border: 'none',
                  color: qrTab === 'sub' ? '#fff' : 'var(--text-secondary)',
                  borderBottom: qrTab === 'sub' ? '2px solid var(--accent-primary)' : 'none',
                  cursor: 'pointer',
                  fontSize: '14.5px',
                  fontWeight: qrTab === 'sub' ? 600 : 400
                }}
              >
                {getTranslation(lang, 'sub_tab')}
              </button>
              <button
                onClick={() => setQrTab('configs')}
                style={{
                  padding: '10px 15px',
                  background: 'none',
                  border: 'none',
                  color: qrTab === 'configs' ? '#fff' : 'var(--text-secondary)',
                  borderBottom: qrTab === 'configs' ? '2px solid var(--accent-primary)' : 'none',
                  cursor: 'pointer',
                  fontSize: '14.5px',
                  fontWeight: qrTab === 'configs' ? 600 : 400
                }}
              >
                {getTranslation(lang, 'configs_tab')}
              </button>
            </div>

            {qrTab === 'sub' ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                <div style={{ background: '#fff', padding: '10px', borderRadius: 'var(--radius-sm)' }}>
                  <img 
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(getSubscriptionLink(qrModalClient.sub_id))}`} 
                    alt="QR Code"
                    style={{ width: '180px', height: '180px', display: 'block' }}
                  />
                </div>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)', wordBreak: 'break-all', textAlign: 'center', direction: 'ltr' }}>
                  {getSubscriptionLink(qrModalClient.sub_id)}
                </span>
                <button
                  onClick={() => handleCopy(getSubscriptionLink(qrModalClient.sub_id), 'sub-qr-copy')}
                  className="btn-glow"
                  style={{ padding: '10px 20px', borderRadius: 'var(--radius-sm)', width: '100%' }}
                >
                  {copiedText === 'sub-qr-copy' ? getTranslation(lang, 'copied') : getTranslation(lang, 'copy_sub_link')}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                {loadingLinks ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '30px 0' }}>
                    <div style={{ width: '30px', height: '30px', border: '3px solid rgba(99, 102, 241, 0.2)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%', animation: 'shimmer 1s infinite linear' }}></div>
                    <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{getTranslation(lang, 'loading_configs')}</span>
                  </div>
                ) : clientLinks.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontSize: '13.5px', textAlign: 'center', display: 'block', padding: '20px 0' }}>
                    {getTranslation(lang, 'no_configs_found')}
                  </span>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: '10px', marginBottom: '15px', direction: 'ltr', textAlign: 'left' }}>
                      <select
                        value={selectedConfigLink || ''}
                        onChange={(e) => setSelectedConfigLink(e.target.value)}
                        style={{
                          flexGrow: 1,
                          padding: '10px',
                          background: 'rgba(9, 10, 16, 0.4)',
                          border: '1px solid var(--border-glass)',
                          borderRadius: 'var(--radius-sm)',
                          color: '#fff',
                          outline: 'none',
                          height: '38px',
                          direction: 'ltr',
                          textAlign: 'left'
                        }}
                      >
                        {clientLinks.map((link, idx) => {
                          let displayName = `Connection Node ${idx + 1}`;
                          try {
                            const hashIndex = link.indexOf('#');
                            if (hashIndex !== -1) {
                              displayName = decodeURIComponent(link.substring(hashIndex + 1));
                            } else if (link.includes('://')) {
                              displayName = link.split('://')[0].toUpperCase();
                            }
                          } catch {}
                          return (
                            <option key={idx} value={link} style={{ direction: 'ltr', textAlign: 'left' }}>{displayName}</option>
                          );
                        })}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleCopy(clientLinks.join('\n'), 'copy-all-configs')}
                        className="btn-glow"
                        style={{
                          padding: '0 15px',
                          borderRadius: 'var(--radius-sm)',
                          height: '38px',
                          fontSize: '13px',
                          whiteSpace: 'nowrap',
                          background: 'rgba(99, 102, 241, 0.1)',
                          border: '1px solid rgba(99, 102, 241, 0.2)'
                        }}
                      >
                        {copiedText === 'copy-all-configs' ? getTranslation(lang, 'copied') : getTranslation(lang, 'copy_all_configs')}
                      </button>
                    </div>

                    {selectedConfigLink && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                        <div style={{ background: '#fff', padding: '10px', borderRadius: 'var(--radius-sm)' }}>
                          <img 
                            src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(selectedConfigLink)}`} 
                            alt="QR Code"
                            style={{ width: '180px', height: '180px', display: 'block' }}
                          />
                        </div>
                        <textarea
                          readOnly
                          value={selectedConfigLink}
                          style={{
                            width: '100%',
                            height: '80px',
                            background: 'rgba(9, 10, 16, 0.4)',
                            border: '1px solid var(--border-glass)',
                            borderRadius: 'var(--radius-sm)',
                            color: 'var(--text-secondary)',
                            padding: '10px',
                            outline: 'none',
                            fontSize: '12px',
                            resize: 'none',
                            fontFamily: 'JetBrains Mono',
                            wordBreak: 'break-all',
                            direction: 'ltr',
                            textAlign: 'left'
                          }}
                        />
                        <button
                          onClick={() => handleCopy(selectedConfigLink, 'config-qr-copy')}
                          className="btn-glow"
                          style={{ padding: '10px 20px', borderRadius: 'var(--radius-sm)', width: '100%' }}
                        >
                          {copiedText === 'config-qr-copy' ? getTranslation(lang, 'copied') : getTranslation(lang, 'copy_link')}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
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
          <div className="modal-content glass-panel" style={{ padding: '25px', maxWidth: '450px', textAlign: lang === 'fa' ? 'right' : 'left' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '15px', color: '#fff' }}>
              {confirmModal.title}
            </h3>
            <p style={{ fontSize: '14.5px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '25px' }}>
              {confirmModal.message}
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              {!confirmModal.hideCancel && (
                <button
                  onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                  className="btn-secondary"
                  style={{ padding: '8px 16px', fontSize: '14px' }}
                >
                  {getTranslation(lang, 'cancel')}
                </button>
              )}
              <button
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal(prev => ({ ...prev, isOpen: false }));
                }}
                className="btn-glow"
                style={{ padding: '8px 16px', fontSize: '14px', background: 'var(--danger)', boxShadow: '0 0 15px rgba(244, 63, 94, 0.3)' }}
              >
                {confirmModal.confirmText || getTranslation(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
      
    </div>
  );
};

export default ResellerDashboard;
