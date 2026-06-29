export interface Reseller {
  id: number;
  username: string;
  is_active: boolean;
  is_superadmin: boolean;
  traffic_limit: number; // in bytes
  client_limit: number;
  expiry_date: string | null;
  inbound_ids: string;
  traffic_used: number; // in bytes
  client_count: number;
  online_count: number;
}

export interface ClientConfig {
  email: string;
  id: string; // uuid
  enable: boolean;
  expiry_time: number; // timestamp in ms
  total: number; // limit in bytes
  sub_id: string;
  flow: string;
  inbound_ids: number[];
  limit_ip: number;
  up: number;
  down: number;
  total_used: number;
  is_online: boolean;
}

export interface SystemSettings {
  id: number;
  panel_url: string;
  api_token: string;
  system_name: string;
  subscription_domain: string | null;
  subscription_client_domain: string | null;
  subscription_web_url?: string | null;
  subscription_ssl_cert?: string | null;
  subscription_ssl_key?: string | null;
  subscription_path?: string | null;
  allowed_expiry_days?: string | null;
  allowed_traffic_gb?: string | null;
  allowed_ip_limits?: string | null;
}

export interface NewsItem {
  id: number;
  message: string;
  created_at: string;
}

export interface Inbound {
  id: number;
  up: number;
  down: number;
  total: number;
  remark: string;
  enable: boolean;
  port: number;
  protocol: string;
  settings: string;
  streamSettings: string;
  sniffing: string;
  listen: string;
  tag: string;
}

export interface SuperAdminStats {
  total_resellers: number;
  total_clients: number;
  total_traffic_limit: number;
  total_traffic_used: number;
  panel_connected: boolean;
  total_onlines: number;
}

export interface ResellerStats {
  username: string;
  is_active: boolean;
  traffic_limit: number;
  traffic_used: number;
  client_limit: number;
  client_count: number;
  expiry_date: string | null;
  panel_connected: boolean;
  online_count: number;
  subscription_path?: string | null;
  subscription_domain?: string | null;
  subscription_client_domain?: string | null;
  allowed_expiry_days?: string | null;
  allowed_traffic_gb?: string | null;
  allowed_ip_limits?: string | null;
}
