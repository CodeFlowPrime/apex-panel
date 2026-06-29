from datetime import datetime
import base64
import json
import logging
from urllib.parse import urlparse, urlunparse, parse_qsl, urlencode
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import Response, HTMLResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.db.models import Settings, ClientMapping, Reseller
from app.api.reseller import get_reseller_traffic_used

logger = logging.getLogger(__name__)
router = APIRouter()

def is_browser_request(user_agent: str) -> bool:
    """
    Returns True if the User-Agent indicates a browser request
    and is not a known VPN client.
    """
    ua = user_agent.lower()
    if not ua:
        return False
    
    vpn_clients = [
        "v2ray", "clash", "shadowrocket", "sing-box", "streisand", "trojan", 
        "quantumult", "surfboard", "loon", "stash", "npv", "kitsunebi", 
        "postman", "curl", "wget", "httpie", "nekobox", "v2fly", "xray", 
        "foresight", "darwinedge", "v2box", "spectre", "vless", "vmess"
    ]
    for client in vpn_clients:
        if client in ua:
            return False
            
    browsers = ["mozilla", "chrome", "safari", "firefox", "edge", "opera", "webkit", "gecko"]
    for browser in browsers:
        if browser in ua:
            return True
            
    return False

def format_bytes_py(num_bytes: int) -> str:
    if num_bytes <= 0:
        return "0 B"
    units = ["B", "KB", "MB", "GB", "TB"]
    i = 0
    num = float(num_bytes)
    while num >= 1024.0 and i < len(units) - 1:
        num /= 1024.0
        i += 1
    return f"{num:.2f} {units[i]}"

def generate_subscription_html(
    client_email: str,
    reseller_username: str,
    traffic_used: int,
    traffic_limit: int,
    expiry_time: int,  # in ms
    nodes: list,
    sub_url: str,
    limit_ip: int,
    system_name: str
) -> str:
    used_str = format_bytes_py(traffic_used)
    limit_str = format_bytes_py(traffic_limit) if traffic_limit > 0 else "Unlimited"
    
    pct = 0
    if traffic_limit > 0:
        pct = min(100, int((traffic_used / traffic_limit) * 100))
        
    has_expiry = expiry_time > 0
    nodes_json = json.dumps(nodes)
    
    # Progress bar color logic
    bar_color = "from-indigo-500 to-purple-600 shadow-[0_0_10px_rgba(99,102,241,0.5)]"
    if pct >= 90:
        bar_color = "from-rose-500 to-red-600 shadow-[0_0_10px_rgba(244,63,94,0.5)]"
    elif pct >= 70:
        bar_color = "from-amber-500 to-orange-600 shadow-[0_0_10px_rgba(245,158,11,0.5)]"
    else:
        bar_color = "from-emerald-500 to-teal-600 shadow-[0_0_10px_rgba(16,185,129,0.5)]"
        
    # Premium glassmorphic template
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{system_name} - Subscription Info</title>
    <link rel="icon" type="image/png" href="/logo.png" />
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Vazirmatn:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        body {{
            font-family: 'Outfit', 'Vazirmatn', sans-serif;
            background: radial-gradient(circle at 50% 50%, #17182f 0%, #0c0d14 100%);
            color: #fff;
            min-height: 100vh;
        }}
        
        /* اعمال فونت وزیر روی تمام بخش‌ها در زبان فارسی */
        [dir="rtl"], [dir="rtl"] * {{
            font-family: 'Vazirmatn', sans-serif !important;
        }}

        .glass-card {{
            background: rgba(255, 255, 255, 0.02);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.05);
            box-shadow: 0 8px 32px 0 rgba(0, 0, 0, 0.5);
        }}
        .btn-glow {{
            background: linear-gradient(135deg, #6366f1 0%, #a855f7 100%);
            box-shadow: 0 4px 15px rgba(99, 102, 241, 0.3);
            transition: all 0.3s ease;
        }}
        .btn-glow:hover {{
            box-shadow: 0 6px 20px rgba(99, 102, 241, 0.5);
            transform: translateY(-1px);
        }}
    </style>
</head>
<body class="p-4 md:p-8 flex flex-col items-center justify-start min-h-screen">
    
    <!-- Top Bar with Language Toggle -->
    <div class="w-full max-w-2xl flex justify-between items-center mb-6">
        <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span class="text-xs text-gray-400 font-semibold tracking-wider uppercase" id="sub-secure-badge">{system_name} Secure Sub</span>
        </div>
        <button onclick="toggleLang()" class="px-3 py-1 text-xs font-semibold rounded-md border border-gray-700 bg-gray-800/40 hover:bg-gray-800 text-gray-300 transition-all">
            <span id="lang-btn-text">FA</span>
        </button>
    </div>

    <!-- Main Card -->
    <div class="w-full max-w-2xl glass-card rounded-2xl p-6 md:p-8 flex flex-col gap-6" id="main-content">
        
        <!-- Header -->
        <div class="flex justify-between items-center border-b border-white/5 pb-5">
            <div class="flex items-center gap-3">
                <img src="/logo.png" alt="Logo" class="w-12 h-12 object-contain rounded-xl" />
                <div>
                    <h1 class="text-xl md:text-2xl font-bold tracking-tight text-white mb-1" id="title-text">Subscription Details</h1>
                    <p class="text-xs text-gray-400"><span id="lbl-agent">Agent</span>: <span class="text-indigo-400 font-semibold">{reseller_username}</span></p>
                </div>
            </div>
            <div class="flex flex-col items-end">
                <span class="text-xs px-2.5 py-1 rounded-full font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" id="status-active">Active</span>
            </div>
        </div>

        <!-- Info Grid -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            <!-- Config Name -->
            <div class="bg-white/5 rounded-xl p-4 border border-white/5 flex flex-col gap-1">
                <span class="text-xs text-gray-400" id="lbl-config">Configuration Email</span>
                <span class="text-sm font-semibold text-white break-all">{client_email}</span>
            </div>
            
            <!-- Exp Date -->
            <div class="bg-white/5 rounded-xl p-4 border border-white/5 flex flex-col gap-1">
                <span class="text-xs text-gray-400" id="lbl-expiry">Expiration Date</span>
                <span class="text-sm font-semibold text-white" id="expiry-date-text">Unlimited</span>
            </div>
            
            <!-- IP Limit -->
            <div class="bg-white/5 rounded-xl p-4 border border-white/5 flex flex-col gap-1">
                <span class="text-xs text-gray-400" id="lbl-ip-limit">IP Connection Limit</span>
                <span class="text-sm font-semibold text-white" id="ip-limit-text">Unlimited</span>
            </div>
            
        </div>

        <!-- Traffic Section -->
        <div class="bg-white/5 rounded-xl p-5 border border-white/5 flex flex-col gap-3">
            <div class="flex justify-between items-center text-xs">
                <span class="text-gray-400" id="lbl-traffic">Bandwidth Consumed</span>
                <span class="font-bold text-indigo-300" id="traffic-text-display">{used_str} / {limit_str}</span>
            </div>
            <div class="w-full h-2.5 bg-gray-950/60 rounded-full overflow-hidden border border-white/5">
                <div class="h-full bg-gradient-to-r {bar_color} rounded-full" style="width: {pct}%"></div>
            </div>
            <div class="flex justify-between items-center text-[10px] text-gray-500">
                <span id="pct-0">0%</span>
                <span class="font-semibold text-gray-400" id="pct-used">{pct}%</span>
                <span id="pct-100">100%</span>
            </div>
        </div>

        <!-- Sub Link Copy -->
        <div class="flex flex-col gap-2">
            <label class="text-xs text-gray-400 font-semibold" id="lbl-sub-link">Subscription Import Link</label>
            <div class="flex gap-2" style="direction: ltr;">
                <input type="text" readonly id="sub-url-input" value="{sub_url}" class="flex-grow bg-black/40 border border-white/5 rounded-lg px-3 py-2 text-xs text-gray-300 font-mono focus:outline-none" />
                <button onclick="copySubLink()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-xs font-semibold text-white transition-all shadow-md shadow-indigo-600/20" id="btn-copy-sub">Copy</button>
            </div>
        </div>

        <!-- QR Modal Toggle / View Sub QR -->
        <div class="flex items-center justify-between border-t border-white/5 pt-5">
            <div>
                <h3 class="text-sm font-bold text-white mb-0.5" id="title-sub-qr">Subscription QR Code</h3>
                <p class="text-[11px] text-gray-500" id="desc-sub-qr">Scan this QR in your VPN app (v2rayNG, Shadowrocket, etc.) to import.</p>
            </div>
            <button onclick="showQrModal('{sub_url}', 'Subscription Link')" class="px-3.5 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs font-semibold text-gray-300 transition-all flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 4h4v4H4V4zm12 0h4v4h-4V4zM4 16h4v4H4v-4z" />
                </svg>
                <span id="btn-show-qr">Show QR</span>
            </button>
        </div>

        <!-- Connection Nodes -->
        <div class="border-t border-white/5 pt-5">
            <div class="flex justify-between items-center mb-4">
                <div>
                    <h3 class="text-sm font-bold text-white mb-0.5" id="title-nodes">Connection Configs</h3>
                    <p class="text-[11px] text-gray-500" id="desc-nodes">Individual node profiles for manual import.</p>
                </div>
                <button onclick="copyAllNodes()" class="px-3 py-1.5 bg-purple-600/10 hover:bg-purple-600/20 border border-purple-500/20 rounded-lg text-xs font-semibold text-purple-400 transition-all" id="btn-copy-all">Copy All Links</button>
            </div>
            <div class="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1" id="nodes-list">
                <!-- Nodes populated by JS -->
                </div>
        </div>

        <!-- Tutorials and Downloads -->
        <div class="border-t border-white/5 pt-5">
            <h3 class="text-sm font-bold text-white mb-4" id="title-tutorials">Recommended Client Apps</h3>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                
                <!-- Android -->
                <a href="https://github.com/2dust/v2rayNG/releases" target="_blank" class="flex flex-col items-center gap-2 p-3 bg-white/5 border border-white/5 hover:border-indigo-500/30 rounded-xl transition-all hover:bg-white/10 text-center text-gray-300">
                    <svg class="w-6 h-6 text-emerald-400 mx-auto" viewBox="0 0 24 24" fill="currentColor"><path d="M17.523 15.3c-.551 0-1-.449-1-1 0-.551.449-1 1-1 .552 0 1 .449 1 1 0 .551-.448 1-1 1m-11.046 0c-.551 0-1-.449-1-1 0-.551.449-1 1-1 .552 0 1 .449 1 1 0 .551-.449 1-1 1m11.517-5.617l1.792-3.106c.105-.18.043-.414-.138-.518-.18-.105-.415-.044-.519.138l-1.82 3.155C15.656 8.528 13.89 8 12 8s-3.656.528-5.329 1.352L4.851 6.197c-.104-.182-.339-.243-.519-.138-.181.104-.243.338-.138.518l1.792 3.106C2.695 11.666 1 14.123 1 17h22c0-2.877-1.695-5.334-4.966-7.317"/></svg>
                    <span class="text-xs font-semibold">v2rayNG</span>
                    <span class="text-[9px] text-gray-500">Android</span>
                </a>

                <!-- iOS -->
                <a href="https://apps.apple.com/us/app/shadowrocket/id932747118" target="_blank" class="flex flex-col items-center gap-2 p-3 bg-white/5 border border-white/5 hover:border-indigo-500/30 rounded-xl transition-all hover:bg-white/10 text-center text-gray-300"><path d="M18.71 19.5C17.88 20.74 17 21.95 15.66 21.97C14.32 22 13.89 21.18 12.37 21.18C10.84 21.18 10.37 21.95 9.1 22C7.79 22.05 6.8 20.68 5.96 19.48C4.25 17 2.94 12.45 4.7 9.39C5.57 7.87 7.13 6.91 8.82 6.88C10.1 6.86 11.32 7.75 12.11 7.75C12.89 7.75 14.37 6.68 15.92 6.84C16.57 6.87 18.39 7.1 19.56 8.82C19.47 8.88 17.39 10.1 17.41 12.63C17.44 15.65 20.06 16.66 20.1 16.67C20.08 16.74 19.67 18.11 18.71 19.5M15.97 4.17C16.63 3.37 17.07 2.28 16.95 1C15.85 1.04 14.51 1.73 13.73 2.64C13.07 3.41 12.49 4.52 12.64 5.78C13.87 5.87 15.12 5.17 15.97 4.17Z"/></svg>
                    <span class="text-xs font-semibold">Shadowrocket</span>
                    <span class="text-[9px] text-gray-500">iOS</span>
                </a>

                <a href="https://github.com/2dust/v2rayN/releases" target="_blank" class="flex flex-col items-center gap-2 p-3 bg-white/5 border border-white/5 hover:border-indigo-500/30 rounded-xl transition-all hover:bg-white/10 text-center text-gray-300">
                    <svg class="w-6 h-6 text-blue-500 mx-auto" viewBox="0 0 24 24" fill="currentColor"><path d="M0 3.449L9.75 2.1v9.45H0V3.449zM0 12.45h9.75v9.45L0 20.551v-8.1zM11.25 1.899L24 0v11.55H11.25V1.899zM11.25 12.45H24v11.55l-12.75-1.9v-9.65z"/></svg>
                    <span class="text-xs font-semibold">v2rayN</span>
                    <span class="text-[9px] text-gray-500">Windows</span>
                </a>

                <a href="https://github.com/2dust/v2rayN/releases" target="_blank" class="flex flex-col items-center gap-2 p-3 bg-white/5 border border-white/5 hover:border-indigo-500/30 rounded-xl transition-all hover:bg-white/10 text-center text-gray-300">
                    <div class="flex items-center gap-1.5 mx-auto text-purple-400">
                        <svg class="w-5 h-5 text-purple-400" viewBox="0 0 24 24" fill="currentColor"><path d="M18.71 19.5C17.88 20.74 17 21.95 15.66 21.97C14.32 22 13.89 21.18 12.37 21.18C10.84 21.18 10.37 21.95 9.1 22C7.79 22.05 6.8 20.68 5.96 19.48C4.25 17 2.94 12.45 4.7 9.39C5.57 7.87 7.13 6.91 8.82 6.88C10.1 6.86 11.32 7.75 12.11 7.75C12.89 7.75 14.37 6.68 15.92 6.84C16.57 6.87 18.39 7.1 19.56 8.82C19.47 8.88 17.39 10.1 17.41 12.63C17.44 15.65 20.06 16.66 20.1 16.67C20.08 16.74 19.67 18.11 18.71 19.5M15.97 4.17C16.63 3.37 17.07 2.28 16.95 1C15.85 1.04 14.51 1.73 13.73 2.64C13.07 3.41 12.49 4.52 12.64 5.78C13.87 5.87 15.12 5.17 15.97 4.17Z"/></svg>
                        <span class="text-xs text-gray-500">/</span>
                        <svg class="w-5 h-5 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>
                    </div>
                    <span class="text-xs font-semibold">v2rayN</span>
                    <span class="text-[9px] text-gray-500">macOS / Linux</span>
                </a>

            </div>
        </div>

    </div>

    <div id="qr-modal" class="fixed inset-0 bg-black/70 backdrop-blur-md hidden items-center justify-center p-4 z-50">
        <div class="glass-card rounded-2xl p-6 max-w-sm w-full flex flex-col items-center gap-5 relative animate-zoom-in">
            <button onclick="closeQrModal()" class="absolute top-4 right-4 text-gray-400 hover:text-white transition-all">
                <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
            <h3 class="font-bold text-white text-base mt-2" id="qr-modal-title">QR Code</h3>
            <div class="bg-white p-3 rounded-xl">
                <img id="qr-modal-image" src="" alt="QR" class="w-48 h-48 block" />
            </div>
            <p class="text-xs text-gray-400 text-center break-all px-2 font-mono" id="qr-modal-url"></p>
            <button onclick="copyModalUrl()" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-md" id="btn-copy-modal">Copy Link</button>
        </div>
    </div>

    <div id="toast" class="fixed bottom-5 left-1/2 transform -translate-x-1/2 px-4 py-2.5 rounded-lg bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 opacity-0 pointer-events-none transition-all duration-300 z-50">
        Link copied successfully!
    </div>

    <script>
        const nodes = {nodes_json};
        const expiryTime = {expiry_time};
        const hasExpiry = { "true" if has_expiry else "false" };
        const ipLimitVal = {limit_ip};
        const trafficUsed = {traffic_used};
        const trafficLimit = {traffic_limit};

        let currentLang = localStorage.getItem('sub_lang') || 'en';

        const dict = {{
            en: {{
                title: "Subscription Details",
                agent: "Agent",
                status_active: "Active",
                status_disabled: "Disabled",
                lbl_config: "Configuration Email",
                lbl_expiry: "Expiration Date",
                lbl_ip_limit: "IP Connection Limit",
                ip_limit_unlimited: "Unlimited IPs",
                ip_limit_devices: "{{count}} Devices",
                lbl_traffic: "Bandwidth Consumed",
                lbl_sub_link: "Subscription Import Link",
                btn_copy_sub: "Copy",
                title_sub_qr: "Subscription QR Code",
                desc_sub_qr: "Scan this QR in your VPN app (v2rayNG, Shadowrocket, etc.) to import.",
                btn_show_qr: "Show QR",
                title_nodes: "Connection Configs",
                desc_nodes: "Individual node profiles for manual import.",
                btn_copy_all: "Copy All Links",
                title_tutorials: "Recommended Client Apps",
                copy_ok: "Copied to clipboard!",
                copy_fail: "Failed to copy link.",
                never_expires: "Permanent Account",
                expired: "Expired",
                remaining_days: "({{days}} days remaining)",
                secure_sub: "Secure Sub"
            }},
            fa: {{
                title: "اطلاعات اشتراک",
                agent: "نماینده",
                status_active: "فعال",
                status_disabled: "غیرفعال",
                lbl_config: "نام کانفیگ",
                lbl_expiry: "تاریخ انقضا",
                lbl_ip_limit: "محدودیت IP همزمان",
                ip_limit_unlimited: "بدون محدودیت",
                ip_limit_devices: "{{count}} کاربر همزمان",
                lbl_traffic: "ترافیک مصرف شده",
                lbl_sub_link: "لینک ورود ساب‌اسکریپشن",
                btn_copy_sub: "کپی لینک ساب‌اسکریپشن",
                title_sub_qr: "کد QR ساب‌اسکریپشن",
                desc_sub_qr: "این کد QR را در نرم‌افزار VPN خود اسکن کنید تا اشتراک ایمپورت شود.",
                btn_show_qr: "نمایش کد QR",
                title_nodes: "کانکشن‌های اتصال",
                desc_nodes: "پروفایل‌های اتصال به صورت تک‌به‌تک برای وارد کردن دستی.",
                btn_copy_all: "کپی همه کانکشن‌ها",
                title_tutorials: "نرم‌افزارهای پیشنهادی",
                copy_ok: "با موفقیت کپی شد!",
                copy_fail: "کپی انجام نشد.",
                never_expires: "حساب دائمی (بدون انقضا)",
                expired: "منقضی شده",
                remaining_days: "({{days}} روز باقی‌مانده)",
                secure_sub: "اشتراک امن"
            }}
        }};

        function applyLang() {{
            document.body.setAttribute('dir', currentLang === 'fa' ? 'rtl' : 'ltr');
            document.getElementById('lang-btn-text').innerText = currentLang === 'en' ? 'FA' : 'EN';
            
            // Apply text translations
            const t = dict[currentLang];
            document.getElementById('title-text').innerText = t.title;
            document.getElementById('lbl-agent').innerText = t.agent;
            document.getElementById('lbl-config').innerText = t.lbl_config;
            document.getElementById('lbl-expiry').innerText = t.lbl_expiry;
            document.getElementById('lbl-ip-limit').innerText = t.lbl_ip_limit;
            document.getElementById('lbl-traffic').innerText = t.lbl_traffic;
            document.getElementById('lbl-sub-link').innerText = t.lbl_sub_link;
            document.getElementById('btn-copy-sub').innerText = t.btn_copy_sub;
            document.getElementById('title-sub-qr').innerText = t.title_sub_qr;
            document.getElementById('desc-sub-qr').innerText = t.desc_sub_qr;
            document.getElementById('btn-show-qr').innerText = t.btn_show_qr;
            document.getElementById('title-nodes').innerText = t.title_nodes;
            document.getElementById('desc-nodes').innerText = t.desc_nodes;
            document.getElementById('btn-copy-all').innerText = t.btn_copy_all;
            document.getElementById('title-tutorials').innerText = t.title_tutorials;
            
            // Translate the secure sub badge
            document.getElementById('sub-secure-badge').innerText = currentLang === 'fa' ? t.secure_sub + ' {system_name}' : '{system_name} ' + t.secure_sub;

            // Status text
            const statusActive = document.getElementById('status-active');
            if (statusActive) {{
                statusActive.innerText = t.status_active;
            }}

            // Render Traffic Consumed
            const trafficText = document.getElementById('traffic-text-display');
            const usedStr = formatBytes(trafficUsed, currentLang === 'fa');
            if (trafficLimit <= 0) {{
                const limitStr = currentLang === 'fa' ? "نامحدود" : "Unlimited";
                trafficText.innerText = currentLang === 'fa' ? `${{usedStr}} از ${{limitStr}}` : `${{usedStr}} / ${{limitStr}}`;
            }} else {{
                const limitStr = formatBytes(trafficLimit, currentLang === 'fa');
                trafficText.innerText = currentLang === 'fa' ? `${{usedStr}} از ${{limitStr}}` : `${{usedStr}} / ${{limitStr}}`;
            }}

            // Render percentages in Farsi or English
            document.getElementById('pct-used').innerText = currentLang === 'fa' ? e2p({pct}) + '%' : '{pct}%';
            document.getElementById('pct-0').innerText = currentLang === 'fa' ? '۰%' : '0%';
            document.getElementById('pct-100').innerText = currentLang === 'fa' ? '۱۰۰%' : '100%';

            // Render Date
            renderDate();
            
            // Render IP limit
            renderIpLimit();
            
            // Re-render nodes
            renderNodes();
        }}

        function toggleLang() {{
            currentLang = currentLang === 'en' ? 'fa' : 'en';
            localStorage.setItem('sub_lang', currentLang);
            applyLang();
        }}

        function formatBytes(numBytes, isFa) {{
            if (numBytes <= 0) {{
                return isFa ? "۰ بایت" : "0 B";
            }}
            const unitsEn = ["B", "KB", "MB", "GB", "TB"];
            const unitsFa = ["بایت", "کیلوبایت", "مگابایت", "گیگابایت", "ترابایت"];
            let i = 0;
            let num = numBytes;
            while (num >= 1024.0 && i < unitsEn.length - 1) {{
                num /= 1024.0;
                i++;
            }}
            const formattedNum = num.toFixed(2);
            if (isFa) {{
                const numStr = e2p(formattedNum);
                return `${{numStr}} ${{unitsFa[i]}}`;
            }}
            return `${{formattedNum}} ${{unitsEn[i]}}`;
        }}

        function renderIpLimit() {{
            const ipLimitText = document.getElementById('ip-limit-text');
            const t = dict[currentLang];
            if (ipLimitVal <= 0) {{
                ipLimitText.innerText = t.ip_limit_unlimited;
            }} else {{
                ipLimitText.innerText = t.ip_limit_devices.replace('{{count}}', currentLang === 'fa' ? e2p(ipLimitVal) : ipLimitVal);
            }}
        }}

        function renderDate() {{
            const expiryDateText = document.getElementById('expiry-date-text');
            const t = dict[currentLang];
            
            if (!hasExpiry) {{
                expiryDateText.innerText = t.never_expires;
                return;
            }}

            const expDate = new Date(expiryTime);
            const now = new Date();
            const diffMs = expDate - now;
            const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

            let formattedDate = "";
            if (currentLang === 'fa') {{
                formattedDate = new Intl.DateTimeFormat('fa-IR', {{ dateStyle: 'long' }}).format(expDate);
            }} else {{
                formattedDate = new Intl.DateTimeFormat('en-US', {{ dateStyle: 'long' }}).format(expDate);
            }}

            if (diffDays <= 0) {{
                expiryDateText.innerText = `${{formattedDate}} (${{t.expired}})`;
                expiryDateText.className = "text-sm font-semibold text-rose-400";
            }} else {{
                const remainingText = t.remaining_days.replace('{{days}}', currentLang === 'fa' ? e2p(diffDays) : diffDays);
                expiryDateText.innerText = `${{formattedDate}} ${{remainingText}}`;
                expiryDateText.className = "text-sm font-semibold text-white";
            }}
        }}

        function e2p(str) {{
            const faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
            return str.toString().replace(/\\d/g, x => faDigits[x]);
        }}

        function renderNodes() {{
            const container = document.getElementById('nodes-list');
            container.innerHTML = "";
            const t = dict[currentLang];

            nodes.forEach((node, idx) => {{
                const div = document.createElement('div');
                div.className = "bg-white/5 border border-white/5 rounded-xl p-3.5 flex items-center justify-between gap-3";
                
                // Content section
                const left = document.createElement('div');
                left.className = "flex flex-col gap-1 min-w-0";
                
                const top = document.createElement('div');
                top.className = "flex items-center gap-2";
                
                const badge = document.createElement('span');
                badge.className = "text-[9px] px-1.5 py-0.5 rounded font-bold uppercase bg-indigo-500/10 text-indigo-400 border border-indigo-500/20";
                badge.innerText = node.protocol;
                
                const name = document.createElement('span');
                name.className = "text-xs font-semibold text-white truncate max-w-[150px] sm:max-w-[300px] font-mono";
                name.innerText = node.name;
                name.setAttribute('dir', 'ltr');
                
                top.appendChild(badge);
                top.appendChild(name);
                
                const linkLabel = document.createElement('span');
                linkLabel.className = "text-[10px] text-gray-500 font-mono truncate max-w-[180px] sm:max-w-[350px]";
                linkLabel.innerText = node.link;
                linkLabel.setAttribute('dir', 'ltr');
                
                left.appendChild(top);
                left.appendChild(linkLabel);

                // Action section
                const right = document.createElement('div');
                right.className = "flex items-center gap-1.5 shrink-0";
                
                // Copy button
                const btnCopy = document.createElement('button');
                btnCopy.className = "p-2 bg-white/5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-all";
                btnCopy.onclick = () => copyText(node.link);
                btnCopy.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>`;
                
                // Show QR button
                const btnQr = document.createElement('button');
                btnQr.className = "p-2 bg-white/5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-all";
                btnQr.onclick = () => showQrModal(node.link, node.name);
                btnQr.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 4h4v4H4V4zm12 0h4v4h-4V4zM4 16h4v4H4v-4z" /></svg>`;
                
                right.appendChild(btnCopy);
                right.appendChild(btnQr);
                
                div.appendChild(left);
                div.appendChild(right);
                container.appendChild(div);
            }});
        }}

        function showToast(msg) {{
            const toast = document.getElementById('toast');
            toast.innerText = msg;
            toast.className = toast.className.replace('opacity-0 pointer-events-none', 'opacity-100');
            setTimeout(() => {{
                toast.className = toast.className.replace('opacity-100', 'opacity-0 pointer-events-none');
            }}, 2000);
        }}

        function copyText(str) {{
            const t = dict[currentLang];
            navigator.clipboard.writeText(str).then(() => {{
                showToast(t.copy_ok);
            }}).catch(() => {{
                showToast(t.copy_fail);
            }});
        }}

        function copySubLink() {{
            const input = document.getElementById('sub-url-input');
            copyText(input.value);
        }}

        function copyAllNodes() {{
            const links = nodes.map(n => n.link).join('\\n');
            copyText(links);
        }}

        function showQrModal(url, title) {{
            document.getElementById('qr-modal-title').innerText = title;
            document.getElementById('qr-modal-url').innerText = url;
            document.getElementById('qr-modal-image').src = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${{encodeURIComponent(url)}}`;
            document.getElementById('qr-modal').className = document.getElementById('qr-modal').className.replace('hidden', 'flex');
        }}

        function closeQrModal() {{
            document.getElementById('qr-modal').className = document.getElementById('qr-modal').className.replace('flex', 'hidden');
        }}

        function copyModalUrl() {{
            const url = document.getElementById('qr-modal-url').innerText;
            copyText(url);
        }}

        // Initialize Lang
        applyLang();
    </script>
</body>
</html>
"""
    return html


def rewrite_config_links(content_str: str, target_host: str) -> str:
    """
    Decodes base64-encoded subscription string, parses each link (including
    nested VMess JSON), rewrites the server host to target_host, and returns 
    the re-encoded base64 subscription.
    """
    try:
        decoded = base64.b64decode(content_str).decode("utf-8", errors="ignore")
        lines = decoded.splitlines()
        rewritten_lines = []
        
        for line in lines:
            line = line.strip()
            if not line:
                continue
                
            if line.startswith("vmess://"):
                try:
                    vmess_b64 = line[8:]
                    padding = len(vmess_b64) % 4
                    if padding:
                        vmess_b64 += "=" * (4 - padding)
                    vmess_json = base64.b64decode(vmess_b64).decode("utf-8")
                    config = json.loads(vmess_json)
                    config["add"] = target_host
                    
                    new_b64 = base64.b64encode(json.dumps(config).encode("utf-8")).decode("utf-8")
                    rewritten_lines.append(f"vmess://{new_b64}")
                except Exception as e:
                    logger.error(f"Failed to rewrite VMess link: {e}")
                    rewritten_lines.append(line)
                    
            elif any(line.startswith(p) for p in ["vless://", "trojan://", "ss://", "hysteria://", "hy2://"]):
                try:
                    parts = line.split("://", 1)
                    protocol = parts[0]
                    rest = parts[1]
                    
                    if "@" in rest:
                        userinfo, host_port_rest = rest.split("@", 1)
                        delimiter = None
                        del_idx = len(host_port_rest)
                        for char in ["/", "?", "#"]:
                            idx = host_port_rest.find(char)
                            if idx != -1 and idx < del_idx:
                                del_idx = idx
                                delimiter = char
                                
                        host_port = host_port_rest[:del_idx]
                        suffix = host_port_rest[del_idx:]
                        
                        if ":" in host_port:
                            _, port = host_port.rsplit(":", 1)
                            new_host_port = f"{target_host}:{port}"
                        else:
                            new_host_port = target_host
                            
                        new_line = f"{protocol}://{userinfo}@{new_host_port}{suffix}"
                        rewritten_lines.append(new_line)
                    else:
                        rewritten_lines.append(line)
                except Exception as e:
                    logger.error(f"Failed to rewrite protocol link: {e}")
                    rewritten_lines.append(line)
            else:
                rewritten_lines.append(line)
                
        final_str = "\n".join(rewritten_lines) + "\n"
        return base64.b64encode(final_str.encode("utf-8")).decode("utf-8")
    except Exception as e:
        logger.error(f"Failed to decode/rewrite subscription: {e}")
        return content_str

@router.get("/{sub_id}")
async def proxy_subscription(
    sub_id: str,
    request: Request,
    db: Session = Depends(get_db)
):
    # 1. Lookup mapping
    mapping = db.query(ClientMapping).filter(ClientMapping.sub_id == sub_id).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found."
        )
        
    # 2. Lookup reseller and check active status, expiration, and traffic quota
    reseller = db.query(Reseller).filter(Reseller.id == mapping.reseller_id).first()
    if not reseller or not reseller.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Subscription is currently disabled."
        )
        
    if reseller.expiry_date and reseller.expiry_date < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Subscription is expired."
        )
        
    # 3. Dynamic traffic quota limit check
    if reseller.traffic_limit > 0:
        db_settings = db.query(Settings).first()
        if db_settings and db_settings.panel_url and db_settings.api_token:
            async with httpx.AsyncClient(verify=False) as client:
                headers = {"Authorization": f"Bearer {db_settings.api_token}"}
                try:
                    response = await client.get(
                        f"{db_settings.panel_url.rstrip('/')}/panel/api/clients/list",
                        headers=headers,
                        timeout=5.0
                    )
                    if response.status_code == 200:
                        xui_clients = response.json().get("obj", [])
                        mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller.id).all()
                        mapped_emails = {m.client_email for m in mappings}
                        
                        traffic_sum = 0
                        for c in xui_clients:
                            email = c.get("email")
                            if email in mapped_emails:
                                traffic_obj = c.get("traffic")
                                if traffic_obj:
                                    traffic_sum += traffic_obj.get("up", 0) + traffic_obj.get("down", 0)
                                elif "totalUsed" in c:
                                    traffic_sum += c["totalUsed"]
                                    
                        if traffic_sum >= reseller.traffic_limit:
                            raise HTTPException(
                                status_code=status.HTTP_403_FORBIDDEN,
                                detail="Subscription traffic quota exceeded."
                            )
                except HTTPException:
                    raise
                except Exception as e:
                    logger.error(f"Traffic validation error during sub proxy: {e}")
                    
    # 4. Fetch specific client details from 3x-ui for the HTML page rendering
    client_traffic_used = 0
    client_traffic_limit = 0
    client_expiry_time = 0
    client_limit_ip = 0
    
    db_settings = db.query(Settings).first()
    if not db_settings or not db_settings.panel_url:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Main panel is not configured."
        )
        
    async with httpx.AsyncClient(verify=False) as client:
        headers = {"Authorization": f"Bearer {db_settings.api_token}"}
        try:
            response_clients = await client.get(
                f"{db_settings.panel_url.rstrip('/')}/panel/api/clients/list",
                headers=headers,
                timeout=5.0
            )
            if response_clients.status_code == 200:
                xui_clients = response_clients.json().get("obj", [])
                for c in xui_clients:
                    if c.get("email") == mapping.client_email:
                        traffic_obj = c.get("traffic")
                        if traffic_obj:
                            client_traffic_used = traffic_obj.get("up", 0) + traffic_obj.get("down", 0)
                            client_traffic_limit = traffic_obj.get("total", c.get("totalGB", 0))
                        else:
                            if "totalUsed" in c:
                                client_traffic_used = c["totalUsed"]
                            client_traffic_limit = c.get("totalGB", c.get("total", 0))
                        
                        client_expiry_time = c.get("expiryTime", 0)
                        client_limit_ip = c.get("limitIp", 0) or 0
                        break
        except Exception as e:
            logger.error(f"Failed to fetch client details from 3x-ui: {e}")

    # 5. Fetch subscription from main panel
    sub_base = db_settings.subscription_web_url.strip() if db_settings.subscription_web_url else ""
    if sub_base:
        target_url = f"{sub_base.rstrip('/')}/{sub_id}"
    else:
        panel_url = db_settings.panel_url.rstrip('/')
        if panel_url.endswith('/panel'):
            panel_url = panel_url[:-6]
        target_url = f"{panel_url}/sub/{sub_id}"
        
    params = dict(request.query_params)
    user_agent = request.headers.get("user-agent", "")
    headers = {"User-Agent": user_agent}
    
    async with httpx.AsyncClient(verify=False) as client:
        try:
            response = await client.get(target_url, params=params, headers=headers, timeout=10.0)
            
            if response.status_code != 200:
                return Response(content=response.content, status_code=response.status_code, media_type=response.headers.get("content-type"))
                
            content_type = response.headers.get("content-type", "")
            if "text/html" in content_type or "html" in params:
                html_content = response.text
                if db_settings.subscription_domain:
                    panel_host = urlparse(db_settings.panel_url).hostname
                    html_content = html_content.replace(panel_host, db_settings.subscription_domain)
                return HTMLResponse(content=html_content)
                
            # Connections data
            content_str = response.text
            
            # If it is a browser request, render our premium HTML template!
            # (only if user hasn't requested a specific converter format like flag=clash)
            if is_browser_request(user_agent) and "flag" not in params and "client" not in params:
                # Parse nodes
                nodes = []
                try:
                    decoded_text = base64.b64decode(content_str).decode("utf-8", errors="ignore")
                    for line in decoded_text.splitlines():
                        line = line.strip()
                        if not line:
                            continue
                        
                        # Rewrite node host if subscription_domain is set
                        rewritten_line = line
                        if db_settings.subscription_domain:
                            rewritten_line = rewrite_config_links(base64.b64encode(line.encode("utf-8")).decode("utf-8"), db_settings.subscription_domain)
                            rewritten_line = base64.b64decode(rewritten_line).decode("utf-8", errors="ignore").strip()

                        protocol = "VPN"
                        if "://" in rewritten_line:
                            protocol = rewritten_line.split("://", 1)[0].upper()
                            
                        name = "Connection Link"
                        if line.startswith("vmess://"):
                            try:
                                vmess_b64 = line[8:]
                                padding = len(vmess_b64) % 4
                                if padding:
                                    vmess_b64 += "=" * (4 - padding)
                                vmess_json = base64.b64decode(vmess_b64).decode("utf-8")
                                config = json.loads(vmess_json)
                                name = config.get("ps", "VMess Link")
                            except:
                                name = "VMess Connection"
                        elif "#" in rewritten_line:
                            try:
                                name = rewritten_line.split("#", 1)[1]
                                from urllib.parse import unquote
                                name = unquote(name)
                            except:
                                name = f"{protocol} Connection"
                        else:
                            name = f"{protocol} Connection"

                        nodes.append({
                            "name": name,
                            "link": rewritten_line,
                            "protocol": protocol
                        })
                except Exception as e:
                    logger.error(f"Failed to parse connection links for template: {e}")

                # Build reseller sub URL using subscription_client_domain or request host
                reseller_sub_path = db_settings.subscription_path if db_settings.subscription_path else "sub"
                
                # رفع مشکل HTTP: خواندن پروتکل واقعی از هدرهای Nginx و Cloudflare
                forwarded_proto = request.headers.get("x-forwarded-proto", request.url.scheme)
                sub_scheme = "https" if forwarded_proto == "https" or db_settings.subscription_ssl_cert else "http"
                
                sub_domain = db_settings.subscription_client_domain.strip() if db_settings.subscription_client_domain else ""
                if not sub_domain:
                    sub_domain = request.url.netloc
                sub_url = f"{sub_scheme}://{sub_domain}/{reseller_sub_path}/{sub_id}"
                
                html_resp = generate_subscription_html(
                    client_email=mapping.client_email,
                    reseller_username=reseller.username,
                    traffic_used=client_traffic_used,
                    traffic_limit=client_traffic_limit,
                    expiry_time=client_expiry_time,
                    nodes=nodes,
                    sub_url=sub_url,
                    limit_ip=client_limit_ip,
                    system_name=db_settings.system_name if db_settings and db_settings.system_name else "ApexPanel"
                )
                return HTMLResponse(content=html_resp)

            # Standard VPN client: return base64
            if db_settings.subscription_domain:
                rewritten_b64 = rewrite_config_links(content_str, db_settings.subscription_domain)
            else:
                rewritten_b64 = content_str
            
            return Response(
                content=rewritten_b64,
                media_type="text/plain; charset=utf-8",
                headers={
                    "Content-Disposition": response.headers.get("Content-Disposition", "inline"),
                    "Subscription-Userinfo": response.headers.get("Subscription-Userinfo", "")
                }
            )
            
        except Exception as e:
            logger.error(f"Subscription proxy failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to fetch subscription from main panel."
            )
