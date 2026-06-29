export const formatBytes = (bytes: number, decimals = 2, lang: 'en' | 'fa' = 'en'): string => {
  const isFa = lang === 'fa';
  if (bytes <= 0) return isFa ? '۰ بایت' : '0 B';
  
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizesEn = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const sizesFa = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت', 'ترابایت', 'پتابایت'];
  const sizes = isFa ? sizesFa : sizesEn;
  
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(dm));
  
  const formatNumber = (n: number): string => {
    if (!isFa) return String(n);
    const faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    return String(n).replace(/[0-9]/g, (w) => faDigits[parseInt(w)]);
  };

  return formatNumber(val) + ' ' + sizes[i];
};

export const formatDate = (dateStr: string | null | undefined, lang: 'en' | 'fa' = 'en'): string => {
  if (!dateStr) return lang === 'fa' ? 'هرگز' : 'Never';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return lang === 'fa' ? 'هرگز' : 'Never';
    if (lang === 'fa') {
      const day = d.toLocaleDateString('fa-IR', { day: 'numeric' });
      const month = d.toLocaleDateString('fa-IR', { month: 'long' });
      const year = d.toLocaleDateString('fa-IR', { year: 'numeric' });
      const weekday = d.toLocaleDateString('fa-IR', { weekday: 'long' });
      return `${day} ${month} ${year}، ${weekday}`;
    }
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch {
    return lang === 'fa' ? 'هرگز' : 'Never';
  }
};

export const formatTimestamp = (timestampMs: number, lang: 'en' | 'fa' = 'en'): string => {
  if (timestampMs <= 0) return lang === 'fa' ? 'هرگز' : 'Never';
  try {
    const d = new Date(timestampMs);
    if (isNaN(d.getTime())) return lang === 'fa' ? 'هرگز' : 'Never';
    if (lang === 'fa') {
      const day = d.toLocaleDateString('fa-IR', { day: 'numeric' });
      const month = d.toLocaleDateString('fa-IR', { month: 'long' });
      const year = d.toLocaleDateString('fa-IR', { year: 'numeric' });
      const weekday = d.toLocaleDateString('fa-IR', { weekday: 'long' });
      const hour = String(d.getHours()).padStart(2, '0');
      const minute = String(d.getMinutes()).padStart(2, '0');
      const faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
      const faTime = `${hour}:${minute}`.replace(/[0-9]/g, (w) => faDigits[parseInt(w)]);
      return `${day} ${month} ${year}، ${weekday} ساعت ${faTime}`;
    }
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return lang === 'fa' ? 'هرگز' : 'Never';
  }
};

export const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Math.random fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

export const copyToClipboard = (text: string): boolean => {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text);
    return true;
  }
  // Fallback for non-secure contexts (HTTP)
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.width = '2em';
    textArea.style.height = '2em';
    textArea.style.padding = '0';
    textArea.style.border = 'none';
    textArea.style.outline = 'none';
    textArea.style.boxShadow = 'none';
    textArea.style.background = 'transparent';
    
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('Fallback copy failed', err);
    return false;
  }
};

export const getCleanErrorMessage = (errMessage: string | null | undefined, lang: 'en' | 'fa'): string => {
  if (!errMessage) return '';
  const lowerMsg = String(errMessage).toLowerCase();
  
  if (lowerMsg.includes('networkerror') || lowerMsg.includes('network error') || lowerMsg.includes('failed to fetch') || lowerMsg.includes('typeerror: failed to fetch')) {
    return lang === 'fa' 
      ? 'ارتباط با سرور پنل برقرار نشد. لطفاً اتصال اینترنت خود یا وضعیت آنلاین بودن سرور را بررسی کنید.' 
      : 'Failed to connect to the server. Please check your internet connection or server status.';
  }
  if (lowerMsg.includes('incorrect username or password') || lowerMsg.includes('invalid credentials') || lowerMsg.includes('401') || lowerMsg.includes('unauthorized') || lowerMsg.includes('credentials')) {
    return lang === 'fa' 
      ? 'نام کاربری یا کلمه عبور نادرست است.' 
      : 'Incorrect username or password.';
  }
  
  return String(errMessage);
};
