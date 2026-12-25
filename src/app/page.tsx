'use client';

import { getPurchaseAttempt, rememberPaymentOrder, pendingPaymentOrder, clearMatchingPaymentOrder, shouldClearPaymentOrder } from '@/lib/payment-attempt';

import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore, type AppView } from '@/lib/store';
import QRCode from 'qrcode';
import AdminInsights from '@/components/admin-insights';
import {
  ArrowLeft,
  Home,
  FileText,
  Phone,
  ChevronDown,
  ChevronUp,
  Car,
  Heart,
  Briefcase,
  DollarSign,
  ClipboardList,
  Users,
  Menu,
  X,
  Camera,
  RotateCcw,
  Eye,
  RefreshCw,
  ShieldOff,
  Bell,
  MoreHorizontal,
  ChevronRight,
  Ticket,
  Search,
  Timer,
  Zap,
  CreditCard,
  Download,
  Share,
  Smartphone,
  MessageCircle,
  UserRound,
  UsersRound,
  CirclePlus,
  LockKeyhole,
  FileSearch,
  LogIn,
  Check,
} from 'lucide-react';

// ========================================
// HELPERS & SHARED CONSTANTS
// ========================================
const SYS_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const DNI_TEAL = '#5b8fa8';
const DNI_TEAL_LIGHT = '#7aafca';
const DNI_PINK = '#e8b4b8';
const DNI_PINK_DARK = '#d4909a';
const DNI_DARK = '#1a3a5c';
const DNI_MID = '#4a6a8a';
let sharedDniQrDataUrl: Promise<string> | null = null;

function getSharedDniQrDataUrl() {
  if (!sharedDniQrDataUrl) {
    sharedDniQrDataUrl = QRCode.toDataURL(window.location.origin, {
      errorCorrectionLevel: 'H',
      version: 9,
      margin: 1,
      width: 600,
      color: { dark: '#000000', light: '#FFFFFF' },
    });
  }
  return sharedDniQrDataUrl;
}

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

type InstallPlatform = 'ios' | 'android' | 'other';

const MONTHS_ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const MONTHS_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function resizeImage(base64: string, maxWidth = 1200, maxHeight = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const unavailable = () => reject(new Error('No se pudo abrir la imagen. Elegí una foto en formato PNG, JPEG o WebP.'));
    const img = new Image();
    img.onload = () => {
      try {
        let { naturalWidth: width, naturalHeight: height } = img;
        if (!width || !height) { unavailable(); return; }
        if (width > maxWidth) { height *= maxWidth / width; width = maxWidth; }
        if (height > maxHeight) { width *= maxHeight / height; height = maxHeight; }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        const ctx = canvas.getContext('2d');
        if (!ctx) { unavailable(); return; }
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const jpeg = canvas.toDataURL('image/jpeg', 0.92);
        if (!jpeg.startsWith('data:image/jpeg;base64,')) { unavailable(); return; }
        resolve(jpeg);
      } catch { unavailable(); }
    };
    img.onerror = unavailable;
    img.src = base64;
  });
}

async function asImageDataUrl(source: string): Promise<string> {
  if (source.startsWith('data:')) return source;
  const response = await fetch(source);
  if (!response.ok) throw new Error('No se pudo descargar la imagen');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Formato de imagen inválido'));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(blob);
  });
}

function formatDniNumber(num: string): string {
  const digits = num.replace(/\D/g, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

async function removeImageBackground(base64: string): Promise<string> {
  const imageDataUrl = await asImageDataUrl(base64);
  const res = await fetch('/api/remove-bg', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: imageDataUrl }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Error al eliminar el fondo');
  }
  const data = await res.json();
  return data.image;
}

function formatDateBilingual(d: string): string {
  if (!d) return '-';
  const [y, m, day] = d.split('-');
  const mi = parseInt(m) - 1;
  return `${parseInt(day)} ${MONTHS_ES[mi]}/ ${MONTHS_EN[mi]} ${y}`;
}

function calcExpiryDate(emision: string): string {
  if (!emision) return '-';
  const [y, m, day] = emision.split('-');
  const mi = parseInt(m) - 1;
  return `${parseInt(day)} ${MONTHS_ES[mi]}/ ${MONTHS_EN[mi]} ${parseInt(y) + 15}`;
}

function formatDateYYMMDD(d: string): string {
  if (!d) return '000000';
  const [y, m, day] = d.split('-');
  return `${y.slice(2)}${m}${day}`;
}

// MRZ check digit
function mrzCheckDigit(s: string): string {
  const weights = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    let val = 0;
    if (c >= 48 && c <= 57) val = c - 48;
    else if (c >= 65 && c <= 90) val = c - 55;
    else val = 0;
    sum += val * weights[i % 3];
  }
  return String(sum % 10);
}

function padRight(s: string, len: number, ch = '<'): string {
  while (s.length < len) s += ch;
  return s.slice(0, len);
}

function generateMrzLines(dniNumero: string, nacimiento: string, sexo: string, fechaEmision: string, apellido: string, nombre: string): string[] {
  const docNum = padRight(dniNumero, 8, '0');
  const docCheck = mrzCheckDigit(docNum);
  const line1 = `IDARG${docNum}${docCheck}${padRight('', 25)}`;

  const dob = formatDateYYMMDD(nacimiento);
  const sex = sexo === 'M' ? 'M' : 'F';
  const expiry = formatDateYYMMDD(fechaEmision ? `${parseInt(fechaEmision.split('-')[0]) + 15}-${fechaEmision.split('-')[1]}-${fechaEmision.split('-')[2]}` : '');
  const dobCheck = mrzCheckDigit(dob);
  const expCheck = mrzCheckDigit(expiry);
  const midCheck = mrzCheckDigit(dob + sex + expiry + dobCheck + expCheck);
  const line2 = `${dob}${sex}${expiry}${dobCheck}${expCheck}ARG${padRight('', 13)}${midCheck}`;

  const surname = apellido.toUpperCase().replace(/[^A-Z]/g, '');
  const name = nombre.toUpperCase().replace(/[^A-Z]/g, '');
  const line3 = padRight(`${surname}<<${name}`, 30);

  return [line1, line2, line3];
}

// ========================================
// SVG COMPONENTS
// ========================================
function GuillochePattern({ id, width, height, scale = 1 }: { id: string; width: number; height: number; scale?: number }) {
  const lines: React.ReactNode[] = [];
  const step = 5 * scale;
  // Vertical guilloché waves (teal + pink alternating)
  for (let i = -height; i < width + height; i += step) {
    const offset = (i / step) % 2 === 0 ? 10 * scale : -10 * scale;
    const color = (i / step) % 4 < 2 ? DNI_TEAL : DNI_PINK;
    const opacity = 0.18 + (((i / step) % 3) * 0.06);
    lines.push(
      <path
        key={`g1-${i}`}
        d={`M ${i} 0 C ${i + offset * 0.5} ${height * 0.25} ${i - offset * 0.5} ${height * 0.75} ${i} ${height}`}
        fill="none"
        stroke={color}
        strokeWidth={0.6 * scale}
        opacity={opacity}
      />
    );
  }
  // Horizontal guilloché waves (lighter teal + darker pink)
  for (let j = -width; j < height + width; j += step) {
    const offset = (j / step) % 2 === 0 ? 10 * scale : -10 * scale;
    const color = (j / step) % 4 < 2 ? DNI_TEAL_LIGHT : DNI_PINK_DARK;
    const opacity = 0.12 + (((j / step) % 3) * 0.05);
    lines.push(
      <path
        key={`g2-${j}`}
        d={`M 0 ${j} C ${width * 0.25} ${j + offset * 0.5} ${width * 0.75} ${j - offset * 0.5} ${width} ${j}`}
        fill="none"
        stroke={color}
        strokeWidth={0.5 * scale}
        opacity={opacity}
      />
    );
  }
  // Diagonal guilloché (subtle, for added depth)
  for (let k = -width - height; k < width + height; k += step * 1.5) {
    const color = k % (step * 3) < step * 1.5 ? DNI_TEAL : DNI_PINK;
    lines.push(
      <path
        key={`g3-${k}`}
        d={`M ${k} 0 L ${k + height} ${height}`}
        fill="none"
        stroke={color}
        strokeWidth={0.3 * scale}
        opacity={0.06}
      />
    );
  }
  // Circular rosette patterns (left and right)
  for (const cx of [width * 0.2, width * 0.8]) {
    for (let r = 15 * scale; r < 55 * scale; r += 6 * scale) {
      lines.push(
        <circle
          key={`gc-${cx}-${r}`}
          cx={cx}
          cy={height * 0.55}
          r={r}
          fill="none"
          stroke={r % (12 * scale) < 6 * scale ? DNI_TEAL : DNI_PINK}
          strokeWidth={0.35 * scale}
          opacity={0.1}
        />
      );
    }
  }
  // Center star watermark
  const cx = width * 0.5, cy = height * 0.5;
  for (let i = 0; i < 12; i++) {
    const angle = (i * 30 * Math.PI) / 180;
    const outerR = 40 * scale;
    const innerR = 20 * scale;
    lines.push(
      <line
        key={`star-${i}`}
        x1={cx + Math.cos(angle) * innerR}
        y1={cy + Math.sin(angle) * innerR}
        x2={cx + Math.cos(angle) * outerR}
        y2={cy + Math.sin(angle) * outerR}
        stroke={i % 2 === 0 ? DNI_TEAL : DNI_PINK}
        strokeWidth={0.4 * scale}
        opacity={0.07}
      />
    );
  }
  return (
    <svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      <defs>
        <clipPath id={`clip-${id}`}>
          <rect x="0" y="0" width={width} height={height} rx="8" />
        </clipPath>
      </defs>
      <g clipPath={`url(#clip-${id})`}>
        <rect x="0" y="0" width={width} height={height} fill="#eaf0f5" />
        {lines}
      </g>
    </svg>
  );
}

function ArgentineCoatOfArms({ size = 40 }: { size?: number }) {
  const s = size / 60;
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 60 72" fill="none">
      {/* Sun of May at top */}
      <ellipse cx="30" cy="16" rx="10" ry="10" fill="#F4B840" opacity="0.9" />
      <g stroke="#F4B840" strokeWidth="1.2" opacity="0.8">
        {[...Array(16)].map((_, i) => {
          const angle = (i * 22.5 * Math.PI) / 180;
          const innerR = i % 2 === 0 ? 10 : 8;
          const outerR = i % 2 === 0 ? 15 : 13;
          return (
            <line key={i} x1={30 + Math.cos(angle) * innerR} y1={16 + Math.sin(angle) * innerR} x2={30 + Math.cos(angle) * outerR} y2={16 + Math.sin(angle) * outerR} />
          );
        })}
      </g>
      {/* Face in sun */}
      <circle cx="30" cy="16" r="5" fill="#E8A020" opacity="0.6" />
      <circle cx="28" cy="15" r="0.8" fill="#8B6914" />
      <circle cx="32" cy="15" r="0.8" fill="#8B6914" />
      <path d="M 28 18 Q 30 20 32 18" fill="none" stroke="#8B6914" strokeWidth="0.6" />

      {/* Shield */}
      <path d="M 18 24 L 42 24 L 42 48 Q 42 58 30 62 Q 18 58 18 48 Z" fill="#74ACDF" stroke="#1a3a5c" strokeWidth="1.2" />
      {/* White band in shield */}
      <rect x="18" y="34" width="24" height="5" fill="#fff" />

      {/* Hands with pike */}
      <line x1="30" y1="26" x2="30" y2="44" stroke="#8B6914" strokeWidth="1.5" />
      {/* Liberty cap */}
      <path d="M 27 26 L 30 20 L 33 26 Z" fill="#D42426" stroke="#8B6914" strokeWidth="0.6" />

      {/* Left hand */}
      <ellipse cx="25" cy="38" rx="3" ry="4" fill="#F5D6B8" stroke="#c49a6c" strokeWidth="0.5" transform="rotate(-15, 25, 38)" />
      {/* Right hand */}
      <ellipse cx="35" cy="38" rx="3" ry="4" fill="#F5D6B8" stroke="#c49a6c" strokeWidth="0.5" transform="rotate(15, 35, 38)" />

      {/* Laurel branch (left) */}
      <path d="M 18 48 Q 12 42 14 30" fill="none" stroke="#4a7a3a" strokeWidth="1" />
      {[...Array(5)].map((_, i) => (
        <ellipse key={`l${i}`} cx={14 - i * 0.5} cy={32 + i * 4} rx="3" ry="1.5" fill="#5a8a4a" transform={`rotate(${-20 + i * 5}, ${14 - i * 0.5}, ${32 + i * 4})`} opacity="0.8" />
      ))}

      {/* Olive branch (right) */}
      <path d="M 42 48 Q 48 42 46 30" fill="none" stroke="#4a7a3a" strokeWidth="1" />
      {[...Array(5)].map((_, i) => (
        <ellipse key={`r${i}`} cx={46 + i * 0.5} cy={32 + i * 4} rx="3" ry="1.5" fill="#5a8a4a" transform={`rotate(${20 - i * 5}, ${46 + i * 0.5}, ${32 + i * 4})`} opacity="0.8" />
      ))}

      {/* Ribbon at bottom */}
      <path d="M 16 56 L 24 53 L 30 56 L 36 53 L 44 56" fill="none" stroke="#D42426" strokeWidth="1.5" />
      <path d="M 16 56 L 14 62" fill="none" stroke="#74ACDF" strokeWidth="1" />
      <path d="M 44 56 L 46 62" fill="none" stroke="#74ACDF" strokeWidth="1" />
    </svg>
  );
}



function ArgentinaMap({ width = 120, height = 150, color = DNI_PINK_DARK }: { width?: number; height?: number; color?: string }) {
  return (
    <svg width={width} height={height} viewBox="0 0 100 130" fill="none">
      {/* Simplified Argentina outline */}
      <path
        d="M 55 5 L 62 8 L 68 6 L 72 10 L 70 18 L 74 22 L 72 28 L 76 32 L 74 38 L 78 42 L 74 48 L 70 52 L 72 56 L 68 60 L 70 66 L 66 70 L 62 74 L 58 78 L 56 84 L 52 88 L 48 92 L 50 96 L 46 100 L 42 98 L 38 102 L 36 108 L 32 112 L 28 116 L 30 120 L 26 124 L 22 120 L 18 118 L 16 114 L 12 112 L 14 108 L 18 104 L 20 98 L 22 92 L 26 86 L 28 80 L 30 74 L 28 68 L 30 62 L 34 56 L 36 50 L 38 44 L 42 38 L 44 32 L 48 26 L 50 20 L 52 14 L 54 10 Z"
        fill={color}
        opacity="0.25"
        stroke={color}
        strokeWidth="0.5"
        strokeOpacity="0.4"
      />
      {/* Tierra del Fuego */}
      <path
        d="M 30 124 L 36 122 L 38 126 L 34 128 L 28 128 Z"
        fill={color}
        opacity="0.25"
        stroke={color}
        strokeWidth="0.5"
        strokeOpacity="0.4"
      />
      {/* Antártida claim indicator */}
      <path
        d="M 20 128 L 40 128 L 38 130 L 22 130 Z"
        fill={color}
        opacity="0.12"
      />
    </svg>
  );
}

function MercosurLogo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.6} viewBox="0 0 40 24" fill="none">
      {/* Simplified MERCOSUR stars in circle */}
      <circle cx="20" cy="12" r="10" fill="none" stroke="#74ACDF" strokeWidth="0.8" opacity="0.5" />
      {[...Array(4)].map((_, i) => {
        const angle = ((i * 90 - 90) * Math.PI) / 180;
        const x = 20 + Math.cos(angle) * 7;
        const y = 12 + Math.sin(angle) * 7;
        return <circle key={i} cx={x} cy={y} r="1.2" fill="#74ACDF" opacity="0.6" />;
      })}
      <text x="20" y="14" textAnchor="middle" fontSize="5" fill="#74ACDF" fontWeight="600" opacity="0.6">M</text>
    </svg>
  );
}

// ========================================
// MAIN APP COMPONENT
// ========================================
export default function MiArgentinaApp() {
  const { view, _hasHydrated, user, setUser, setView } = useAppStore();
  const tabView = view === 'home' || view === 'novedades' || view === 'telefonos' || view === 'tina';
  const shellRef = useRef<HTMLDivElement>(null);
  const homeLogoTapRef = useRef<(() => void) | null>(null);
  const menuReturnViewRef = useRef<BottomTab>('home');
  const [visitedHomeUserId, setVisitedHomeUserId] = useState<string | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isAppInstalled, setIsAppInstalled] = useState(false);

  const openAccountMenu = () => {
    if (tabView) menuReturnViewRef.current = view as BottomTab;
    setView('menu');
    window.scrollTo(0, 0);
  };

  useLayoutEffect(() => {
    if (view === 'home' && user?.id) setVisitedHomeUserId(user.id);
  }, [view, user?.id]);

  const keepHomeMounted = view === 'home' || (
    Boolean(user?.id) && visitedHomeUserId === user?.id &&
    view !== 'login' && view !== 'register' && view !== 'install-guide'
  );

  useLayoutEffect(() => {
    if (tabView) {
      shellRef.current?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    }
  }, [view, tabView]);

  useEffect(() => {
    const isStandalone = () => (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
    const syncInstalledState = () => setIsAppInstalled(isStandalone());
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredInstallPrompt(null);
      if (useAppStore.getState().view === 'install-guide') setView('home');
    };
    const displayMode = window.matchMedia('(display-mode: standalone)');

    syncInstalledState();
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    displayMode.addEventListener('change', syncInstalledState);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      displayMode.removeEventListener('change', syncInstalledState);
    };
  }, [setView]);

  const handleInstallApp = async () => {
    if (!deferredInstallPrompt) return false;
    const installEvent = deferredInstallPrompt;
    setDeferredInstallPrompt(null);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setIsAppInstalled(true);
        setView('home');
        return true;
      }
    } catch (error) {
      console.error('No se pudo abrir el aviso de instalación:', error);
    }
    return false;
  };

  useEffect(() => {
    const hide = () => {
      const portal = document.querySelector('nextjs-portal');
      if (portal instanceof HTMLElement) portal.style.display = 'none';
    };
    hide();
    const obs = new MutationObserver(hide);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!_hasHydrated || !user?.id) return;
    let cancelled = false;

    fetch(`/api/user/${encodeURIComponent(user.id)}`, { cache: 'no-store' })
      .then((response) => {
        if (!cancelled && (response.status === 401 || response.status === 404)) {
          useAppStore.getState().logout({ transition: 'none' });
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [_hasHydrated, user?.id]);

  // Global expiry timer — runs regardless of which view the user is on.
  // The viewer also checks the deadline locally so it can hide the DNI at once,
  // while this request persists the expiry without consuming another token.
  useEffect(() => {
    if (!user?.id || !user.isActive || !user.activatedAt) return;

    const userId = user.id;
    const activationTimestamp = user.activatedAt;
    const expiresAt = new Date(activationTimestamp).getTime() + 24 * 60 * 60 * 1000;
    let requestPending = false;
    let retryAt = 0;

    const checkAndExpire = async () => {
      if (Date.now() < expiresAt || Date.now() < retryAt || requestPending) return;

      const currentUser = useAppStore.getState().user;
      if (
        !currentUser ||
        currentUser.id !== userId ||
        !currentUser.isActive ||
        currentUser.activatedAt !== activationTimestamp
      ) return;

      requestPending = true;
      try {
        const response = await fetch('/api/tokens/deactivate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, activatedAt: activationTimestamp }),
        });
        const data = await response.json();

        if (response.status === 409 && data.isActive && data.activatedAt) {
          const latestUser = useAppStore.getState().user;
          if (latestUser?.id === userId && latestUser.activatedAt === activationTimestamp) {
            setUser({
              ...latestUser,
              isActive: true,
              activatedAt: data.activatedAt,
              tokens: typeof data.tokensLeft === 'number' ? data.tokensLeft : latestUser.tokens,
            });
          }
          retryAt = Date.now() + 15_000;
          return;
        }

        if (!response.ok || !data.success) throw new Error(data.error || 'No se pudo guardar el vencimiento');

        const latestUser = useAppStore.getState().user;
        if (latestUser?.id === userId && latestUser.activatedAt === activationTimestamp) {
          setUser({
            ...latestUser,
            isActive: data.isActive,
            activatedAt: data.activatedAt ?? null,
            tokens: typeof data.tokensLeft === 'number' ? data.tokensLeft : latestUser.tokens,
          });
        }
        retryAt = 0;
      } catch {
        // Retry periodically if offline or if the server is temporarily unavailable.
        retryAt = Date.now() + 15_000;
      } finally {
        requestPending = false;
      }
    };

    const onResume = () => {
      if (document.visibilityState !== 'hidden') {
        retryAt = 0;
        void checkAndExpire();
      }
    };

    void checkAndExpire();
    const interval = setInterval(checkAndExpire, 1000);
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [user?.id, user?.isActive, user?.activatedAt, setUser]);

  // Handle Mercado Pago redirect after payment
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const paymentSuccess = params.get('payment_success')
    const paymentFailure = params.get('payment_failure')
    const paymentPending = params.get('payment_pending')
    const orderId = params.get('app_order_id') || params.get('order_id')

    if (paymentSuccess === 'true' || paymentPending === 'true') {
      if (!user?.id) {
        // Preserve the order ID until login completes so the return can be verified.
        setView('login')
        return
      }

      const userId = user.id
      const targetOrderId = orderId ?? pendingPaymentOrder(userId)
      if (targetOrderId && !pendingPaymentOrder(userId)) rememberPaymentOrder(userId, targetOrderId)
      setView('tina', { transition: 'none' })
      const controller = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      const retryDelays = [3000, 8000, 18000]
      const verify = async (attempt: number) => {
        try {
          const response = await fetch('/api/mercadopago/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(targetOrderId ? { orderId: targetOrderId } : {}),
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]),
          })
          const data = await response.json()
          if (controller.signal.aborted || useAppStore.getState().user?.id !== userId) return
          if (shouldClearPaymentOrder(targetOrderId, data)) {
            const latest = useAppStore.getState().user
            if (latest?.id === userId && response.ok && typeof data.tokens === 'number') {
              setUser({ ...latest, tokens: data.tokens, tokenDebt: data.tokenDebt })
            }
            clearMatchingPaymentOrder(userId, targetOrderId)
            window.history.replaceState({}, '', window.location.pathname)
            return
          }
          if (response.status === 401 || response.status === 429) return
        } catch { /* The exact order stays available for manual verification. */ }
        if (targetOrderId && !controller.signal.aborted && attempt < retryDelays.length) {
          timer = setTimeout(() => { void verify(attempt + 1) }, retryDelays[attempt])
        }
      }
      void verify(0)
      return () => { controller.abort(); clearTimeout(timer) }
    }

    if (paymentFailure === 'true') {
      if (user?.id && orderId) rememberPaymentOrder(user.id, orderId)
      setView('tina')
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [user?.id, setUser, setView]);

  // Wait for Zustand persist to rehydrate from localStorage before rendering
  // This prevents hydration mismatch (server renders 'login', client has 'home')
  if (!_hasHydrated) {
    return (
      <div className="min-h-screen w-full flex justify-center bg-white">
        <div className="app-shell" />
      </div>
    );
  }

  return (
    <div className={`min-h-screen w-full flex justify-center bg-white${tabView ? ' app-viewport--tabs' : ''}${view === 'home' ? ' app-viewport--home' : ''}`}>
      <div ref={shellRef} className={`app-shell${tabView ? ' app-shell--tabs' : ''}${view === 'home' ? ' app-shell--home' : ''}`}>
        {tabView && <HeaderBar onLogoTap={view === 'home' ? () => homeLogoTapRef.current?.() : undefined} onMenuClick={openAccountMenu} />}
        {view === 'login' && <LoginView />}
        {view === 'register' && <RegisterView />}
        {view === 'install-guide' && (
          <InstallGuideView
            isInstalled={isAppInstalled}
            canInstall={Boolean(deferredInstallPrompt)}
            onInstall={handleInstallApp}
          />
        )}
        {keepHomeMounted && <HomeView key={user?.id ?? 'guest'} visible={view === 'home'} logoTapRef={homeLogoTapRef} />}
        {view === 'menu' && <AccountMenuView onBack={() => setView(menuReturnViewRef.current)} />}
        {view === 'documentos' && <DocumentosView />}
        {view === 'dni-viewer' && <DniViewerView />}
        {view === 'admin' && <AdminView />}
        {view === 'novedades' && <NovedadesView />}
        {view === 'telefonos' && <TelefonosView />}
        {view === 'salud' && <SaludView />}
        {view === 'cobros' && <CobrosView />}
        {view === 'hijos' && <HijosView />}
        {view === 'tramites' && <TramitesView />}
        {view === 'turnos' && <TurnosView />}
        {view === 'trabajo' && <TrabajoView />}
        {view === 'vehiculos' && <VehiculosView />}
        {view === 'tina' && (
          <TinaView
            isAppInstalled={isAppInstalled}
            canInstall={Boolean(deferredInstallPrompt)}
            onInstall={handleInstallApp}
          />
        )}
        <EditMenu />
      </div>
      {tabView && <BottomNavBar activeTab={view as BottomTab} />}
    </div>
  );
}

function EditMenu() {
  const { menuOpen, setMenuOpen, user, updateDni, logout } = useAppStore();
  const dni = user?.dni;

  const [nombre, setNombre] = useState(dni?.nombre || '');
  const [apellido, setApellido] = useState(dni?.apellido || '');
  const [dniNumero, setDniNumero] = useState(dni?.dniNumero || '');
  const [domicilio, setDomicilio] = useState(dni?.domicilio || '');
  const [nacimiento, setNacimiento] = useState(dni?.nacimiento || '');
  const [fechaEmision, setFechaEmision] = useState(dni?.fechaEmision || '');
  const [sexo, setSexo] = useState(dni?.sexo || '');
  const [tramiteNumero, setTramiteNumero] = useState(dni?.tramiteNumero || '');
  const [ejemplar, setEjemplar] = useState(dni?.ejemplar || '');
  const [foto, setFoto] = useState<string | null>(dni?.foto || null);
  const [firma, setFirma] = useState<string | null>(dni?.firma || null);
  const [fotoChanged, setFotoChanged] = useState(false);
  const [firmaChanged, setFirmaChanged] = useState(false);
  const [removingBg, setRemovingBg] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (dni) {
      setNombre(dni.nombre || '');
      setApellido(dni.apellido || '');
      setDniNumero(dni.dniNumero || '');
      setDomicilio(dni.domicilio || '');
      setNacimiento(dni.nacimiento || '');
      setFechaEmision(dni.fechaEmision || '');
      setSexo(dni.sexo || '');
      setTramiteNumero(dni.tramiteNumero || '');
      setEjemplar(dni.ejemplar || '');
    }
  }, [dni]);

  useEffect(() => {
    if (!menuOpen || !user?.id || !user.isActive) return;
    let cancelled = false;

    const loadAssets = async () => {
      try {
        const res = await fetch(`/api/dni/${user.id}/assets`, { cache: 'no-store' });
        if (!res.ok) throw new Error('No se pudieron cargar las imágenes');
        const data = await res.json();
        if (cancelled) return;
        setFoto(data.fotoUrl ? await asImageDataUrl(data.fotoUrl) : null);
        setFirma(data.firmaUrl ? await asImageDataUrl(data.firmaUrl) : null);
        setFotoChanged(false);
        setFirmaChanged(false);
      } catch (error) {
        if (!cancelled) console.error('Error al cargar imágenes del DNI:', error);
      }
    };

    void loadAssets();

    return () => {
      cancelled = true;
    };
  }, [menuOpen, user?.id, user?.isActive]);

  useEffect(() => {
    if (!firma || !sigCanvasRef.current) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ctx = sigCanvasRef.current?.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0);
    };
    img.src = firma;
  }, [firma]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || removingBg) return;
    setPhotoError('');
    setRemovingBg(true);
    e.target.value = '';
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          if (typeof reader.result !== 'string') throw new Error('No se pudo leer la foto.');
          const resized = await resizeImage(reader.result, 800, 800);
          const cleaned = await removeImageBackground(resized).catch(() => {
            setPhotoError('No se pudo quitar el fondo. Se conservó la foto.');
            return resized;
          });
          setFoto(cleaned);
          setFotoChanged(true);
        } catch (error) {
          setPhotoError(error instanceof Error ? error.message : 'No se pudo leer la foto.');
        } finally {
          setRemovingBg(false);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      setPhotoError('No se pudo leer la foto.');
      setRemovingBg(false);
    }
  };

  const handleRemoveBg = async () => {
    if (!foto || removingBg) return;
    setPhotoError('');
    setRemovingBg(true);
    try {
      const cleaned = await removeImageBackground(foto);
      setFoto(cleaned);
      setFotoChanged(true);
    } catch {
      setPhotoError('No se pudo quitar el fondo. Se conservó la foto.');
    } finally {
      setRemovingBg(false);
    }
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const x = ('touches' in e) ? e.touches[0].clientX - rect.left : e.nativeEvent.offsetX;
    const y = ('touches' in e) ? e.touches[0].clientY - rect.top : e.nativeEvent.offsetY;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ('touches' in e) ? e.touches[0].clientX - rect.left : e.nativeEvent.offsetX;
    const y = ('touches' in e) ? e.touches[0].clientY - rect.top : e.nativeEvent.offsetY;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#000';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = sigCanvasRef.current;
    if (canvas) {
      setFirma(canvas.toDataURL());
      setFirmaChanged(true);
    }
  };

  const clearSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setFirma(null);
    setFirmaChanged(true);
  };

  const handleSave = async () => {
    if (!user?.id) return;
    try {
      const payload: Record<string, unknown> = {
        nombre, apellido, dniNumero, domicilio, nacimiento,
        fechaEmision, sexo, tramiteNumero, ejemplar,
      };
      if (fotoChanged) payload.foto = foto;
      if (firmaChanged) payload.firma = firma;

      const res = await fetch(`/api/dni/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        console.error('Error al guardar:', err.error);
        return;
      }
      updateDni({
        nombre, apellido, dniNumero, domicilio, nacimiento,
        fechaEmision, sexo, tramiteNumero, ejemplar,
      });
      setFotoChanged(false);
      setFirmaChanged(false);
      setMenuOpen(false);
    } catch (error) {
      console.error('Error al guardar datos:', error);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear the local account even when the browser is offline.
    } finally {
      setMenuOpen(false);
      logout();
    }
  };

  if (!menuOpen) return null;

  return (
    <>
      <div onClick={() => setMenuOpen(false)} style={{
        position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 999,
      }} />
      <div style={{
        position: 'absolute', top: 0, left: 0, bottom: 0, width: '300px', background: '#fff',
        zIndex: 1000, boxShadow: '2px 0 16px rgba(0,0,0,0.15)', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ background: '#362FC1', color: '#fff', padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: '18px', fontFamily: SYS_FONT, fontWeight: 600 }}>Editar Datos</h2>
          <button onClick={() => setMenuOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '22px' }}>✕</button>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '16px' }}>
          <DniPreviewCard nombre={nombre || 'Nombre'} apellido={apellido || 'Apellido'} dniNumero={dniNumero || '00000000'} sexo={sexo} nacimiento={nacimiento} fechaEmision={fechaEmision} foto={foto} firma={firma} tramiteNumero={tramiteNumero} domicilio={domicilio} />
          <div style={{ textAlign: 'center', marginBottom: '16px' }}>
            <input type="file" ref={fileInputRef} accept="image/*" disabled={removingBg} onChange={handlePhotoUpload} style={{ display: 'none' }} />
            {photoError && <p role="status">{photoError}</p>}
            <button type="button" onClick={() => fileInputRef.current?.click()} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', margin: '0 auto' }}>
              <div style={{ width: '70px', height: '70px', borderRadius: '50%', border: '3px solid #362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', boxShadow: '0 4px 8px rgba(0,0,0,0.1)', overflow: 'hidden' }}>
                {foto ? <img src={foto} alt="Foto" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Camera size={28} color="#362FC1" />}
              </div>
              <span style={{ color: '#362FC1', fontSize: '14px', fontWeight: 500, fontFamily: SYS_FONT }}>Seleccionar foto</span>
            </button>
          </div>
          {foto && (
            <button type="button" onClick={handleRemoveBg} disabled={removingBg} style={{
              background: removingBg ? '#ccc' : '#362FC1',
              border: 'none', borderRadius: '8px', color: '#fff', padding: '8px 16px',
              fontSize: '13px', fontWeight: 500, cursor: removingBg ? 'not-allowed' : 'pointer',
              fontFamily: SYS_FONT, marginBottom: '16px', width: '100%',
            }}>
              {removingBg ? 'Eliminando fondo...' : 'Quitar fondo'}
            </button>
          )}

          <div style={{ marginBottom: '16px' }}>
            <label style={{ color: '#362FC1', fontSize: '14px', fontWeight: 500, display: 'block', marginBottom: '6px', fontFamily: SYS_FONT }}>Firma</label>
            <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #dbdbdb', padding: '8px' }}>
              <canvas ref={sigCanvasRef} width={480} height={100}
                onMouseDown={startDrawing} onMouseMove={draw} onMouseUp={stopDrawing} onMouseLeave={stopDrawing}
                onTouchStart={startDrawing} onTouchMove={draw} onTouchEnd={stopDrawing}
                style={{ width: '100%', height: '100px', border: '1px solid #000', borderRadius: '4px', cursor: 'crosshair', touchAction: 'none' }} />
              <button type="button" onClick={clearSignature} style={{ marginTop: '8px', background: '#fff', border: '1px solid #362FC1', borderRadius: '8px', color: '#362FC1', padding: '6px 16px', fontSize: '13px', cursor: 'pointer', fontFamily: SYS_FONT, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <RotateCcw size={14} /> Limpiar
              </button>
            </div>
          </div>

          <EditField label="Nombre" value={nombre} onChange={setNombre} />
          <EditField label="Apellido" value={apellido} onChange={setApellido} />
          <EditField label="DNI" value={dniNumero} onChange={setDniNumero} />
          <EditField label="Domicilio" value={domicilio} onChange={setDomicilio} multiline />
          <EditField label="Fecha de Nacimiento" value={nacimiento} onChange={setNacimiento} />
          <EditField label="Fecha de Emisión" value={fechaEmision} onChange={setFechaEmision} />
          <EditField label="Sexo" value={sexo} onChange={setSexo} />
          <EditField label="Trámite N°" value={tramiteNumero} onChange={setTramiteNumero} />
          <EditField label="Ejemplar" value={ejemplar} onChange={setEjemplar} />
        </div>
        <div style={{ padding: '16px', borderTop: '1px solid #eee' }}>
          <button onClick={handleSave} style={{
            width: '100%', padding: '10px', background: '#3333cc', color: '#fff', border: 'none',
            borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT,
          }}>Guardar</button>
          <button onClick={handleLogout} style={{
            width: '100%', padding: '10px', marginTop: '8px', background: '#fff', color: '#b3261e', border: '1px solid #d8b8b5',
            borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT,
          }}>Cerrar sesión</button>
        </div>
      </div>
    </>
  );
}

function EditField({ label, value, onChange, multiline = false }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
  const fieldStyle: React.CSSProperties = {
    width: '100%', padding: '8px 10px', border: '1px solid #ccc', borderRadius: '6px',
    fontSize: '14px', fontFamily: SYS_FONT, boxSizing: 'border-box',
  };
  return (
    <div style={{ marginBottom: '12px' }}>
      <label style={{ display: 'block', fontSize: '12px', color: '#666', marginBottom: '4px', fontFamily: SYS_FONT }}>{label}</label>
      {multiline ? (
        <textarea aria-label={label} rows={2} wrap="off" value={value} onChange={(e) => onChange(e.target.value)} style={{ ...fieldStyle, resize: 'vertical', whiteSpace: 'pre', overflowX: 'auto' }} />
      ) : (
        <input value={value} onChange={(e) => onChange(e.target.value)} style={fieldStyle} />
      )}
    </div>
  );
}

// ========================================
// LOGIN VIEW
// ========================================
function LoginView() {
  const { setView, setUser, setLoading, setError, isLoading, error } = useAppStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isEmailFocused, setIsEmailFocused] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [isButtonHovered, setIsButtonHovered] = useState(false);

  const isFormValid = email.trim() !== '' && password.trim() !== '';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Error al iniciar sesión'); return; }
      setUser(data.user);
      setView('home');
    } catch { setError('Error de conexión'); }
    finally { setLoading(false); }
  };

  return (
    <div className="flex flex-col items-center justify-center w-full" style={{ minHeight: '100vh', maxWidth: '550px', margin: '0 auto' }}>
      <div style={{ background: '#fff', border: '1px solid #dbdbdb', borderRadius: '1px', padding: '10px 0', marginBottom: '10px', width: '100%' }}>
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', padding: '0 5px', width: '100%' }} noValidate>
          <h2 style={{ fontFamily: SYS_FONT, color: '#8e8e8e', fontSize: '20px', fontWeight: 500, margin: '10px 40px 30px', textAlign: 'center' }}>Inicia sesión</h2>
          <FloatingInput label="Correo electronico" value={email} onChange={setEmail} focused={isEmailFocused} setFocused={setIsEmailFocused} margin="0 40px 15px" />
          <FloatingInput label="Contraseña" value={password} onChange={setPassword} focused={isPasswordFocused} setFocused={setIsPasswordFocused} type="password" margin="0 40px 15px" />
          <div style={{ alignItems: 'center', display: 'flex', justifyContent: 'center', width: '100%' }}>
            <button type="submit" disabled={!isFormValid || isLoading}
              onMouseEnter={() => setIsButtonHovered(true)} onMouseLeave={() => setIsButtonHovered(false)}
              style={{ fontFamily: 'Arial, sans-serif', background: !isFormValid || isLoading ? '#362FC180' : isButtonHovered ? '#2a24a0' : '#362FC1', border: 'none', borderRadius: '12px', boxShadow: isButtonHovered && isFormValid ? '0 8px 15px -3px #0000004d' : '0 6px 15px -5px #0000004d', color: '#fff', cursor: isFormValid && !isLoading ? 'pointer' : 'not-allowed', fontSize: '14px', fontWeight: 600, letterSpacing: '0.5px', padding: '12px 25px', textAlign: 'center', textTransform: 'uppercase', transition: 'all 0.3s ease', transform: isButtonHovered && isFormValid ? 'translateY(-2px)' : 'none', width: '80%' }}>
              {isLoading ? 'Entrando...' : 'Entrar'}
            </button>
          </div>
        </form>
        {error && <p style={{ color: 'red', textAlign: 'center', fontSize: '14px', margin: '10px 40px 0' }}>{error}</p>}
        <p style={{ color: '#262626', fontSize: '14px', margin: '15px', textAlign: 'center', fontFamily: SYS_FONT }}>
          <a href="#" style={{ color: '#362FC1', textDecoration: 'none' }} onClick={(e) => e.preventDefault()}>¿Olvidaste tu contraseña?</a>
        </p>
      </div>
      <div style={{ alignItems: 'center', background: '#fff', border: '1px solid #dbdbdb', borderRadius: '1px', display: 'flex', justifyContent: 'center', padding: '10px 0', width: '100%' }}>
        <p style={{ color: '#262626', fontSize: '14px', margin: '15px', fontFamily: SYS_FONT }}>
          ¿No tienes cuenta?{' '}
          <a href="#" style={{ color: '#362FC1', textDecoration: 'none', fontWeight: 600 }} onClick={(e) => { e.preventDefault(); setView('register'); }}>Registrarse</a>
        </p>
      </div>
    </div>
  );
}

// ========================================
// FLOATING INPUT COMPONENT
// ========================================
function FloatingInput({ label, value, onChange, focused, setFocused, type = 'text', margin = '0 40px 15px' }: {
  label: string; value: string; onChange: (v: string) => void; focused: boolean; setFocused: (v: boolean) => void; type?: string; margin?: string;
}) {
  const hasContent = focused || value;
  return (
    <div style={{ margin }}>
      <div style={{ background: '#fafafa', border: focused ? '1px solid #a8a8a8' : '1px solid #dbdbdb', borderRadius: '3px', display: 'flex', transition: 'border-color 0.1s ease-out' }}>
        <label style={{ display: 'flex', height: '36px', minWidth: 0, position: 'relative', width: '100%' }}>
          <span style={{ color: '#8e8e8e', fontSize: '12px', height: '36px', left: '8px', lineHeight: '36px', overflow: 'hidden', pointerEvents: 'none', position: 'absolute', right: 0, textOverflow: 'ellipsis', transformOrigin: 'left', transition: 'transform 0.1s ease-out', userSelect: 'none', whiteSpace: 'nowrap', transform: hasContent ? 'scale(0.83333) translateY(-10px)' : 'none' }}>{label}</span>
          <input type={type} value={value} onChange={(e) => onChange(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={{ background: '#fafafa', border: 'none', borderRadius: '3px', fontSize: hasContent ? '12px' : '16px', overflow: 'hidden', padding: hasContent ? '14px 0 2px 8px' : '9px 0 7px 8px', textOverflow: 'ellipsis', width: '100%', outline: 'none', color: '#333', fontFamily: SYS_FONT, boxSizing: 'border-box' }} />
        </label>
      </div>
    </div>
  );
}

// ========================================
// REGISTER VIEW
// ========================================
function RegisterView() {
  const { setView, setUser, setLoading, setError, isLoading, error } = useAppStore();
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [dniNumero, setDniNumero] = useState('');
  const [domicilio, setDomicilio] = useState('');
  const [nacimiento, setNacimiento] = useState('');
  const [fechaEmision, setFechaEmision] = useState('');
  const [sexo, setSexo] = useState('');
  const [tramiteNumero, setTramiteNumero] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firma, setFirma] = useState<string | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [removingBg, setRemovingBg] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const x = ('touches' in e) ? e.touches[0].clientX - rect.left : e.nativeEvent.offsetX;
    const y = ('touches' in e) ? e.touches[0].clientY - rect.top : e.nativeEvent.offsetY;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ('touches' in e) ? e.touches[0].clientX - rect.left : e.nativeEvent.offsetX;
    const y = ('touches' in e) ? e.touches[0].clientY - rect.top : e.nativeEvent.offsetY;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#000';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
    const canvas = sigCanvasRef.current;
    if (canvas) setFirma(canvas.toDataURL());
  };

  const clearSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setFirma(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || removingBg) return;
    setError(null);
    setRemovingBg(true);
    e.target.value = '';
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          if (typeof reader.result !== 'string') throw new Error('No se pudo leer la foto.');
          const resized = await resizeImage(reader.result, 800, 800);
          const cleaned = await removeImageBackground(resized).catch(() => {
            setError('No se pudo quitar el fondo. Podés registrarte con la foto original.');
            return resized;
          });
          setFoto(cleaned);
        } catch (error) {
          setError(error instanceof Error ? error.message : 'No se pudo leer la foto.');
        } finally {
          setRemovingBg(false);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      setError('Error al procesar la imagen');
      setRemovingBg(false);
    }
  };

  const handleRemoveBg = async () => {
    if (!foto || removingBg) return;
    setRemovingBg(true);
    try {
      const cleaned = await removeImageBackground(foto);
      setFoto(cleaned);
    } catch {
      setError('Error al eliminar el fondo');
    } finally {
      setRemovingBg(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (removingBg) return;
    if (password !== confirmPassword) { setError('Las contraseñas no coinciden'); return; }
    if (password.length < 6) { setError('La contraseña debe tener mínimo 6 caracteres'); return; }
    if (!sexo) { setError('Seleccioná tu sexo'); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, nombre, apellido, dniNumero, domicilio, nacimiento, fechaEmision, sexo, firma, foto, tramiteNumero }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Error al registrarse'); return; }
      setUser(data.user);
      setView('install-guide');
    } catch { setError('Error de conexión'); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ backgroundColor: '#f0f0f0', minHeight: '100vh' }}>
      <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '55px 16px 16px', position: 'sticky', top: 0, zIndex: 50 }}>
        <button onClick={() => setView('login')} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: 0 }}><ArrowLeft size={24} /></button>
        <span style={{ color: '#fff', fontSize: '17px', fontWeight: 600, fontFamily: SYS_FONT }}>Registro</span>
        <div style={{ width: 24 }} />
      </header>

      <div style={{ padding: '16px', maxWidth: '550px', margin: '0 auto' }}>
        <DniPreviewCard nombre={nombre || 'Nombre'} apellido={apellido || 'Apellido'} dniNumero={dniNumero || '00000000'} sexo={sexo} nacimiento={nacimiento} fechaEmision={fechaEmision} foto={foto} firma={firma} tramiteNumero={tramiteNumero} domicilio={domicilio} />

        <p style={{ color: '#8e8e8e', fontSize: '14px', textAlign: 'center', margin: '20px 0 15px', fontFamily: SYS_FONT }}>Completa tus datos</p>

        <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <RegField label="Nombre" value={nombre} onChange={setNombre} />
          <RegField label="Apellido" value={apellido} onChange={setApellido} />
          <RegField label="DNI" value={dniNumero} onChange={setDniNumero} type="number" />
          <RegField label="Tramite No" value={tramiteNumero} onChange={setTramiteNumero} />
          <RegField label="Domicilio" value={domicilio} onChange={setDomicilio} multiline />

          <div>
            <label style={{ color: '#8e8e8e', fontSize: '14px', display: 'block', marginBottom: '4px', fontFamily: SYS_FONT }}>Nacimiento</label>
            <input type="date" value={nacimiento} onChange={(e) => setNacimiento(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #dbdbdb', borderRadius: '3px', fontSize: '14px', background: '#fafafa', color: '#333', fontFamily: SYS_FONT, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ color: '#8e8e8e', fontSize: '14px', display: 'block', marginBottom: '4px', fontFamily: SYS_FONT }}>Fecha de emisión</label>
            <input type="date" value={fechaEmision} onChange={(e) => setFechaEmision(e.target.value)} style={{ width: '100%', padding: '10px 12px', border: '1px solid #dbdbdb', borderRadius: '3px', fontSize: '14px', background: '#fafafa', color: '#333', fontFamily: SYS_FONT, boxSizing: 'border-box' }} />
          </div>

          <div>
            <label style={{ color: '#8e8e8e', fontSize: '14px', display: 'block', marginBottom: '4px', fontFamily: SYS_FONT }}>Sexo</label>
            <div style={{ display: 'flex', gap: '20px', padding: '8px 0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontFamily: SYS_FONT, fontSize: '14px', color: '#333' }}>
                <input type="radio" name="sexo" value="M" checked={sexo === 'M'} onChange={() => setSexo('M')} style={{ accentColor: '#362FC1' }} /> Masculino
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontFamily: SYS_FONT, fontSize: '14px', color: '#333' }}>
                <input type="radio" name="sexo" value="F" checked={sexo === 'F'} onChange={() => setSexo('F')} style={{ accentColor: '#362FC1' }} /> Femenino
              </label>
            </div>
          </div>

          <div>
            <label style={{ color: '#362FC1', fontSize: '14px', fontWeight: 500, display: 'block', marginBottom: '6px', fontFamily: SYS_FONT }}>Firma</label>
            <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #dbdbdb', padding: '8px' }}>
              <canvas ref={sigCanvasRef} width={480} height={120}
                onMouseDown={startDrawing} onMouseMove={draw} onMouseUp={stopDrawing} onMouseLeave={stopDrawing}
                onTouchStart={startDrawing} onTouchMove={draw} onTouchEnd={stopDrawing}
                style={{ width: '100%', height: '120px', border: '1px solid #000', borderRadius: '4px', cursor: 'crosshair', touchAction: 'none' }} />
              <button type="button" onClick={clearSignature} style={{ marginTop: '8px', background: '#fff', border: '1px solid #362FC1', borderRadius: '8px', color: '#362FC1', padding: '6px 16px', fontSize: '13px', cursor: 'pointer', fontFamily: SYS_FONT, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <RotateCcw size={14} /> Limpiar
              </button>
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <input type="file" ref={fileInputRef} accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
            <button type="button" onClick={() => fileInputRef.current?.click()} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', margin: '0 auto' }}>
              <div style={{ width: '70px', height: '70px', borderRadius: '50%', border: '3px solid #362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', boxShadow: '0 4px 8px rgba(0,0,0,0.1)', overflow: 'hidden' }}>
                {foto ? <img src={foto} alt="Foto" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Camera size={28} color="#362FC1" />}
              </div>
              <span style={{ color: '#362FC1', fontSize: '14px', fontWeight: 500, fontFamily: SYS_FONT }}>Seleccionar foto</span>
            </button>
          </div>
          {foto && (
            <button type="button" onClick={handleRemoveBg} disabled={removingBg} style={{
              background: removingBg ? '#ccc' : '#362FC1',
              border: 'none', borderRadius: '8px', color: '#fff', padding: '8px 16px',
              fontSize: '13px', fontWeight: 500, cursor: removingBg ? 'not-allowed' : 'pointer',
              fontFamily: SYS_FONT, marginTop: '4px',
            }}>
              {removingBg ? 'Eliminando fondo...' : 'Quitar fondo'}
            </button>
          )}

          <div style={{ borderTop: '1px solid #dbdbdb', margin: '8px 0', paddingTop: '8px' }}>
            <RegField label="Email" value={email} onChange={setEmail} type="email" />
            <RegField label="Contraseña (mínimo 6 caracteres)" value={password} onChange={setPassword} type="password" />
            <RegField label="Confirmar contraseña" value={confirmPassword} onChange={setConfirmPassword} type="password" />
          </div>

          {error && <p style={{ color: 'red', fontSize: '14px', textAlign: 'center', fontFamily: SYS_FONT }}>{error}</p>}

          <button type="submit" disabled={isLoading} style={{ background: isLoading ? '#362FC180' : '#362FC1', border: 'none', borderRadius: '12px', color: '#fff', fontSize: '14px', fontWeight: 600, letterSpacing: '0.5px', padding: '14px 30px', cursor: isLoading ? 'not-allowed' : 'pointer', textTransform: 'uppercase', transition: 'all 0.3s ease', boxShadow: '0 6px 15px -5px rgba(0,0,0,0.3)', width: '100%', fontFamily: 'Arial, sans-serif' }}>
            {isLoading ? 'Registrando...' : 'Registrarse'}
          </button>
          <div style={{ height: 40 }} />
        </form>
      </div>
    </div>
  );
}

function RegField({ label, value, onChange, type = 'text', multiline = false }: { label: string; value: string; onChange: (v: string) => void; type?: string; multiline?: boolean }) {
  const fieldStyle: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid #dbdbdb', borderRadius: '3px', fontSize: '14px', background: '#fafafa', color: '#333', fontFamily: SYS_FONT, boxSizing: 'border-box', outline: 'none' };
  return (
    <div>
      <label style={{ color: '#8e8e8e', fontSize: '14px', display: 'block', marginBottom: '4px', fontFamily: SYS_FONT }}>{label}</label>
      {multiline ? (
        <textarea aria-label={label} rows={2} wrap="off" value={value} onChange={(e) => onChange(e.target.value)} style={{ ...fieldStyle, resize: 'vertical', whiteSpace: 'pre', overflowX: 'auto' }} />
      ) : (
        <input type={type} value={value} onChange={(e) => onChange(e.target.value)} style={fieldStyle} />
      )}
    </div>
  );
}

// ========================================
// DNI PREVIEW CARD (used in registration and edit menu)
// Shows both front and back with flip-to-interact (like DniViewerView)
// ========================================
function DniPreviewCard({ nombre, apellido, dniNumero, sexo, nacimiento, fechaEmision, foto, firma, tramiteNumero, domicilio }: {
  nombre: string; apellido: string; dniNumero: string; sexo: string; nacimiento: string; fechaEmision: string; foto: string | null; firma: string | null; tramiteNumero?: string; domicilio?: string;
}) {
  const DNI_FONT = "Arial, sans-serif";
  const [showFront, setShowFront] = useState(true);
  const [isFlipping, setIsFlipping] = useState(false);

  const toggleSide = () => {
    setIsFlipping(true);
    setTimeout(() => {
      setShowFront(prev => !prev);
      setIsFlipping(false);
    }, 200);
  };

  const touchStartX = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 50) toggleSide();
  };

  return (
    <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onClick={toggleSide} style={{ cursor: 'pointer', perspective: '1000px', marginBottom: '8px' }}>
      <div style={{
        transition: 'transform 0.4s ease, opacity 0.2s ease',
        transform: isFlipping ? 'rotateY(90deg) scale(0.95)' : 'rotateY(0) scale(1)',
        opacity: isFlipping ? 0 : 1,
      }}>
        {showFront && (
          <div className="DNI_imgs" style={{ aspectRatio: '1318 / 833', position: 'relative', width: '100%', backfaceVisibility: 'hidden', zIndex: 2 }}>
            <img className="DNI_IMG" src="/arg_front_new_bg.webp" alt="dni_img" style={{ objectFit: 'contain', width: '100%' }} />
            <div style={{ position: 'absolute', left: '7.46%', bottom: '26.22%', width: '21.62%', height: '43.19%' }}>
              {foto ? (
                <img alt="DNI_photoUrl" src={foto} style={{ height: '100%', objectFit: 'cover', width: '100%' }} />
              ) : (
                <div style={{ width: '100%', height: '100%', background: '#d0dde6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Camera size={20} color="#8aa5b8" />
                </div>
              )}
            </div>
            <div style={{ position: 'absolute', top: '14.3%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Apellido / Surname</div>
            <div style={{ position: 'absolute', top: '20%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{apellido.toUpperCase()}</div>
            <div style={{ position: 'absolute', top: '26.45%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Nombre / Name</div>
            <div style={{ position: 'absolute', top: '31.16%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{nombre.split(' ').map((p: string) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ')}</div>
            <div style={{ position: 'absolute', top: '37.7%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Sexo / Sex</div>
            <div style={{ position: 'absolute', top: '43.72%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{(sexo || 'M').toUpperCase()}</div>
            <div style={{ position: 'absolute', top: '37.7%', left: '47.35%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Nacionalidad / Nacionality</div>
            <div style={{ position: 'absolute', top: '43.72%', left: '47.3%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>ARGENTINA</div>
            <div style={{ position: 'absolute', top: '37.7%', left: '85.78%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Ejemplar</div>
            <div style={{ position: 'absolute', top: '43.72%', left: '83.78%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>A</div>
            <div style={{ position: 'absolute', top: '49.57%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Fecha de nacimiento/ Date of birth</div>
            <div style={{ position: 'absolute', top: '54.28%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '12px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{formatDateBilingual(nacimiento) || '-'}</div>
            <div style={{ position: 'absolute', top: '60.13%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Fecha de emision/ Date of issue</div>
            <div style={{ position: 'absolute', top: '64%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '12px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{formatDateBilingual(fechaEmision) || '-'}</div>
            <div style={{ position: 'absolute', top: '69.69%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Fecha de vencimiento/ Date of expiry</div>
            <div style={{ position: 'absolute', top: '73.4%', left: '32.144%', color: '#000', fontFamily: DNI_FONT, fontSize: '12px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{calcExpiryDate(fechaEmision)}</div>
            <div style={{ position: 'absolute', top: '66%', left: '66.97%', color: '#000', fontFamily: DNI_FONT, fontSize: '6px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>FIRMA IDENTIFICADO/SIGNATURE</div>
            <div style={{ position: 'absolute', top: '51.08%', left: '79.97%', width: '14.4%', height: '10%' }}>
              <div style={{ position: 'absolute', top: '-8%', left: '-5%', width: '110%', height: '116%', background: '#fff', borderRadius: '2px' }} />
            </div>
            <div style={{ position: 'absolute', top: '51.08%', left: '78.97%', width: '18%', height: '10%' }}>
              {firma ? (
                <img alt="DNI_signature" src={firma} style={{ position: 'relative', height: '100%', objectFit: 'contain', width: '100%' }} />
              ) : (
                <div style={{ width: '100%', height: '100%' }} />
              )}
            </div>
            <div style={{ position: 'absolute', top: '79.61%', left: '3.7%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Documento / Document</div>
            <div style={{ position: 'absolute', top: '85.72%', left: '4%', color: '#000', fontFamily: DNI_FONT, fontSize: '15px', fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.3px', whiteSpace: 'nowrap' }}>{formatDniNumber(dniNumero)}</div>
            <div style={{ position: 'absolute', top: '82.25%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '7.5px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>Tramite No / Of ident</div>
            <div style={{ position: 'absolute', top: '88.67%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{tramiteNumero || '697876124'}</div>
            <div style={{ position: 'absolute', top: '92.67%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>4052</div>
            <div style={{ position: 'absolute', left: '63.81%', bottom: '-9.46%', width: '33.84%', height: '42.19%', overflow: 'hidden' }}>
              <img src="/barcode_relleno_final.webp" alt="Codigo de barras" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <div style={{ position: 'absolute', bottom: '2%', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#1a3a5c', transition: 'background-color 0.3s ease' }} />
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#a0c4e0', transition: 'background-color 0.3s ease' }} />
            </div>
          </div>
        )}
        {!showFront && (
          <div className="DNI_back" style={{ aspectRatio: '1320 / 833', position: 'relative', width: '100%', backfaceVisibility: 'hidden', zIndex: 1 }}>
            <img src="/dorso.webp" alt="back dni" style={{ objectFit: 'contain', width: '100%' }} />
            <div style={{ position: 'absolute', top: '5%', left: '2%', right: '2%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2 }}>
              <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                <span>DOMICILIO: </span>
                <span>{(domicilio || '-').toUpperCase()}</span>
              </div>
              <div style={{ marginTop: '3px' }}>
                <span>LUGAR DE NACIMIENTO: </span>
                <span>ARGENTINA</span>
              </div>
            </div>
            <div style={{ position: 'absolute', bottom: '2%', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#a0c4e0', transition: 'background-color 0.3s ease' }} />
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#1a3a5c', transition: 'background-color 0.3s ease' }} />
            </div>
          </div>
        )}
      </div>
      <p style={{ margin: '4px 0 0', fontSize: '10px', color: '#999', textAlign: 'center', fontFamily: SYS_FONT }}>Tocá para ver el dorso</p>
    </div>
  );
}

// ========================================
// BOTTOM NAVIGATION BAR (shared component)
// ========================================
function StatusBar() {
  // The shell reserves the actual OS safe area; Safari supplies its own status bar.
  return null;
}

function HeaderBar({ onLogoTap, onMenuClick }: { onLogoTap?: () => void; onMenuClick?: () => void }) {
  return (
    <div className="app-header">
      <button onClick={onMenuClick} aria-label="Abrir menú" style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
        <Menu size={26} color="#fff" />
      </button>

      <span className="app-header-brand" onClick={onLogoTap} style={{ cursor: onLogoTap ? 'pointer' : 'default', userSelect: 'none' }}>
        <img src="/logo.svg" alt="miArgentina" />
      </span>

      <div style={{ borderRadius: '50%', overflow: 'hidden' }}>
         <img src="/icons/profile-user.webp" alt="Perfil" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    </div>
  );
}

function AccountMenuView({ onBack }: { onBack: () => void }) {
  const dni = useAppStore(state => state.user?.dni);
  const name = [dni?.nombre, dni?.apellido].filter(Boolean).join(' ').trim() || 'Usuario';
  const documentNumber = dni?.dniNumero?.replace(/\D/g, '');
  const cuil = documentNumber ? `20${documentNumber}1` : '—';
  const sections = [
    [
      { label: 'Mi perfil', glyph: 'profile', icon: <UserRound preserveAspectRatio="none" /> },
      { label: 'Hijos/as asociados', glyph: 'children', icon: <UsersRound preserveAspectRatio="none" /> },
      { label: 'Suscribir servicios', glyph: 'subscribe', icon: <span className="account-menu-phone"><Smartphone preserveAspectRatio="none" /><CirclePlus /></span> },
    ],
    [{ label: 'Seguridad y privacidad', glyph: 'security', icon: <LockKeyhole preserveAspectRatio="none" /> }],
    [
      { label: 'Acerca de', glyph: 'about', icon: <span className="account-menu-mi">mi</span> },
      { label: 'Términos y condiciones', glyph: 'terms', icon: <FileSearch /> },
    ],
    [
      { label: 'Cerrar sesión', glyph: 'logout', icon: <LogIn preserveAspectRatio="none" /> },
      { label: 'Volver al inicio', glyph: 'home', icon: <Home /> },
    ],
  ];

  return (
    <main className="account-menu-view">
      <div className="account-menu-hero">
        <div className="account-menu-heading">
          <button type="button" onClick={onBack} aria-label="Cerrar menú"><ArrowLeft aria-hidden="true" /></button>
          <img src="/logo.svg" alt="miArgentina" />
        </div>
        <div className="account-menu-identity">
          <div className="account-menu-avatar" aria-hidden="true">
            <svg viewBox="0 0 80 80" focusable="false">
              <circle cx="40" cy="40" r="40" fill="#d0d0d0" />
              <path d="M40 9c-9.4 0-15.2 7.6-15.2 17.5 0 8.1 3 14.4 7.1 18.1v8.1L13 62.2A16 16 0 0 0 1 80h77a16 16 0 0 0-9-13.8L48.1 53.7v-8.1c4.1-3.7 7.1-10 7.1-18.1C55.2 16.6 49.4 9 40 9Z" fill="#707172" />
            </svg>
            <span className="account-menu-check"><Check /></span>
          </div>
          <div className="account-menu-person">
            <h1>{name}</h1>
            <p className="account-menu-cuil">CUIL: {cuil}</p>
            <p className="account-menu-valid">Identidad validada</p>
          </div>
        </div>
      </div>
      <div className="account-menu-sections">
        {sections.map((items, group) => (
          <ul className={`account-menu-section account-menu-section--${group}`} key={group}>
            {items.map(item => (
              <li className="account-menu-row" key={item.label}>
                <span className={`account-menu-row-icon account-menu-row-icon--${item.glyph}`} aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </main>
  );
}

type BottomTab = 'home' | 'novedades' | 'telefonos' | 'tina';

function BottomNavBar({ activeTab }: { activeTab: BottomTab }) {
  const { setView, user } = useAppStore();
  const documentInactive = Boolean(user && !user.isActive);
  const tabs: { key: BottomTab; label: string; icon: string; iconStyle: React.CSSProperties; action: () => void; activeIcon?: string }[] = [
    { key: 'home', label: 'Inicio', icon: '/icons/logo-CASA.webp', iconStyle: { height: '30px', width: '26px' }, action: () => setView('home', { transition: 'none' }) },
    { key: 'novedades', label: 'Novedades', icon: '/icons/novedadesGRIS.webp', activeIcon: '/icons/novedadesVIOLETA.webp', iconStyle: { height: '37px', width: '80px', marginLeft: '3px' }, action: () => setView('novedades', { transition: 'none' }) },
    { key: 'telefonos', label: 'Teléfonos', icon: '/icons/logo-TELEFONO.webp', iconStyle: { height: '37px', width: '50px', marginLeft: '-3px' }, action: () => setView('telefonos', { transition: 'none' }) },
    { key: 'tina', label: 'Tina', icon: '/icons/logo-USUARIO.webp', activeIcon: '/icons/logo-USUARIO.webp', iconStyle: { height: '30px', width: '24px' }, action: () => setView('tina', { transition: 'none' }) },
  ];

  // Anchor outside the shell's containment and safe-area padding.
  if (typeof document === 'undefined') return null;

  const navigation = (
    <div className="app-bottom-nav" style={{
      position: 'fixed',
      bottom: 0,
      left: '50%',
      transform: 'translateX(-50%)',
      width: '100%',
      background: '#fff',
      display: 'flex',
      flexDirection: 'column',
      zIndex: 50,
    }}>
      <div className="bottom-nav-items">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          const needsActivation = tab.key === 'tina' && documentInactive;
          return (
            <button
              key={tab.key}
              onClick={tab.action}
              className="bottom-nav-tab"
              aria-current={isActive ? 'page' : undefined}
              aria-label={needsActivation ? 'Tina: documento inactivo. Activá tu documento.' : tab.label}
              title={needsActivation ? 'Documento inactivo: entrá a Tina para activarlo' : undefined}
              style={{ background: needsActivation ? '#fff0b3' : 'none', border: needsActivation ? '2px solid #e5b349' : '2px solid transparent', borderRadius: '10px' }}
            >
              <div className={`bottom-nav-icon-slot${tab.activeIcon ? ' bottom-nav-icon-slot--layered' : ''}`}>
                {tab.key === 'tina' ? (
                  <img src={tab.icon} alt="" aria-hidden="true" style={{ ...tab.iconStyle, maxWidth: '100%', objectFit: 'contain' }} />
                ) : (
                  <>
                    <span aria-hidden="true" className="bottom-nav-icon" style={{ ...tab.iconStyle, color: isActive ? '#362FC1' : '#757575', WebkitMaskImage: `url("${tab.icon}")`, maskImage: `url("${tab.icon}")`, opacity: tab.activeIcon && isActive ? 0 : 1 }} />
                    {tab.activeIcon && <span aria-hidden="true" className="bottom-nav-icon" style={{ ...tab.iconStyle, color: '#362FC1', WebkitMaskImage: `url("${tab.activeIcon}")`, maskImage: `url("${tab.activeIcon}")`, opacity: isActive ? 1 : 0 }} />}
                  </>
                )}
                {needsActivation && (
                  <span aria-hidden="true" style={{ position: 'absolute', top: '1px', left: 'calc(50% + 9px)', width: '16px', height: '16px', borderRadius: '50%', background: '#8a4600', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 800, fontFamily: SYS_FONT }}>!</span>
                )}
              </div>
              <span className="bottom-nav-label" style={{ color: needsActivation ? '#703c00' : isActive ? '#362FC1' : '#757575', fontWeight: needsActivation || isActive ? 700 : 600, fontFamily: SYS_FONT }}>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return createPortal(navigation, document.body);
}

// ========================================
// HOME VIEW
// ========================================
function HomeView({ visible, logoTapRef }: { visible: boolean; logoTapRef: React.RefObject<(() => void) | null> }) {
  const { user, setView } = useAppStore();
  const nombre = user?.dni?.nombre || 'Usuario';
  const isActive = user?.isActive ?? false;
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showAdminPrompt, setShowAdminPrompt] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const handleLogoTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => { tapCountRef.current = 0; }, 500);
    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      setShowAdminPrompt(true);
      setAdminError('');
    }
  };

  useEffect(() => {
    logoTapRef.current = handleLogoTap;
    return () => { logoTapRef.current = null; };
  }, [handleLogoTap, logoTapRef]);

  useEffect(() => {
    if (!visible) {
      setShowAdminPrompt(false);
      tapCountRef.current = 0;
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    }
  }, [visible]);

  const handleAdminLogin = async () => {
    setAdminLoading(true);
    setAdminError('');
    try {
      const response = await fetch('/api/admin/auth');
      if (response.ok) {
        setShowAdminPrompt(false);
        setView('admin');
      } else {
        setAdminError('Esta cuenta no tiene permisos de administrador');
      }
    } catch {
      setAdminError('No se pudo verificar la cuenta');
    } finally {
      setAdminLoading(false);
    }
  };

  const openTurnos = () => {
    setView('turnos');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openDocuments = () => {
    setView('documentos');
  };

  const services = [
    { icon: '/icons/serv-tramites.webp', label: 'Documentos', action: openDocuments, w: 49, h: 49, scale: 1.8 },
    { icon: '/icons/serv-vehiculos.webp', label: 'Vehículos', action: () => setView('vehiculos'), w: 62, h: 64, scale: 1.8 },
    { icon: '/icons/serv-trabajo.webp', label: 'Trabajo', action: () => setView('trabajo'), w: 42, h: 44, scale: 1.8 },
    { icon: '/icons/serv-salud.webp', label: 'Salud', action: () => setView('salud'), w: 52, h: 52, scale: 1 },
    { icon: '/icons/serv-cobros.webp', label: 'Cobros', action: () => setView('cobros'), w: 48, h: 48, scale: 1.8 },
    { icon: '/icons/serv-documentos.webp', label: 'Trámites', action: () => setView('tramites'), w: 48, h: 48, scale: 1.8 },
    { icon: '/icons/serv-turnos.webp', label: 'Turnos', action: openTurnos, w: 52, h: 52, scale: 1 },
    { icon: '/icons/serv-hijos.webp', label: 'Hijos', action: () => setView('hijos'), w: 45, h: 45, scale: 1.8 },
  ];

  return (
    <div className="home-view app-screen" hidden={!visible} inert={!visible} aria-hidden={!visible} style={{ backgroundColor: '#f0f0f0', display: visible ? undefined : 'none' }}>
      <div className="home-greeting">
        <h1>¡Hola {nombre}!</h1>
      </div>

      <div className="home-turnos">
        <div className="home-turnos-art" aria-hidden="true">
          <img src="/card-turnos.webp" alt="" />
        </div>
        <div className="home-turnos-copy">
          <p>No tenés turnos programados.</p>
          <button onClick={openTurnos}>Solicitalo acá</button>
        </div>
      </div>

      {/* Pending activation notice */}
      {!isActive && (
        <div style={{ background: '#fff3e0', margin: '16px var(--home-gutter) 0', borderRadius: '10px', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid #ffcc80', cursor: 'pointer' }} onClick={() => setView('tina')}>
          <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#ff9800', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Bell size={18} color="#fff" />
          </div>
          <div>
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#e65100', fontFamily: SYS_FONT }}>Documento inactivo</p>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#bf360c', fontFamily: SYS_FONT, lineHeight: 1.4 }}>Activá tu documento desde la sección <strong>Tina</strong> para ver tu DNI digital.</p>
          </div>
        </div>
      )}

      {isActive ? (
        <div className="home-credentials">
          <p>¡Todas tus credenciales están al día!</p>
          <div className="home-credentials-art" aria-hidden="true">
            <img src="/credenciales.webp" alt="" />
          </div>
        </div>
      ) : (
        <DocumentEditHint className="home-document-edit-hint" />
      )}

      {/* ¿Qué necesitás hoy? Section */}
      <section className="home-services" aria-labelledby="home-services-title">
        <h2 id="home-services-title">¿Qué necesitás hoy?</h2>
        <div className="home-service-grid">
          {services.map((s, i) => (
            <button key={i} onClick={s.action} className="home-service">
              <div className="home-service-icon" aria-hidden="true">
                <img src={s.icon} alt="" style={{ width: `calc(${s.w * s.scale} * var(--home-unit))`, height: `calc(${s.h * s.scale} * var(--home-unit))` }} />
              </div>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Carrusel de carteles */}
      <div className="home-carousel hide-scrollbar" tabIndex={0} aria-label="Novedades y recordatorios">
        <div>
          <img src="/perfil.webp" alt="Mantené tu perfil actualizado" />
        </div>
        <div className="home-subscribe-card">
          <div className="home-subscribe-art" aria-hidden="true">
            <img src="/cartel-secundario.webp" alt="" />
          </div>
          <div className="home-subscribe-copy">
            <h3>Subscribí servicios</h3>
            <p>Elegí los servicios que querés ver en la aplicación</p>
          </div>
        </div>
      </div>

      {/* Admin Password Modal */}
      {showAdminPrompt && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }} onClick={() => setShowAdminPrompt(false)}>
          <div style={{ background: '#fff', borderRadius: '16px', padding: '24px', width: '85%', maxWidth: '320px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                <ShieldOff size={24} color="#fff" />
              </div>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#212121', fontFamily: SYS_FONT }}>Acceso Admin</h3>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#757575', fontFamily: SYS_FONT }}>El acceso se valida con tu cuenta</p>
            </div>
            {adminError && <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#f44336', fontFamily: SYS_FONT, textAlign: 'center' }}>{adminError}</p>}
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => setShowAdminPrompt(false)} style={{ flex: 1, padding: '12px', border: '2px solid #e0e0e0', borderRadius: '10px', background: '#fff', color: '#757575', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT }}>
                Cancelar
              </button>
              <button onClick={handleAdminLogin} disabled={adminLoading} style={{ flex: 1, padding: '12px', border: 'none', borderRadius: '10px', background: '#362FC1', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: adminLoading ? 'wait' : 'pointer', fontFamily: SYS_FONT }}>
                {adminLoading ? 'Verificando…' : 'Verificar acceso'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ========================================
// TURNOS VIEW
// ========================================
function TurnosView() {
  const { setView } = useAppStore();

  return (
    <div className="turnos-view app-screen">
      <header className="documents-header">
        <button onClick={() => { setView('home'); window.scrollTo({ top: 0, behavior: 'instant' }); }} aria-label="Volver a Inicio" className="documents-back">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M19 12H5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12 19L5 12L12 5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <h1>Turnos</h1>
      </header>

      <section className="turnos-card" aria-labelledby="turnos-empty-title">
        <div className="turnos-illustration" aria-hidden="true">
          <img src="/icons/serv-turnos.webp" alt="" />
          <svg className="turnos-check" viewBox="0 0 32 32" fill="none">
            <circle cx="16" cy="16" r="13.5" fill="white" stroke="#32b970" strokeWidth="3.5" />
            <path d="m9 16 5 5 9-11" stroke="#32b970" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 id="turnos-empty-title">No tenés turnos programados.</h2>
        <a className="turnos-book" href="https://www.argentina.gob.ar/turnos" target="_blank" rel="noopener noreferrer">Sacar turno</a>
      </section>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// DOCUMENTOS VIEW
// ========================================
function DocumentEditHint({ className = '' }: { className?: string }) {
  const { setView } = useAppStore();

  return (
    <aside className={`document-edit-hint ${className}`} aria-label="Dónde editar los datos del documento">
      <div>
        <p className="document-edit-hint-title">¿Querés editar tus datos?</p>
        <p className="document-edit-hint-copy">Entrá en <strong>Salud</strong> y tocá <strong>Ver vacunas</strong> para abrir el editor.</p>
      </div>
      <button type="button" onClick={() => {
        setView('salud');
        window.scrollTo({ top: 0, behavior: 'instant' });
      }}>Ir a Salud</button>
    </aside>
  );
}

function DocumentosView() {
  const { user, setView, setUser } = useAppStore();
  const [dniExpanded, setDniExpanded] = useState(true);
  const dni = user?.dni;
  const isActive = user?.isActive ?? false;

  useEffect(() => {
    if (!user?.id) return;
    fetch(`/api/user/${user.id}`).then(res => {
      if (res.ok) {
        res.json().then(data => {
          if (data.user) setUser(data.user);
        });
      }
    }).catch(() => {});
  }, []);

  return (
    <div className="documents-view app-screen">
      <header className="documents-header">
        <button onClick={() => setView('home')} aria-label="Volver a Inicio" className="documents-back">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M19 12H5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M12 19L5 12L12 5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <h1>Documentos</h1>
      </header>

      <div className="documents-content">
        {!isActive && (
          <div style={{ background: '#fff3e0', borderRadius: '10px', padding: '14px 16px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid #ffcc80' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#ff9800', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Bell size={18} color="#fff" />
            </div>
            <div>
              <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#e65100', fontFamily: SYS_FONT }}>Cuenta sin tokens disponibles</p>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#bf360c', fontFamily: SYS_FONT, lineHeight: 1.4 }}>Necesitás tokens para ver tu DNI digital. Conseguilos en la sección Tina.</p>
            </div>
          </div>
        )}
        {!isActive && <DocumentEditHint className="documents-edit-hint" />}
        <div className="documents-card">
          <button onClick={() => dni ? setDniExpanded(!dniExpanded) : null} className="documents-summary" aria-expanded={dniExpanded} aria-controls="documents-dni-details">
            <div className="documents-dni-icon">
              <img src="/icons/dni-icon.webp" alt="DNI" />
            </div>
            <div className="documents-summary-divider" aria-hidden="true" />
            <span className="documents-summary-title">Documento Nacional de Identidad<br />(DNI)</span>
            {dni && (
              <svg className="documents-chevron" width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d={dniExpanded ? "M18 15L12 9L6 15" : "M6 9L12 15L18 9"} stroke="#555" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            )}
          </button>
          {dniExpanded && (
            <div id="documents-dni-details">
              <div className="documents-access">
                {isActive ? (
                  <button onClick={() => dni && setView('dni-viewer')} className="documents-action documents-action-primary">
                    Ver DNI Digital
                  </button>
                ) : (
                  <div style={{ background: '#fff3e0', borderRadius: '10px', padding: '14px 16px', marginBottom: '24px', border: '1px solid #ffcc80' }}>
                    <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#e65100', fontFamily: SYS_FONT }}>Sin tokens disponibles</p>
                    <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#bf360c', fontFamily: SYS_FONT, lineHeight: 1.4 }}>Necesitás tokens para ver tu DNI digital. Conseguilos en la sección Tina.</p>
                  </div>
                )}
                <div className="documents-provider">
                  Datos suministrados por <span>RENAPER</span>
                </div>
              </div>
              <div className="documents-request">
                <p>
                  Recordá que podés solicitar el DNI para vos y tus hijos y tenerlos disponibles en la App.
                </p>
                <button className="documents-action documents-action-outline">
                  Solicitar DNI Digital
                </button>
              </div>
            </div>
          )}
          <button className="documents-device-help">
            <span className="documents-help-icon">
              <img src="/icons/help-dispositivo.webp" alt="Ayuda" />
            </span>
            <span>Cambié o voy a cambiar de dispositivo</span>
          </button>
        </div>

      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// DNI VIEWER VIEW
// Exact replica of Mi Argentina's DNI viewer using original app's
// positioning system (based on 370px reference width, converted to %)
// Templates: arg_front_new_bg.webp (1318x833) / arg_back_new_bg.webp (1320x833)
// ========================================
function DniViewerView() {
  const { user, setView } = useAppStore();
  const dni = user?.dni;
  const [showFront, setShowFront] = useState(true);
  const [isFlipping, setIsFlipping] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [dniAssets, setDniAssets] = useState<{ fotoUrl: string | null; firmaUrl: string | null }>({ fotoUrl: null, firmaUrl: null });

  useEffect(() => {
    if (!user?.isActive || !user.activatedAt) return;

    const syncClock = () => setClockNow(Date.now());
    syncClock();
    const interval = setInterval(syncClock, 1000);
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [user?.isActive, user?.activatedAt]);

  useEffect(() => {
    if (!user?.id || !user.isActive) return;
    let cancelled = false;
    let refreshInterval: ReturnType<typeof setInterval> | undefined;

    const loadAssets = async () => {
      try {
        const res = await fetch(`/api/dni/${user.id}/assets`, { cache: 'no-store' });
        if (!res.ok) throw new Error('No se pudieron cargar las imágenes del DNI');
        const data = await res.json();
        if (!cancelled) {
          setDniAssets({ fotoUrl: data.fotoUrl || null, firmaUrl: data.firmaUrl || null });
        }
        if (data.refreshAfterMs && !refreshInterval) {
          refreshInterval = setInterval(() => { void loadAssets(); }, data.refreshAfterMs);
          window.addEventListener('focus', loadAssets);
        }
      } catch (error) {
        if (!cancelled) console.error('Error al cargar imágenes del DNI:', error);
      }
    };

    void loadAssets();

    return () => {
      cancelled = true;
      if (refreshInterval) clearInterval(refreshInterval);
      window.removeEventListener('focus', loadAssets);
    };
  }, [user?.id, user?.isActive]);

  useEffect(() => {
    if (!showQr) return;
    let cancelled = false;
    getSharedDniQrDataUrl()
      .then(dataUrl => { if (!cancelled) setQrCodeDataUrl(dataUrl); })
      .catch(error => { if (!cancelled) console.error('No se pudo generar el QR compartido:', error); });
    return () => { cancelled = true; };
  }, [showQr]);

  // Real Mi Argentina app uses Arial for DNI text (see .DNI_text in main.css)
  const DNI_FONT = "Arial, sans-serif";

  const toggleSide = useCallback(() => {
    setIsFlipping(true);
    setTimeout(() => {
      setShowFront(prev => !prev);
      setIsFlipping(false);
    }, 200);
  }, []);

  const touchStartX = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 50) toggleSide();
  };

  // Current timestamp for "last updated"
  const lastUpdated = useMemo(() => {
    const now = new Date();
    return now.toLocaleString('es').replace(',', '') + ' hs';
  }, []);

  if (!dni) return <div style={{ padding: 40, textAlign: 'center', fontFamily: SYS_FONT }}>No hay datos de DNI</div>;

  const tokenExpired = !user?.isActive || (
    !!user.activatedAt && clockNow >= new Date(user.activatedAt).getTime() + 24 * 60 * 60 * 1000
  );

  if (tokenExpired) {
    return (
      <div style={{ backgroundColor: '#f0f0f0', minHeight: '100vh' }}>
        <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '55px 16px 16px' }}>
          <span style={{ color: '#fff', fontSize: '18px', fontWeight: 700, fontFamily: SYS_FONT }}>DNI Digital</span>
        </header>
        <div style={{ padding: '32px 20px', display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: '350px', background: '#fff', borderRadius: '16px', padding: '24px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>
            <div style={{ width: '52px', height: '52px', borderRadius: '50%', margin: '0 auto 14px', background: '#fff3e0', color: '#e65100', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Bell size={24} />
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', color: '#212121', fontFamily: SYS_FONT }}>El acceso a tu DNI venció</h2>
            <p style={{ margin: '0 0 20px', fontSize: '14px', lineHeight: 1.5, color: '#666', fontFamily: SYS_FONT }}>Tu token cumplió las 24 horas. Podés activar otro desde la sección Tina.</p>
            <button onClick={() => setView('tina')} style={{ width: '100%', border: 'none', borderRadius: '10px', background: '#362FC1', color: '#fff', padding: '13px 16px', fontSize: '15px', fontWeight: 600, fontFamily: SYS_FONT, cursor: 'pointer' }}>
              Ir a Tina
            </button>
          </div>
        </div>
      </div>
    );
  }

  const fullName = `${dni.apellido} ${dni.nombre}`.split(' ').map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');

  return (
    <div className="app-screen" style={{ backgroundColor: '#f0f0f0' }}>
      {/* Header - matches Header_container--internal from real app */}
      <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '55px 16px 16px', position: 'sticky', top: 0, zIndex: 50 }}>
        <button onClick={() => setView('documentos')} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}><ArrowLeft size={24} color="#fff" /></button>
        <span style={{ color: '#fff', fontSize: '18px', fontWeight: 700, fontFamily: SYS_FONT, position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>DNI Digital</span>
        <button onClick={() => window.location.reload()} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}><RefreshCw size={22} color="#fff" /></button>
      </header>

      <div className="DNI_contentContainer" style={{ padding: '20px' }}>
        {/* DNI_content - white card with shadow */}
        <div style={{ backgroundColor: '#fff', borderRadius: '15px', boxShadow: '0 10px 20px -14px', display: 'flex', flexDirection: 'column' }}>

          {/* DNI_contentPaddingAddition */}
          <div style={{ display: 'flex', flexDirection: 'column', padding: '17px 17px 6px' }}>
            {/* DNI_contentUsername */}
            <span style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px' }}>{fullName}</span>

            {/* DNI card with flip */}
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onClick={toggleSide}
              style={{ cursor: 'pointer', perspective: '1000px' }}
            >
              <div style={{
                transition: 'transform 0.4s ease, opacity 0.2s ease',
                transform: isFlipping ? 'rotateY(90deg) scale(0.95)' : 'rotateY(0) scale(1)',
                opacity: isFlipping ? 0 : 1,
              }}>
                {showFront ? (
                  /* ======== FRONT OF DNI ======== */
                  <div className="DNI_content1" style={{ alignItems: 'center', display: 'flex', flexDirection: 'column', transformStyle: 'preserve-3d', width: '100%' }}>
                    <div className="DNI_imgs" style={{ aspectRatio: '1318 / 833', position: 'relative', width: '100%', backfaceVisibility: 'hidden', transform: 'translateZ(0)', zIndex: 2 }}>
                      <img className="DNI_IMG" src="/arg_front_new_bg.webp" alt="dni_img" style={{ objectFit: 'contain', width: '100%' }} />

                      {/* Profile photo */}
                      <div style={{ position: 'absolute', left: '7.46%', bottom: '26.22%', width: '21.62%', height: '43.19%' }}>
                        {dniAssets.fotoUrl ? (
                          <img alt="DNI_photoUrl" src={dniAssets.fotoUrl} style={{ height: '100%', objectFit: 'cover', width: '100%' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', background: '#d0dde6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Camera size={20} color="#8aa5b8" />
                          </div>
                        )}
                      </div>

                      {/* ====== DATA AREA - Absolute positioned fields ====== */}
                      {/* Apellido / Surname label */}
                      <div style={{ position: 'absolute', top: '14.3%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Apellido / Surname
                      </div>
                      {/* Apellido value */}
                      <div style={{ position: 'absolute', top: '20%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {dni.apellido.toUpperCase()}
                      </div>

                      {/* Nombre / Name label */}
                      <div style={{ position: 'absolute', top: '26.45%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Nombre / Name
                      </div>
                      {/* Nombre value - only first letter capitalized */}
                      <div style={{ position: 'absolute', top: '31.16%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {dni.nombre.split(' ').map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ')}
                      </div>

                      {/* Sexo / Sex label */}
                      <div style={{ position: 'absolute', top: '37.7%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Sexo / Sex
                      </div>
                      {/* Sexo value */}
                      <div style={{ position: 'absolute', top: '43.72%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {(dni.sexo || 'M').toUpperCase()}
                      </div>

                      {/* Nacionalidad / Nacionality label */}
                      <div style={{ position: 'absolute', top: '37.7%', left: '47.35%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Nacionalidad / Nacionality
                      </div>
                      {/* Nacionalidad value */}
                      <div style={{ position: 'absolute', top: '43.72%', left: '47.3%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        ARGENTINA
                      </div>

                      {/* Ejemplar label */}
                      <div style={{ position: 'absolute', top: '37.7%', left: '85.78%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Ejemplar
                      </div>
                      {/* Ejemplar value */}
                      <div style={{ position: 'absolute', top: '43.72%', left: '83.78%', color: '#000', fontFamily: DNI_FONT, fontSize: '10px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {dni.ejemplar || 'A'}
                      </div>

                      {/* Fecha de nacimiento label */}
                      <div style={{ position: 'absolute', top: '49.57%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Fecha de nacimiento/ Date of birth
                      </div>
                      {/* Fecha de nacimiento value */}
                      <div style={{ position: 'absolute', top: '54.28%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '12px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {formatDateBilingual(dni.nacimiento)}
                      </div>

                      {/* Fecha de emisión label */}
                      <div style={{ position: 'absolute', top: '60.13%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Fecha de emisión/ Date of issue
                      </div>
                      {/* Fecha de emisión value */}
                      <div style={{ position: 'absolute', top: '64%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '12px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {formatDateBilingual(dni.fechaEmision)}
                      </div>

                      {/* Fecha de vencimiento label */}
                      <div style={{ position: 'absolute', top: '69.69%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Fecha de vencimiento/ Date of expiry
                      </div>
                      {/* Fecha de vencimiento value */}
                      <div style={{ position: 'absolute', top: '73.4%', left: '32.144%', color: '#000', fontFamily: DNI_FONT, fontSize: '12px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {calcExpiryDate(dni.fechaEmision)}
                      </div>

                      {/* FIRMA IDENTIFICADO/SIGNATURE */}
                      <div style={{ position: 'absolute', top: '66%', left: '66.97%', color: '#000', fontFamily: DNI_FONT, fontSize: '6px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        FIRMA IDENTIFICADO/SIGNATURE
                      </div>

                      {/* White background behind signature */}
                      <div style={{ position: 'absolute', top: '51.08%', left: '79.97%', width: '14.4%', height: '10%' }}>
                        <div style={{ position: 'absolute', top: '-8%', left: '-5%', width: '110%', height: '116%', background: '#fff', borderRadius: '2px' }} />
                      </div>
                      {/* Signature photo */}
                      <div style={{ position: 'absolute', top: '51.08%', left: '78.97%', width: '18%', height: '10%' }}>
                        {dniAssets.firmaUrl ? (
                          <img alt="DNI_signature" src={dniAssets.firmaUrl} style={{ position: 'relative', height: '100%', objectFit: 'contain', width: '100%' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%' }} />
                        )}
                      </div>

                      {/* Documento / Document label */}
                        <div style={{ position: 'absolute', top: '79.61%', left: '3.7%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Documento / Document
                      </div>

                      {/* DNI number - fontWeight 600 */}
                      <div style={{ position: 'absolute', top: '85.72%', left: '4%', color: '#000', fontFamily: DNI_FONT, fontSize: '15px', fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.3px', whiteSpace: 'nowrap' }}>
                        {formatDniNumber(dni.dniNumero)}
                      </div>

                      {/* Tramite No / Of ident label */}
                      <div style={{ position: 'absolute', top: '82.25%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '7.5px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        Tramite No / Of ident
                      </div>
                      {/* Tramite number */}
                      <div style={{ position: 'absolute', top: '88.67%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {dni.tramiteNumero || '697876124'}
                      </div>
                      {/* Office code */}
                      <div style={{ position: 'absolute', top: '92.67%', left: '32.14%', color: '#000', fontFamily: DNI_FONT, fontSize: '8px', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        4052
                      </div>

                      {/* Barcode - bottom right */}
                      <div style={{ position: 'absolute', left: '63.81%', bottom: '-9.46%', width: '33.84%', height: '42.19%', overflow: 'hidden' }}>
                        <img src="/barcode_relleno_final.webp" alt="Código de barras" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      </div>

                      {/* Dynamic dots indicator - next to barcode */}
                      <div style={{ position: 'absolute', bottom: '2%', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: showFront ? '#a0c4e0' : '#1a3a5c', transition: 'background-color 0.3s ease' }} />
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: showFront ? '#1a3a5c' : '#a0c4e0', transition: 'background-color 0.3s ease' }} />
                      </div>

                    </div>
                  </div>
                ) : (
                  /* ======== BACK OF DNI ======== */
                  <div className="DNI_back" style={{ aspectRatio: '1320 / 833', position: 'relative', width: '100%', backfaceVisibility: 'hidden', zIndex: 1 }}>
                    <img src="/dorso.webp" alt="back dni" style={{ objectFit: 'contain', width: '100%' }} />

                    {/* DOMICILIO */}
                    <div style={{ position: 'absolute', top: '5%', left: '2%', right: '2%', color: '#000', fontFamily: DNI_FONT, fontSize: '11px', lineHeight: 1.2 }}>
                      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        <span>DOMICILIO: </span>
                        <span>{(dni.domicilio || '-').toUpperCase()}</span>
                      </div>
                      {/* Flow below the address, including any manual line breaks. */}
                      <div style={{ marginTop: '3px' }}>
                        <span>LUGAR DE NACIMIENTO: </span>
                        <span>ARGENTINA</span>
                      </div>
                    </div>

                    {/* Dynamic dots indicator - back side, bottom center */}
                    <div style={{ position: 'absolute', bottom: '2%', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: showFront ? '#a0c4e0' : '#1a3a5c', transition: 'background-color 0.3s ease' }} />
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: showFront ? '#1a3a5c' : '#a0c4e0', transition: 'background-color 0.3s ease' }} />
                    </div>

                  </div>
                )}
              </div>


            </div>
          </div>

          {/* Last updated timestamp - above the line */}
          <span className="DNI_lastAct" style={{ display: 'block', fontSize: '13px', fontWeight: 400, color: '#757575', marginBottom: '10px', marginTop: '10px', textAlign: 'center', fontFamily: SYS_FONT }}>
            Última actualización: {lastUpdated}
          </span>

          {/* DNI_contentInfoContainer - buttons section */}
          <div style={{ borderTop: '1px solid #aeaeae', display: 'flex', flexDirection: 'column' }}>
            {/* Button row 1: Ver detalle + Desactivar DNI */}
            <div className="DNI_contentBtnContainer" style={{ borderBottom: '1px solid #aeaeae', display: 'flex' }}>
              <div className="DNI_contentBtn" style={{ alignItems: 'center', display: 'flex', gap: '12px', padding: '14px 16px', position: 'relative', width: '100%', borderRight: '1px solid #aeaeae' }}>
                <img src="/icons/logo-ojo.webp" alt="Ver" style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
                <span style={{ fontSize: '14px', fontWeight: 400, fontFamily: SYS_FONT, color: '#212121' }}>Ver detalle</span>
              </div>
              <div className="DNI_contentBtn" style={{ alignItems: 'center', display: 'flex', gap: '12px', padding: '14px 16px', position: 'relative', width: '100%' }}>
                <img src="/icons/logo-X.webp" alt="Desactivar" style={{ width: '17px', height: '24px', objectFit: 'contain' }} />
                <span style={{ fontSize: '14px', fontWeight: 400, fontFamily: SYS_FONT, color: '#212121' }}>Desactivar DNI</span>
              </div>
            </div>

            {/* Button row 2: Verifica código QR */}
            <div className="DNI_contentBtnContainer" style={{ display: 'flex' }}>
              <div className="DNI_contentBtn" onClick={(e) => { e.stopPropagation(); setShowQr(prev => !prev); }} style={{ alignItems: 'center', display: 'flex', gap: '12px', padding: '14px 16px', position: 'relative', width: '100%', cursor: 'pointer' }}>
                <img src="/icons/logo-QR.webp" alt="QR" style={{ width: '22px', height: '22px', objectFit: 'contain' }} />
                <span style={{ fontSize: '14px', fontWeight: 400, fontFamily: SYS_FONT, color: '#212121' }}>Verifica código QR</span>
                <div style={{ margin: '0 10px -5px auto' }}>
                  <svg width="15px" viewBox="0 0 25.93 25.93" fill="#565656">
                    <path d="M25.397,4.554h-2.042l-9.974,12.644c-0.101,0.124-0.256,0.197-0.416,0.197c-0.164,0-0.315-0.073-0.419-0.197L2.575,4.554H0.532c-0.206,0-0.392,0.115-0.479,0.299c-0.09,0.184-0.064,0.403,0.06,0.561l12.435,15.762c0.104,0.125,0.255,0.2,0.419,0.2c0.16,0,0.315-0.075,0.416-0.2L25.816,5.413c0.128-0.157,0.148-0.377,0.058-0.561C25.789,4.669,25.601,4.554,25.397,4.554z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* QR expandable section */}
          {showQr && (
            <div style={{ padding: '24px 20px 28px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              {qrCodeDataUrl ? (
                <img src={qrCodeDataUrl} alt="Código QR para abrir Mi Argentina" style={{ width: '100%', maxWidth: '320px', aspectRatio: '1', objectFit: 'contain', imageRendering: 'pixelated', display: 'block' }} />
              ) : (
                <div role="status" style={{ width: '100%', maxWidth: '320px', aspectRatio: '1', display: 'grid', placeItems: 'center', color: '#666', fontSize: '13px', fontFamily: SYS_FONT }}>
                  Generando código QR…
                </div>
              )}
              <p style={{ color: '#666', fontSize: '13px', fontFamily: SYS_FONT, textAlign: 'center', margin: 0 }}>
                Escaneá este código para abrir Mi Argentina
              </p>
            </div>
          )}
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// ADMIN VIEW
// Secret panel (accessible via triple-tap on "miArgentina" logo)
// Shows all registered users and allows activation/deactivation
// ========================================
function AdminView() {
  const { setView, setUser, user } = useAppStore();
  const [users, setUsers] = useState<Array<{
    id: string;
    email: string;
    isActive: boolean;
    tokens: number;
    tokenDebt: number;
    createdAt: string;
    dni: { nombre: string; apellido: string; dniNumero: string } | null;
  }> | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState<string | null>(null);
  const [tokenInputs, setTokenInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedAdminUserId, setSelectedAdminUserId] = useState<string | null>(null);
  const [adminRefreshKey, setAdminRefreshKey] = useState(0);
  const openAdminUser = (id: string | null) => {
    setSelectedAdminUserId(id);
    if (id) window.setTimeout(() => document.getElementById('admin-user-detail')?.scrollIntoView({ block: 'start' }), 0);
  };

  const filterUsers = (list: { id: string; email: string; isActive: boolean; tokens: number; tokenDebt: number; createdAt: string; dni: { nombre: string; apellido: string; dniNumero: string } | null }[] | null | undefined) => {
    if (!list) return [];
    if (!search.trim()) return list;
    const q = search.toLowerCase().trim();
    return list.filter(u => {
      const nombre = (u.dni?.nombre || '').toLowerCase();
      const apellido = (u.dni?.apellido || '').toLowerCase();
      const email = u.email.toLowerCase();
      const dni = (u.dni?.dniNumero || '').toLowerCase();
      return nombre.includes(q) || apellido.includes(q) || email.includes(q) || dni.includes(q);
    });
  };

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users');
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Error al cargar usuarios'); return; }
      setUsers(data.users);
      setError(null);
      setAdminRefreshKey(key => key + 1);
    } catch {
      setError('Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleActivate = async (userId: string, makeActive: boolean) => {
    setActivating(userId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, isActive: makeActive }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Error al activar'); return; }
      setSuccess(makeActive ? 'Cuenta activada ✓' : 'Cuenta desactivada ✓');

      if (user && userId === user.id) {
        setUser({ ...user, isActive: makeActive });
      }

      await fetchUsers();
    } catch {
      setError('Error de conexión');
    } finally {
      setActivating(null);
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  const handleAddTokens = async (userId: string) => {
    const amount = parseInt(tokenInputs[userId] || '0', 10);
    if (!amount || amount <= 0) return;
    setActivating(userId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, addTokens: amount }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Error al asignar tokens'); return; }
      setSuccess(data.appliedToDebt
        ? `Se aplicaron ${data.appliedToDebt} a un ajuste pendiente y se asignaron los restantes ✓`
        : `Se asignaron ${amount} token(s) ✓`);
      setTokenInputs(prev => ({ ...prev, [userId]: '' }));

      if (user && userId === user.id && data.user) {
        setUser(data.user);
      }

      await fetchUsers();
    } catch {
      setError('Error de conexión');
    } finally {
      setActivating(null);
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  const handleRemoveTokens = async (userId: string) => {
    const amount = parseInt(tokenInputs[userId] || '0', 10);
    if (!amount || amount <= 0) return;
    setActivating(userId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, addTokens: -amount }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Error al quitar tokens'); return; }
      setSuccess(`Se quitaron ${amount} token(s) ✓`);
      setTokenInputs(prev => ({ ...prev, [userId]: '' }));

      if (user && userId === user.id && data.user) {
        setUser(data.user);
      }

      await fetchUsers();
    } catch {
      setError('Error de conexión');
    } finally {
      setActivating(null);
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  const pendingUsers = filterUsers(users?.filter(u => !u.isActive)) || [];
  const activeUsers = filterUsers(users?.filter(u => u.isActive)) || [];

  return (
    <div style={{ backgroundColor: '#f0f0f0', minHeight: '100vh' }}>
      <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '55px 16px 16px', position: 'sticky', top: 0, zIndex: 50 }}>
        <button onClick={() => setView('home')} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><ArrowLeft size={24} /></button>
        <span style={{ color: '#fff', fontSize: '17px', fontWeight: 600, fontFamily: SYS_FONT }}>Admin Panel</span>
        <button onClick={fetchUsers} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><RefreshCw size={22} /></button>
      </header>

      <div style={{ padding: '16px' }}>
        {error && (
          <div style={{ background: '#ffebee', borderRadius: '8px', padding: '12px 16px', marginBottom: '12px', border: '1px solid #ef9a9a' }}>
            <p style={{ margin: 0, fontSize: '14px', color: '#c62828', fontFamily: SYS_FONT }}>{error}</p>
          </div>
        )}
        {success && (
          <div style={{ background: '#e8f5e9', borderRadius: '8px', padding: '12px 16px', marginBottom: '12px', border: '1px solid #a5d6a7' }}>
            <p style={{ margin: 0, fontSize: '14px', color: '#2e7d32', fontFamily: SYS_FONT }}>{success}</p>
          </div>
        )}

        <AdminInsights selectedUserId={selectedAdminUserId} onSelectUser={openAdminUser} refreshKey={adminRefreshKey} />

        {!loading && (
          <div style={{ position: 'relative', marginBottom: '16px' }}>
            <Search size={16} color="#9e9e9e" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Buscar por nombre, email o DNI..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%', padding: '10px 12px 10px 34px', border: '2px solid #e0e0e0', borderRadius: '10px', fontSize: '14px', fontFamily: SYS_FONT, outline: 'none', boxSizing: 'border-box', background: '#fff' }}
            />
            {search && (
              <button onClick={() => setSearch('')} style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#9e9e9e', cursor: 'pointer', padding: '4px' }}>
                <X size={16} />
              </button>
            )}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <RefreshCw size={32} color="#362FC1" style={{ animation: 'spin 1s linear infinite' }} />
            <p style={{ color: '#757575', fontFamily: SYS_FONT, marginTop: '12px' }}>Cargando usuarios...</p>
          </div>
        ) : (
          <>
            {/* Pending Users */}
            <div style={{ marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#e65100', fontFamily: SYS_FONT, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Bell size={18} />
                Pendientes ({pendingUsers.length})
              </h3>
              {pendingUsers.length === 0 ? (
                <div style={{ background: '#fff', borderRadius: '10px', padding: '20px', textAlign: 'center' }}>
                  <p style={{ margin: 0, color: '#9e9e9e', fontFamily: SYS_FONT, fontSize: '14px' }}>No hay usuarios pendientes</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {pendingUsers.map(u => (
                    <div key={u.id} style={{ background: '#fff', borderRadius: '10px', padding: '14px 16px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)', borderLeft: '4px solid #ff9800' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ flex: 1 }}>
                          <p style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#212121', fontFamily: SYS_FONT }}>
                            {u.dni ? `${u.dni.apellido}, ${u.dni.nombre}` : 'Sin datos'}
                          </p>
                          <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#757575', fontFamily: SYS_FONT }}>{u.email}</p>
                          <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#9e9e9e', fontFamily: SYS_FONT }}>
                             DNI: {u.dni?.dniNumero || '-'} · Tokens: {u.tokens}{u.tokenDebt > 0 ? ` · Ajuste: ${u.tokenDebt}` : ''} · Registrado: {new Date(u.createdAt).toLocaleDateString('es')}
                          </p>
                          <button type="button" onClick={() => openAdminUser(u.id)} style={{ background: 'none', border: 'none', color: '#362FC1', fontWeight: 600, padding: '8px 0', cursor: 'pointer', fontFamily: SYS_FONT }}>Ver ficha</button>
                          <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                            <input
                              type="number"
                              min="1"
                              placeholder="Tokens"
                              value={tokenInputs[u.id] || ''}
                              onChange={(e) => setTokenInputs(prev => ({ ...prev, [u.id]: e.target.value }))}
                              style={{ width: '70px', padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' }}
                            />
                            <button
                              onClick={() => handleAddTokens(u.id)}
                              disabled={activating === u.id || !tokenInputs[u.id] || parseInt(tokenInputs[u.id] || '0') <= 0}
                              style={{
                                background: '#ff9800',
                                border: 'none', borderRadius: '6px', color: '#fff',
                                padding: '4px 10px', fontSize: '12px', fontWeight: 600,
                                cursor: 'pointer', fontFamily: SYS_FONT,
                              }}
                            >
                              + Tokens
                            </button>
                            <button
                              onClick={() => handleRemoveTokens(u.id)}
                              disabled={activating === u.id || !tokenInputs[u.id] || parseInt(tokenInputs[u.id] || '0') <= 0}
                              style={{
                                background: '#ef5350',
                                border: 'none', borderRadius: '6px', color: '#fff',
                                padding: '4px 10px', fontSize: '12px', fontWeight: 600,
                                cursor: 'pointer', fontFamily: SYS_FONT,
                              }}
                            >
                              - Tokens
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Users */}
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#2e7d32', fontFamily: SYS_FONT, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldOff size={18} />
                Activas ({activeUsers.length})
              </h3>
              {activeUsers.length === 0 ? (
                <div style={{ background: '#fff', borderRadius: '10px', padding: '20px', textAlign: 'center' }}>
                  <p style={{ margin: 0, color: '#9e9e9e', fontFamily: SYS_FONT, fontSize: '14px' }}>No hay usuarios activos</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {activeUsers.map(u => (
                    <div key={u.id} style={{ background: '#fff', borderRadius: '10px', padding: '14px 16px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)', borderLeft: '4px solid #4caf50' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ flex: 1 }}>
                          <p style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#212121', fontFamily: SYS_FONT }}>
                            {u.dni ? `${u.dni.apellido}, ${u.dni.nombre}` : 'Sin datos'}
                          </p>
                          <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#757575', fontFamily: SYS_FONT }}>{u.email}</p>
                          <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#9e9e9e', fontFamily: SYS_FONT }}>
                            DNI: {u.dni?.dniNumero || '-'} · Tokens restantes: {u.tokens}
                          </p>
                          <button type="button" onClick={() => openAdminUser(u.id)} style={{ background: 'none', border: 'none', color: '#362FC1', fontWeight: 600, padding: '8px 0', cursor: 'pointer', fontFamily: SYS_FONT }}>Ver ficha</button>
                          <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                            <input
                              type="number"
                              min="1"
                              placeholder="Tokens"
                              value={tokenInputs[u.id] || ''}
                              onChange={(e) => setTokenInputs(prev => ({ ...prev, [u.id]: e.target.value }))}
                              style={{ width: '70px', padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' }}
                            />
                            <button
                              onClick={() => handleAddTokens(u.id)}
                              disabled={activating === u.id || !tokenInputs[u.id] || parseInt(tokenInputs[u.id] || '0') <= 0}
                              style={{
                                background: '#4caf50',
                                border: 'none', borderRadius: '6px', color: '#fff',
                                padding: '4px 10px', fontSize: '12px', fontWeight: 600,
                                cursor: 'pointer', fontFamily: SYS_FONT,
                              }}
                            >
                              + Tokens
                            </button>
                            <button
                              onClick={() => handleRemoveTokens(u.id)}
                              disabled={activating === u.id || !tokenInputs[u.id] || parseInt(tokenInputs[u.id] || '0') <= 0}
                              style={{
                                background: '#ef5350',
                                border: 'none', borderRadius: '6px', color: '#fff',
                                padding: '4px 10px', fontSize: '12px', fontWeight: 600,
                                cursor: 'pointer', fontFamily: SYS_FONT,
                              }}
                            >
                              - Tokens
                            </button>
                          </div>
                        </div>
                        <button
                          onClick={() => handleActivate(u.id, false)}
                          disabled={activating === u.id}
                          style={{
                            background: activating === u.id ? '#ef9a9a' : '#f44336',
                            border: 'none', borderRadius: '8px', color: '#fff',
                            padding: '8px 14px', fontSize: '13px', fontWeight: 600,
                            cursor: activating === u.id ? 'not-allowed' : 'pointer',
                            fontFamily: SYS_FONT, whiteSpace: 'nowrap', flexShrink: 0, marginLeft: '10px',
                          }}
                        >
                          {activating === u.id ? '...' : 'Desactivar'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ========================================
// ========================================
// NOVEDADES VIEW
// ========================================
function NovedadesView() {
  const { setView } = useAppStore();

  return (
    <div className="app-screen" style={{ backgroundColor: '#f0f0f0' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '80px' }}>
        <svg viewBox="0 0 100 100" width="130" height="130">
          <path d="M 55 23 L 75 23 C 78.3 23 81 25.7 81 29 L 81 74 C 81 77.3 78.3 80 75 80 L 55 80" fill="none" stroke="#4139be" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
          <rect x="23" y="12" width="46" height="68" rx="4" fill="#ffffff" stroke="#4139be" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
          <line x1="33" y1="30" x2="55" y2="30" stroke="#4139be" strokeWidth="4.5" strokeLinecap="round"/>
          <line x1="33" y1="46" x2="55" y2="46" stroke="#4139be" strokeWidth="4.5" strokeLinecap="round"/>
          <line x1="33" y1="62" x2="55" y2="62" stroke="#4139be" strokeWidth="4.5" strokeLinecap="round"/>
        </svg>
        <p style={{ color: '#2c2c2c', fontSize: '16px', fontWeight: 600, textAlign: 'center', width: '280px', lineHeight: 1.4, margin: '24px 0 30px', fontFamily: SYS_FONT }}>
          No hay novedades para mostrar en<br />este momento
        </p>
        <button onClick={() => setView('home')} style={{ background: '#3530BA', color: '#fff', fontSize: '16px', fontWeight: 700, width: '88%', padding: '16px 0', border: 'none', borderRadius: '30px', cursor: 'pointer', fontFamily: SYS_FONT }}>
          Volver al inicio
        </button>
      </div>

    </div>
  );
}

// ========================================
// TELÉFONOS VIEW
// ========================================
function TelefonosView() {
  const emergencyPhones = [
    { number: '911', label: 'Central de emergencias nacionales' },
    { number: '144', label: 'Víctimas de violencia' },
    { number: '107', label: 'Emergencias Médicas' },
    { number: '100', label: 'Bomberos' },
    { number: '102', label: 'La línea de las chicas y los chicos' },
    { number: '103', label: 'Defensa Civil' },
    { number: '106', label: 'Emergencia Náutica' },
    { number: '135', label: 'Asistencia al Suicida' },
  ];

  return (
    <div className="app-screen" style={{ backgroundColor: '#efefef' }}>
      {/* Phone list */}
      <div style={{ padding: '12px 12px 0' }}>
        {emergencyPhones.map((phone, i) => (
          <div key={i} style={{
            background: '#fff',
            borderRadius: '10px',
            padding: '16px 20px',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            border: '1px solid #eaeaea'
          }}>
            {/* Number */}
            <div style={{
              fontSize: '26px',
              fontWeight: 800,
              color: '#362FC1',
              fontFamily: "'Kapra Neue', 'KapraNeue', sans-serif",
              width: '64px',
              textAlign: 'left',
              flexShrink: 0
            }}>
              {phone.number}
            </div>
            
            {/* Vertical line */}
            <div style={{
              width: '1px',
              height: '32px',
              backgroundColor: '#e2e2e7',
              margin: '0 16px'
            }} />

            {/* Label */}
            <div style={{
              flex: 1,
              minWidth: 0,
              fontSize: '15px',
              color: '#1c1c1e',
              fontWeight: 600,
              fontFamily: SYS_FONT,
              lineHeight: 1.2,
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textAlign: 'left'
            }}>
              {phone.label}
            </div>

            {/* Phone icon */}
            <div style={{
              flexShrink: 0,
              marginLeft: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <img src="/icons/icon-telefono.webp" alt="Teléfono" style={{ width: '44px', height: '30px' }} />
            </div>
          </div>
        ))}
      </div>

    </div>
  );
}

// ========================================
// SALUD VIEW
// ========================================
function SaludView() {
  const { setView, setMenuOpen } = useAppStore();

  const openDocumentEditor = () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setMenuOpen(true);
  };

  return (
    <div className="app-screen" style={{ backgroundColor: '#f5f6fa' }}>
      <StatusBar />
      <header style={{ background: '#3333cc', color: 'white', padding: '55px 16px 16px', display: 'flex', alignItems: 'center', height: '60px', boxSizing: 'border-box', flexShrink: 0 }}>
        <svg onClick={() => setView('home')} style={{ marginRight: '16px', cursor: 'pointer', width: '24px', height: '24px' }} viewBox="0 0 24 24" fill="none">
          <path d="M19 12H5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M12 19L5 12L12 5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: '#fff', fontFamily: SYS_FONT }}>Salud</h1>
      </header>

      <div style={{ padding: '20px 20px 40px' }}>
        <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#333', margin: '0 0 12px', letterSpacing: '-0.2px', fontFamily: SYS_FONT }}>Credenciales</h2>

        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #dcdce0', display: 'flex', alignItems: 'center', padding: '16px', marginBottom: '12px', cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
          <svg width="38" height="26" viewBox="0 0 38 26" fill="none" stroke="#3333cc" stroke-width="1.2" style={{ flexShrink: 0 }}>
            <rect x="2" y="2" width="34" height="22" rx="3" />
            <circle cx="19" cy="13" r="3.5" />
            <path d="M19 6v3.5 M19 16.5v3.5 M12 13h3.5 M22.5 13h3.5 M14 8l2.5 2.5 M21.5 18l2.5 2.5 M24 8l-2.5 2.5 M14 18l2.5-2.5" stroke-width="1"/>
            <circle cx="19" cy="5" r="0.8" fill="#3333cc"/>
            <circle cx="19" cy="21" r="0.8" fill="#3333cc"/>
            <circle cx="11" cy="13" r="0.8" fill="#3333cc"/>
            <circle cx="27" cy="13" r="0.8" fill="#3333cc"/>
            <circle cx="13" cy="7" r="0.8" fill="#3333cc"/>
            <circle cx="25" cy="19" r="0.8" fill="#3333cc"/>
            <circle cx="25" cy="7" r="0.8" fill="#3333cc"/>
            <circle cx="13" cy="19" r="0.8" fill="#3333cc"/>
          </svg>
          <div style={{ width: '1px', height: '34px', background: '#e5e5ea', marginLeft: '12px', marginRight: '16px', flexShrink: 0 }} />
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#222', flex: 1, lineHeight: 1.3, fontFamily: SYS_FONT }}>Certificado de vacunación<br/>COVID 19</div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
            <path d="M6 9l6 6 6-6" stroke="#8e8e93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>

        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #dcdce0', display: 'flex', alignItems: 'center', padding: '16px', marginBottom: '12px', cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
          <svg width="38" height="26" viewBox="0 0 38 26" fill="none" stroke="#3333cc" stroke-width="1.2" style={{ flexShrink: 0 }}>
            <rect x="2" y="2" width="34" height="22" rx="3" />
            <path d="M14.5 10.5 C14.5 8, 9.5 8, 9.5 11.5 C9.5 15, 14.5 18.5, 14.5 18.5 C14.5 18.5, 19.5 15, 19.5 11.5 C19.5 8, 14.5 8, 14.5 10.5 Z" stroke-linejoin="round"/>
            <line x1="23" y1="9" x2="31" y2="9" stroke-linecap="round"/>
            <line x1="23" y1="13" x2="31" y2="13" stroke-linecap="round"/>
            <line x1="23" y1="17" x2="28" y2="17" stroke-linecap="round"/>
          </svg>
          <div style={{ width: '1px', height: '34px', background: '#e5e5ea', marginLeft: '12px', marginRight: '16px', flexShrink: 0 }} />
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#222', flex: 1, lineHeight: 1.3, fontFamily: SYS_FONT }}>Donación de órganos</div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
            <path d="M6 9l6 6 6-6" stroke="#8e8e93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>

        <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#333', margin: '28px 0 12px', letterSpacing: '-0.2px', fontFamily: SYS_FONT }}>Más información de salud</h2>

        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #dcdce0', marginBottom: '24px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '18px 16px' }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#3333cc" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style={{ flexShrink: 0 }}>
              <g transform="rotate(45 12 12)">
                <path d="M12 2v4" />
                <path d="M9 2h6" />
                <rect x="9" y="6" width="6" height="11" rx="1" />
                <path d="M9 8h2" />
                <path d="M9 11h2" />
                <path d="M9 14h2" />
                <path d="M10 17v1h4v-1" />
                <path d="M12 18v4" />
              </g>
            </svg>
            <div style={{ width: '1px', height: '34px', background: '#e5e5ea', marginLeft: '12px', marginRight: '16px', flexShrink: 0 }} />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#222', flex: 1, lineHeight: 1.3, fontFamily: SYS_FONT }}>Vacunas de calendario</div>
          </div>
          <hr style={{ height: '1px', background: '#e5e5ea', border: 'none', margin: 0 }} />
          <div style={{ padding: '20px 20px 24px' }}>
            <p style={{ fontSize: '14px', color: '#444', lineHeight: 1.45, margin: '0 0 18px', fontFamily: SYS_FONT }}>Consultá tus vacunas de calendario registradas en el Ministerio de Salud de la Nación.</p>
            <p style={{ fontSize: '14px', color: '#444', lineHeight: 1.45, margin: '0 0 18px', fontFamily: SYS_FONT }}>Es posible que algunas dosis aplicadas no se muestren porque el registro es obligatorio desde el 2023.</p>
            <button onClick={openDocumentEditor} style={{ width: '100%', background: '#fff', color: '#3333cc', border: '1.5px solid #3333cc', padding: '13px', borderRadius: '25px', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, display: 'block', textAlign: 'center' }}>Ver vacunas</button>
          </div>
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// COBROS VIEW
// ========================================
function CobrosView() {
  const { setView } = useAppStore();

  return (
    <div className="app-screen" style={{ backgroundColor: '#f5f6fa' }}>
      <StatusBar />
      <header style={{ background: '#3333cc', color: 'white', padding: '55px 16px 16px', display: 'flex', alignItems: 'center', height: '60px', boxSizing: 'border-box', flexShrink: 0 }}>
        <svg onClick={() => setView('home')} style={{ marginRight: '16px', cursor: 'pointer', width: '24px', height: '24px' }} viewBox="0 0 24 24" fill="none">
          <path d="M19 12H5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M12 19L5 12L12 5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: '#fff', fontFamily: SYS_FONT }}>Cobros</h1>
      </header>

      <div style={{ padding: '20px' }}>
        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #e0e0e0', padding: '24px 20px', marginBottom: '16px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#222', margin: '0 0 14px', fontFamily: SYS_FONT }}>Actualización de datos - PAS</h2>
          <p style={{ fontSize: '15px', color: '#444', lineHeight: 1.45, margin: '0 0 24px', fontFamily: SYS_FONT }}>Si sos beneficiario del Programa de Acompañamiento Social debés completar el formulario de actualización de datos.</p>
          <button style={{ width: '100%', background: '#3333cc', color: '#fff', border: 'none', padding: '10px', borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, display: 'block', textAlign: 'center' }}>Ingresar</button>
        </div>

        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #e0e0e0', padding: '24px 20px', marginBottom: '16px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#222', margin: '0 0 14px', fontFamily: SYS_FONT }}>¿Necesitás ayuda?</h2>
          <p style={{ fontSize: '15px', color: '#444', lineHeight: 1.45, margin: '0 0 24px', fontFamily: SYS_FONT }}>Podés realizar consultas o denunciar cualquier irregularidad en los programas del Ministerio de Capital Humano de manera segura y confidencial.</p>
          <button style={{ width: '100%', background: '#3333cc', color: '#fff', border: 'none', padding: '10px', borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, display: 'block', textAlign: 'center' }}>Contactanos</button>
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// HIJOS VIEW
// ========================================
function HijosView() {
  const { setView } = useAppStore();

  return (
    <div className="app-screen" style={{ backgroundColor: '#f5f6fa' }}>
      <StatusBar />
      <header style={{ background: '#3333cc', color: 'white', padding: '55px 16px 16px', display: 'flex', alignItems: 'center', height: '60px', boxSizing: 'border-box', flexShrink: 0 }}>
        <svg onClick={() => setView('home')} style={{ marginRight: '16px', cursor: 'pointer', width: '24px', height: '24px' }} viewBox="0 0 24 24" fill="none">
          <path d="M19 12H5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M12 19L5 12L12 5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: '#fff', fontFamily: SYS_FONT }}>Hijos</h1>
      </header>

      <div style={{ padding: '20px' }}>
        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #e0e0e0', boxShadow: '0 1px 2px rgba(0,0,0,0.02)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '24px 20px' }}>
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#222', margin: 0, lineHeight: 1.35, fontFamily: SYS_FONT }}>Asociá a tus hijos menores a tu perfil para acceder a sus documentos.</h2>
          </div>
          <hr style={{ height: '1px', background: '#f0f0f5', border: 'none', margin: 0 }} />
          <div style={{ padding: '24px 20px' }}>
            <p style={{ fontSize: '15px', color: '#444', lineHeight: 1.45, margin: '0 0 24px', fontFamily: SYS_FONT }}>Recordá que sólo vas a poder asociar a tus hijos menores de 18 años que estén declarados en RENAPER.</p>
            <button style={{ width: '100%', background: '#3333cc', color: '#fff', border: 'none', padding: '10px', borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, display: 'block', textAlign: 'center' }}>Asociar un hijo/a</button>
          </div>
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// TRABAJO VIEW
// ========================================
// TRÁMITES VIEW
// ========================================
function TramitesView() {
  const { setView } = useAppStore();

  return (
    <div className="app-screen" style={{ backgroundColor: '#f5f6fa' }}>
      <StatusBar />
      <header style={{ background: '#3333cc', color: 'white', padding: '55px 16px 16px', display: 'flex', alignItems: 'center', height: '60px', boxSizing: 'border-box', flexShrink: 0 }}>
        <svg onClick={() => setView('home')} style={{ marginRight: '16px', cursor: 'pointer', width: '24px', height: '24px' }} viewBox="0 0 24 24" fill="none">
          <path d="M19 12H5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M12 19L5 12L12 5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: '#fff', fontFamily: SYS_FONT }}>Trámites</h1>
      </header>

      <div style={{ padding: '20px' }}>
        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #e0e0e0', marginBottom: '16px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '20px' }}>
            <p style={{ fontSize: '15px', color: '#444', lineHeight: 1.45, margin: '0 0 20px', fontFamily: SYS_FONT }}>
              Consultá más trámites en <span style={{ color: '#5b8def', textDecoration: 'none' }}>TramitAR</span> o sacá un turno en <span style={{ color: '#5b8def', textDecoration: 'none' }}>Turnos</span>
            </p>
            <button style={{ width: '100%', background: '#3333cc', color: '#fff', border: 'none', padding: '10px', borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, display: 'block', textAlign: 'center' }}>Ir a Turnos</button>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #e0e0e0', marginBottom: '16px', boxShadow: '0 1px 2px rgba(0,0,0,0.02)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '18px 16px' }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#3333cc" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style={{ flexShrink: 0, marginRight: '16px' }}>
              <path d="M9 18h4v1H9zM10 20h2v1h-2z" />
              <path d="M11 16a5 5 0 10-3.5-8.5 5.5 5.5 0 00.5 7.5v1h6v-1a5.5 5.5 0 001.5-6" />
              <path d="M17 14s1-1 1-3a3 3 0 00-3-3" stroke-dasharray="2 2" />
              <path d="M16 20c1.5 0 2.5-1 2.5-2.5S17 15 17 15s-1.5 2.5-1.5 4c0 1.5.5 1 2 1z" />
            </svg>
            <div style={{ width: '1px', height: '34px', background: '#e5e5ea', marginRight: '16px' }} />
            <div style={{ fontSize: '16px', fontWeight: 700, color: '#222', flex: 1, lineHeight: 1.3, fontFamily: SYS_FONT }}>Subsidios a la luz, gas y garrafa</div>
          </div>
          <hr style={{ height: '1px', background: '#f0f0f5', border: 'none', margin: 0 }} />
          <div style={{ padding: '20px' }}>
            <p style={{ fontSize: '15px', color: '#444', lineHeight: 1.45, margin: '0 0 20px', fontFamily: SYS_FONT }}>No existe un registro con tu DNI. Verificá si alguno de tus convivientes realizó la inscripción y sino, completá la solicitud</p>
            <button style={{ width: '100%', background: '#3333cc', color: '#fff', border: 'none', padding: '10px', borderRadius: '25px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, display: 'block', textAlign: 'center' }}>Solicitar subsidios</button>
          </div>
          <hr style={{ height: '1px', background: '#f0f0f5', border: 'none', margin: 0 }} />
          <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#3333cc" stroke-width="1.5" style={{ flexShrink: 0, marginRight: '16px' }}>
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4" stroke-width="2" stroke-linecap="round"/>
              <path d="M12 8h.01" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <div style={{ color: '#444', fontSize: '14px', lineHeight: 1.4, fontFamily: SYS_FONT }}>
              Para más información ingresá a<br/>
              <span style={{ color: '#3333cc', fontWeight: 600 }}>www.argentina.gob.ar/subsidios</span>
            </div>
          </div>
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// TRABAJO VIEW
// ========================================
function TrabajoView() {
  const { user, setView } = useAppStore();
  const nombre = user?.dni?.nombre || '';
  const apellido = user?.dni?.apellido || '';
  const dniNumero = user?.dni?.dniNumero || '';

  // Generate a placeholder CUIL based on DNI (20 + DNI + check digit)
  const cuil = dniNumero ? `20${dniNumero.replace(/\D/g, '')}5` : '00000000000';

  return (
    <div className="app-screen" style={{ backgroundColor: '#f0f0f0' }}>
      {/* Header with back arrow */}
      <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '55px 16px 16px', position: 'sticky', top: 0, zIndex: 50 }}>
        <button onClick={() => setView('home')} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', position: 'absolute', left: '16px', top: '55px' }}><ArrowLeft size={24} /></button>
        <span style={{ color: '#fff', fontSize: '17px', fontWeight: 600, fontFamily: SYS_FONT }}>Trabajo</span>
      </header>

      <div style={{ padding: '16px 12px' }}>
        <div style={{ background: '#fff', borderRadius: '12px', padding: '24px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          {/* Nombre */}
          <div style={{ marginBottom: '20px' }}>
            <p style={{ margin: 0, fontSize: '12px', color: '#9e9e9e', fontFamily: SYS_FONT, marginBottom: '4px' }}>Nombre</p>
            <p style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#333', fontFamily: SYS_FONT }}>{nombre.toUpperCase()}</p>
          </div>
          {/* Apellido */}
          <div style={{ marginBottom: '20px' }}>
            <p style={{ margin: 0, fontSize: '12px', color: '#9e9e9e', fontFamily: SYS_FONT, marginBottom: '4px' }}>Apellido</p>
            <p style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#333', fontFamily: SYS_FONT }}>{apellido.toUpperCase()}</p>
          </div>
          {/* CUIL */}
          <div style={{ marginBottom: '24px' }}>
            <p style={{ margin: 0, fontSize: '12px', color: '#9e9e9e', fontFamily: SYS_FONT, marginBottom: '4px' }}>Número de CUIL</p>
            <p style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#333', fontFamily: SYS_FONT }}>{cuil}</p>
          </div>
          {/* Download button */}
          <button
            style={{ width: '100%', background: '#362FC1', color: '#fff', border: 'none', borderRadius: '25px', padding: '14px', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT, marginBottom: '16px' }}
          >
            Descargar constancia de CUIL
          </button>
          {/* Data source */}
          <p style={{ margin: 0, fontSize: '12px', color: '#9e9e9e', fontFamily: SYS_FONT, textAlign: 'center' }}>
            Datos suministrados por <span style={{ color: '#362FC1', fontWeight: 600 }}>ANSES</span>
          </p>
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

// ========================================
// VEHÍCULOS VIEW
// ========================================
function VehiculosView() {
  const { setView } = useAppStore();

  return (
    <div className="app-screen" style={{ backgroundColor: '#f0f0f0' }}>
      {/* Header with back arrow */}
      <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '55px 16px 16px', position: 'sticky', top: 0, zIndex: 50 }}>
        <button onClick={() => setView('home')} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', position: 'absolute', left: '16px', top: '55px' }}><ArrowLeft size={24} /></button>
        <span style={{ color: '#fff', fontSize: '17px', fontWeight: 600, fontFamily: SYS_FONT }}>Vehículos</span>
      </header>

      <div style={{ padding: '16px 12px' }}>
        {/* Blue info card */}
        <div style={{ background: '#e3f2fd', borderRadius: '12px', padding: '16px', marginBottom: '12px', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Car size={20} color="#fff" />
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: '#333', fontFamily: SYS_FONT, lineHeight: 1.5 }}>
            Si viajas al exterior y no contás con cédula física y/o patente, comunicate con la DNRPA para asesorarte.
          </p>
        </div>

        {/* White card - Agregá servicios */}
        <div style={{ background: '#fff', borderRadius: '12px', padding: '24px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700, color: '#212121', fontFamily: SYS_FONT }}>Agregá servicios</h3>
          <p style={{ margin: '0 0 20px', fontSize: '14px', color: '#757575', fontFamily: SYS_FONT, lineHeight: 1.5 }}>
            Asociá servicios para ver tu licencia de conducir y las cédulas de vehículos asociados a tu DNI.
          </p>
          <button
            onClick={() => setView('home')}
            style={{ width: '100%', background: '#362FC1', color: '#fff', border: 'none', borderRadius: '25px', padding: '14px', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: SYS_FONT }}
          >
            Agregar servicios
          </button>
        </div>
      </div>

      <BottomNavBar activeTab="home" />
    </div>
  );
}

function getInstallPlatform(): InstallPlatform {
  const userAgent = navigator.userAgent.toLowerCase();
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/.test(userAgent) || isIPadOS) return 'ios';
  if (/android/.test(userAgent)) return 'android';
  return 'other';
}

function InstallGuideView({
  isInstalled,
  canInstall,
  onInstall,
}: {
  isInstalled: boolean;
  canInstall: boolean;
  onInstall: () => Promise<boolean>;
}) {
  const { setView } = useAppStore();
  const [platform, setPlatform] = useState<InstallPlatform>('other');
  const [installing, setInstalling] = useState(false);
  const [promptDismissed, setPromptDismissed] = useState(false);

  useEffect(() => {
    setPlatform(getInstallPlatform());
  }, []);

  const handleInstall = async () => {
    setInstalling(true);
    try {
      const accepted = await onInstall();
      setPromptDismissed(!accepted);
    } finally {
      setInstalling(false);
    }
  };

  const showIOS = platform === 'ios' || platform === 'other';
  const showAndroid = platform === 'android' || platform === 'other';

  if (platform === 'ios') {
    const iosSteps = [
      { src: '/ED3BDA60-9ABC-4006-BC51-22B8104493A7.png', alt: 'Paso 1 de 3: abrí la página y tocá el menú del navegador' },
      { src: '/D968F5F1-D79A-4F50-B003-2C9F278120F8.png', alt: 'Paso 2 de 3: tocá Compartir en el menú de Safari' },
      { src: '/93E13D5E-608C-4469-B7EF-B9E7982FD473.png', alt: 'Paso 3 de 3: elegí Agregar a Inicio en el menú Compartir' },
    ];

    return createPortal(
      <main className="iphone-install-sequence" aria-label="Instrucciones para instalar Mi Argentina en iPhone">
        <div className="iphone-install-sequence-pages">
          {iosSteps.map((step, index) => (
            <figure className="iphone-install-step" key={step.src}>
              <img
                src={step.src}
                alt={step.alt}
                loading={index === 0 ? 'eager' : 'lazy'}
                decoding="async"
                draggable={false}
              />
            </figure>
          ))}
          <figure className="iphone-install-step iphone-install-video-step">
            <video
              src="/ios_instalation_new_video_final.b6924ab73705824e45f2.mp4"
              controls
              playsInline
              preload="metadata"
              aria-label="Video tutorial para instalar Mi Argentina en iPhone"
            />
          </figure>
          <div className="iphone-install-finish">
            <button type="button" onClick={() => setView('home')}>
              Listo, ir a Inicio
            </button>
          </div>
        </div>
        <button
          type="button"
          className="iphone-install-exit-hitarea"
          aria-label="Cerrar instrucciones y volver a Inicio"
          onClick={() => setView('home')}
        />
      </main>,
      document.body,
    );
  }

  return (
    <div style={{ background: '#f0f0f0', minHeight: '100vh', paddingBottom: '24px' }}>
      <header style={{ background: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '55px 16px 16px' }}>
        <button
          onClick={() => setView('home')}
          aria-label="Cerrar y continuar a Inicio"
          style={{ minWidth: '44px', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'flex-start', background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: 0 }}
        >
          <X size={24} />
        </button>
        <span style={{ color: '#fff', fontSize: '17px', fontWeight: 600, fontFamily: SYS_FONT }}>Agregar como app</span>
        <div style={{ width: '44px' }} />
      </header>

      <main style={{ padding: '20px 16px', maxWidth: '550px', margin: '0 auto' }}>
        <section style={{ background: '#fff', borderRadius: '16px', padding: '22px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: '16px' }}>
          <div style={{ width: '54px', height: '54px', borderRadius: '16px', background: '#eeedff', color: '#362FC1', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '14px' }}>
            <Smartphone size={28} aria-hidden="true" />
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: '21px', lineHeight: 1.25, fontWeight: 700, color: '#212121', fontFamily: SYS_FONT }}>
            Tené Mi Argentina a mano
          </h1>
          <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.55, color: '#5f6368', fontFamily: SYS_FONT }}>
            Agregala a la pantalla de inicio para abrirla desde un ícono, como una app.
          </p>
          {isInstalled && (
            <div role="status" style={{ marginTop: '14px', background: '#e8f5e9', border: '1px solid #a5d6a7', borderRadius: '10px', padding: '11px 12px', color: '#256b2b', fontSize: '13px', lineHeight: 1.45, fontFamily: SYS_FONT }}>
              Este dispositivo ya está usando Mi Argentina como app.
            </div>
          )}
        </section>

        {showAndroid && (
          <section style={{ background: '#fff', borderRadius: '16px', padding: '20px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 700, color: '#212121', fontFamily: SYS_FONT }}>Android</h2>
            <p style={{ margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: '#5f6368', fontFamily: SYS_FONT }}>
              Podés instalarla con el aviso del navegador o desde el menú de Chrome.
            </p>
            {canInstall && (
              <button
                onClick={handleInstall}
                disabled={installing}
                style={{ width: '100%', minHeight: '48px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', border: 'none', borderRadius: '10px', background: installing ? '#7772d5' : '#362FC1', color: '#fff', fontSize: '14px', fontWeight: 600, fontFamily: SYS_FONT, cursor: installing ? 'wait' : 'pointer', marginBottom: '14px' }}
              >
                <Download size={18} aria-hidden="true" />
                {installing ? 'Abriendo instalación…' : 'Instalar app'}
              </button>
            )}
            {promptDismissed && (
              <p role="status" style={{ margin: '0 0 12px', fontSize: '13px', lineHeight: 1.45, color: '#5f6368', fontFamily: SYS_FONT }}>
                No pasa nada; también podés agregarla desde el menú de Chrome.
              </p>
            )}
            <div className="android-install-illustration-frame">
              <img
                className="android-install-illustration"
                src="/android_intalation.03a31dbfca7c029f06bb.webp"
                alt="Menú de Chrome para Android con la opción Agregar a la pantalla principal señalada"
                loading="lazy"
                decoding="async"
              />
            </div>
            <ol style={{ margin: 0, paddingLeft: '22px', display: 'grid', gap: '8px', fontSize: '13px', lineHeight: 1.5, color: '#424242', fontFamily: SYS_FONT }}>
              <li>En Chrome, tocá el menú ⋮ de la esquina superior.</li>
              <li>Elegí «Instalar app» o «Agregar a pantalla de inicio».</li>
              <li>Confirmá con «Instalar» o «Agregar».</li>
            </ol>
          </section>
        )}

        {showIOS && (
          <section style={{ background: '#fff', borderRadius: '16px', padding: '20px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 700, color: '#212121', fontFamily: SYS_FONT }}>iPhone</h2>
            <p style={{ margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: '#5f6368', fontFamily: SYS_FONT }}>
              En iPhone, agregala manualmente desde Safari:
            </p>
            <ol style={{ margin: 0, paddingLeft: '22px', display: 'grid', gap: '8px', fontSize: '13px', lineHeight: 1.5, color: '#424242', fontFamily: SYS_FONT }}>
              <li>Abrí esta página en Safari.</li>
              <li style={{ paddingLeft: '2px' }}>Tocá Compartir <Share size={15} aria-hidden="true" style={{ verticalAlign: 'middle' }} />.</li>
              <li>Deslizá las acciones y elegí «Agregar a pantalla de inicio».</li>
              <li>Si aparece «Abrir como app web», activalo y tocá «Agregar».</li>
            </ol>
            <p style={{ margin: '12px 0 0', fontSize: '12px', lineHeight: 1.45, color: '#777', fontFamily: SYS_FONT }}>
              Si no ves esa opción, bajá hasta «Editar acciones» y agregala a la lista.
            </p>
          </section>
        )}

        <button
          onClick={() => setView('home')}
          style={{ width: '100%', minHeight: '48px', border: '1px solid #362FC1', borderRadius: '10px', background: '#fff', color: '#362FC1', fontSize: '14px', fontWeight: 600, fontFamily: SYS_FONT, cursor: 'pointer' }}
        >
          Listo, ir a Inicio
        </button>
      </main>
    </div>
  );
}

// ========================================
// TINA VIEW
// ========================================
function TinaView({
  isAppInstalled,
  canInstall,
  onInstall,
}: {
  isAppInstalled: boolean;
  canInstall: boolean;
  onInstall: () => Promise<boolean>;
}) {
  const { setView, user, setUser } = useAppStore();
  const [selectedPack, setSelectedPack] = useState<'1' | '5'>('1');
  const [loading, setLoading] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remainingTime, setRemainingTime] = useState<string | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  // A slow initial refresh must not overwrite a more recent activation or payment.
  useEffect(() => {
    const initial = useAppStore.getState().user;
    if (!initial?.id) return;
    const controller = new AbortController();
    fetch(`/api/user/${encodeURIComponent(initial.id)}`, { cache: 'no-store', signal: controller.signal }).then(async res => {
      if (!res.ok) return;
      const data = await res.json();
      if (!controller.signal.aborted && data.user?.id === initial.id && useAppStore.getState().user === initial) setUser(data.user);
    }).catch(() => {});
    return () => controller.abort();
  }, [user?.id, setUser]);

  // Update remaining time every second
  useEffect(() => {
    if (!user?.isActive || !user?.activatedAt) {
      setRemainingTime(null)
      return
    }

    const activatedAt = new Date(user.activatedAt)

    const update = () => {
      const now = Date.now()
      const end = activatedAt.getTime() + 24 * 60 * 60 * 1000
      const diff = end - now

      if (diff <= 0) {
        setRemainingTime('Expirado')
        return
      }

      const h = Math.floor(diff / (1000 * 60 * 60))
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
      const s = Math.floor((diff % (1000 * 60)) / 1000)
      setRemainingTime(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`)
    }

    update()
    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [user?.isActive, user?.activatedAt])

  const handleMpPayment = async () => {
    if (!user?.id || !user?.email) {
      setError('Debes iniciar sesión para comprar tokens')
      return
    }
    setPaymentLoading(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch('/api/mercadopago/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pack: selectedPack, attemptId: getPurchaseAttempt(user.id, selectedPack) }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.resolved) {
          clearMatchingPaymentOrder(user.id, data.orderId ?? null, selectedPack)
        } else if (data.orderId) rememberPaymentOrder(user.id, data.orderId, selectedPack)
        setError(data.detail || data.error || 'Error al crear el pago')
        return
      }
      rememberPaymentOrder(user.id, data.orderId, selectedPack)
      window.location.href = data.checkout_url
    } catch {
      setError('Error de conexión')
    } finally {
      setPaymentLoading(false)
    }
  }

  const handleUseToken = async () => {
    if (!user?.id) return
    setLoading(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch('/api/tokens/use', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Error al usar token'); return }

      const latest = useAppStore.getState().user
      if (latest?.id !== user.id) return
      setUser({
        ...latest,
        isActive: data.isActive,
        tokens: data.tokensLeft,
        activatedAt: data.activatedAt,
        tokenDebt: data.tokenDebt,
      })
      setMessage(data.message || 'Token activado correctamente')
      setTimeout(() => setMessage(null), 5000)
    } catch {
      setError('Error de conexión')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyPayment = async () => {
    if (!user?.id) return
    setVerifyingPayment(true)
    setError(null)
    setMessage(null)
    try {
      const savedOrderId = pendingPaymentOrder(user.id)
      const res = await fetch('/api/mercadopago/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(savedOrderId ? { orderId: savedOrderId } : {}),
      })
      const data = await res.json()
      const latest = useAppStore.getState().user
      if (latest?.id !== user.id) return
      if (shouldClearPaymentOrder(savedOrderId, data)) clearMatchingPaymentOrder(user.id, savedOrderId)
      if (!res.ok) {
        setError(data.error || data.message || 'No se encontró un pago aprobado')
        return
      }
      if (!shouldClearPaymentOrder(savedOrderId, data)) {
        setError('La compra sigue pendiente de confirmación.')
        return
      }
      setUser({ ...latest, tokens: data.tokens, tokenDebt: data.tokenDebt })
      setMessage(['refunded', 'charged_back'].includes(data.status)
        ? 'Se actualizó el saldo por una reversión del pago.'
        : data.alreadyProcessed
        ? 'El pago ya estaba conciliado. Se actualizó tu saldo.'
        : data.tokenDebt > 0
        ? 'Pago verificado. Se aplicó el paquete a regularizar un ajuste pendiente.'
        : typeof data.tokensAdded === 'number' && data.tokensAdded < data.quantity
          ? `Pago verificado. Quedaron ${data.tokensAdded} token(s) disponibles después de regularizar el ajuste.`
          : `Pago verificado! Se acreditaron ${data.quantity} token(s).`)
      setTimeout(() => setMessage(null), 5000)
    } catch {
      setError('Error de conexión')
    } finally {
      setVerifyingPayment(false)
    }
  }

  return (
    <div className="app-screen" style={{ backgroundColor: '#f0f0f0' }}>
      <div style={{ padding: '16px', maxWidth: '550px', margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', background: '#eef0ff', border: '1px solid #d7d4ff', borderRadius: '14px', padding: '14px', marginBottom: '16px' }}>
          <Smartphone size={21} color="#362FC1" aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ flex: 1 }}>
            <p style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 700, color: '#292477', fontFamily: SYS_FONT }}>
              {isAppInstalled ? 'Mi Argentina ya está instalada' : 'Agregá Mi Argentina a tu pantalla de inicio'}
            </p>
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.45, color: '#555', fontFamily: SYS_FONT }}>
              Consultá cómo abrirla desde el celular como una app.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
              {canInstall && !isAppInstalled && (
                <button onClick={() => { void onInstall(); }} style={{ minHeight: '42px', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', border: 'none', borderRadius: '8px', background: '#362FC1', color: '#fff', fontSize: '13px', fontWeight: 600, fontFamily: SYS_FONT, cursor: 'pointer' }}>
                  <Download size={16} aria-hidden="true" /> Instalar app
                </button>
              )}
              <button onClick={() => setView('install-guide')} style={{ minHeight: '42px', padding: '8px 12px', border: '1px solid #362FC1', borderRadius: '8px', background: '#fff', color: '#362FC1', fontSize: '13px', fontWeight: 600, fontFamily: SYS_FONT, cursor: 'pointer' }}>
                Ver instrucciones
              </button>
            </div>
          </div>
        </div>

        {user && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', background: '#eef0ff', border: '1px solid #d7d4ff', borderRadius: '14px', padding: '14px', marginBottom: '16px' }}>
            <FileText size={21} color="#362FC1" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div style={{ flex: 1 }}>
              <p style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 700, color: '#292477', fontFamily: SYS_FONT }}>
                ¿Necesitás modificar los datos de tu documento?
              </p>
              <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.45, color: '#555', fontFamily: SYS_FONT }}>
                Desde Inicio, entrá en «Salud» y tocá «Ver vacunas» para abrir el editor de datos.
              </p>
              <button
                onClick={() => { setView('salud'); window.scrollTo({ top: 0, behavior: 'instant' }); }}
                style={{ marginTop: '10px', padding: '8px 12px', border: 'none', borderRadius: '8px', background: '#362FC1', color: '#fff', fontSize: '13px', fontWeight: 600, fontFamily: SYS_FONT, cursor: 'pointer' }}
              >
                Ir a Salud
              </button>
            </div>
          </div>
        )}

        {/* Token Balance Card */}
        {user ? (
          <div style={{ background: '#fff', borderRadius: '16px', padding: '24px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: '16px', textAlign: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '8px' }}>
              <Zap size={24} color="#362FC1" />
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#212121', fontFamily: SYS_FONT }}>
                Tus Tokens
              </h2>
            </div>
            <div style={{ fontSize: '48px', fontWeight: 800, color: '#362FC1', fontFamily: SYS_FONT, lineHeight: 1.2 }}>
              {user.tokens}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '14px', color: '#757575', fontFamily: SYS_FONT }}>
              tokens disponibles
            </p>

            {(user.tokenDebt ?? 0) > 0 && (
              <div role="status" style={{ marginTop: '16px', background: '#fff8e1', borderRadius: '12px', padding: '12px', border: '1px solid #ffe082' }}>
                <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#8a5200', fontFamily: SYS_FONT }}>
                  Tenés un ajuste pendiente de {user.tokenDebt} token(es). Las próximas compras se aplicarán primero a regularizarlo.
                </p>
              </div>
            )}

            {/* Active status & timer */}
            {user.isActive && remainingTime && (
              <div style={{ marginTop: '16px', background: '#e8f5e9', borderRadius: '12px', padding: '12px', border: '1px solid #a5d6a7' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                  <Timer size={16} color="#2e7d32" />
                  <span style={{ fontSize: '14px', fontWeight: 600, color: '#2e7d32', fontFamily: SYS_FONT }}>
                    Documento activo
                  </span>
                </div>
                <div style={{ fontSize: '24px', fontWeight: 700, color: '#2e7d32', fontFamily: 'monospace', marginTop: '4px' }}>
                  {remainingTime}
                </div>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#558b2f', fontFamily: SYS_FONT }}>
                  tiempo restante de tu token actual
                </p>
              </div>
            )}

            {!user.isActive && user.tokens > 0 && (user.tokenDebt ?? 0) === 0 && (
              <div style={{ marginTop: '16px' }}>
                <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#757575', fontFamily: SYS_FONT }}>
                  Tenés tokens disponibles. Activá uno para ver tu documento.
                </p>
                <button onClick={handleUseToken} disabled={loading} style={{
                  width: '100%', padding: '14px', background: loading ? '#362FC180' : '#362FC1',
                  color: '#fff', border: 'none', borderRadius: '12px', fontSize: '15px',
                  fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
                  fontFamily: SYS_FONT, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', gap: '8px',
                  boxShadow: '0 4px 12px rgba(54, 47, 193, 0.3)',
                }}>
                  {loading ? 'Activando...' : <><Zap size={18} /> Activar documento (24hs)</>}
                </button>
              </div>
            )}

            {!user.isActive && user.tokens === 0 && (
              <div style={{ marginTop: '12px', background: '#fff8e1', borderRadius: '8px', padding: '10px', border: '1px solid #ffe082' }}>
                <p style={{ margin: 0, fontSize: '12px', color: '#e65100', fontFamily: SYS_FONT }}>
                  {(user.tokenDebt ?? 0) > 0
                    ? 'No tenés tokens disponibles. Comprá un pack para regularizar el ajuste pendiente.'
                    : 'No tenés tokens. Comprá un pack para activar tu documento.'}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div style={{ background: '#fff', borderRadius: '16px', padding: '24px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: '16px', textAlign: 'center' }}>
            <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#757575', fontFamily: SYS_FONT }}>
              Iniciá sesión para ver tus tokens
            </p>
            <button onClick={() => setView('login')} style={{
              padding: '12px 30px', background: '#362FC1', color: '#fff', border: 'none',
              borderRadius: '12px', fontSize: '15px', fontWeight: 600, cursor: 'pointer',
              fontFamily: SYS_FONT,
            }}>
              Iniciar sesión
            </button>
          </div>
        )}

        {message && (
          <div style={{ background: '#e8f5e9', borderRadius: '12px', padding: '12px 16px', marginBottom: '16px', border: '1px solid #a5d6a7' }}>
            <p style={{ margin: 0, fontSize: '14px', color: '#2e7d32', fontFamily: SYS_FONT, textAlign: 'center' }}>{message}</p>
          </div>
        )}

        {error && (
          <div style={{ background: '#ffebee', borderRadius: '12px', padding: '12px 16px', marginBottom: '16px', border: '1px solid #ef9a9a' }}>
            <p style={{ margin: 0, fontSize: '14px', color: '#c62828', fontFamily: SYS_FONT, textAlign: 'center' }}>{error}</p>
          </div>
        )}

        {/* Buy Tokens Card */}
        {user && (
          <div style={{ background: '#fff', borderRadius: '16px', padding: '24px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 700, color: '#212121', fontFamily: SYS_FONT, textAlign: 'center' }}>
              Comprar Tokens
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#555', fontFamily: SYS_FONT, lineHeight: 1.6, textAlign: 'center' }}>
              Cada token te habilita el documento por <strong>24 horas</strong>.
            </p>

            {/* Pack Selector */}
            <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
              <button onClick={() => setSelectedPack('1')} style={{
                flex: 1, padding: '16px', borderRadius: '12px', cursor: 'pointer',
                background: selectedPack === '1' ? '#362FC1' : '#f5f5f5',
                border: selectedPack === '1' ? '2px solid #362FC1' : '2px solid #e0e0e0',
                color: selectedPack === '1' ? '#fff' : '#333',
                fontFamily: SYS_FONT, textAlign: 'center', transition: 'all 0.2s',
              }}>
                <div style={{ fontSize: '20px', fontWeight: 700 }}>1 Token</div>
                <div style={{ fontSize: '14px', fontWeight: 600, marginTop: '4px' }}>$3.000</div>
                <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '2px' }}>24hs de acceso</div>
              </button>
              <button onClick={() => setSelectedPack('5')} style={{
                flex: 1, padding: '16px', borderRadius: '12px', cursor: 'pointer',
                background: selectedPack === '5' ? '#362FC1' : '#f5f5f5',
                border: selectedPack === '5' ? '2px solid #362FC1' : '2px solid #e0e0e0',
                color: selectedPack === '5' ? '#fff' : '#333',
                fontFamily: SYS_FONT, textAlign: 'center', transition: 'all 0.2s',
              }}>
                <div style={{ fontSize: '20px', fontWeight: 700 }}>5 Tokens</div>
                <div style={{ fontSize: '14px', fontWeight: 600, marginTop: '4px' }}>$12.000</div>
                <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '2px' }}>$2.400 c/u · Ahorrá $3.000</div>
              </button>
            </div>

            {/* Mercado Pago Button */}
            <button onClick={handleMpPayment} disabled={paymentLoading} style={{
              width: '100%', padding: '14px', background: paymentLoading ? '#00a1e0' : '#009EE3',
              color: '#fff', border: 'none', borderRadius: '12px', fontSize: '15px',
              fontWeight: 600, cursor: paymentLoading ? 'not-allowed' : 'pointer',
              fontFamily: SYS_FONT, display: 'flex', alignItems: 'center',
              justifyContent: 'center', gap: '8px',
              boxShadow: '0 4px 12px rgba(0, 158, 227, 0.3)',
            }}>
              {paymentLoading ? 'Redirigiendo...' : <><CreditCard size={18} /> Pagar con Mercado Pago</>}
            </button>

            {/* Verify pending payment */}
            <button onClick={handleVerifyPayment} disabled={verifyingPayment} style={{
              width: '100%', padding: '10px', marginTop: '8px', background: 'none',
              color: '#009EE3', border: '1px solid #009EE3', borderRadius: '12px', fontSize: '13px',
              fontWeight: 500, cursor: verifyingPayment ? 'not-allowed' : 'pointer',
              fontFamily: SYS_FONT,
            }}>
              {verifyingPayment ? 'Verificando...' : 'Ya hice el pago, verificar'}
            </button>



            <div style={{ background: '#fff8e1', borderRadius: '8px', padding: '12px', marginTop: '16px', border: '1px solid #ffe082' }}>
              <p style={{ margin: 0, fontSize: '12px', color: '#e65100', fontFamily: SYS_FONT, lineHeight: 1.5, textAlign: 'center' }}>
                ⚠️ Los tokens no son transferibles a otras cuentas. Solo se pueden usar en la cuenta para la que fueron adquiridos.
              </p>
            </div>
          </div>
        )}

        {/* Register button */}
        <button onClick={() => setView('register')} style={{
          width: '100%', padding: '14px', background: '#362FC1', color: '#fff', border: 'none',
          borderRadius: '12px', fontSize: '15px', fontWeight: 600, cursor: 'pointer',
          fontFamily: SYS_FONT, boxShadow: '0 4px 12px rgba(54, 47, 193, 0.3)',
          marginTop: user ? '16px' : '0',
        }}>
          {user ? 'Crear cuenta nueva' : 'Registrarse'}
        </button>
        <a
          href="https://wa.me/5492616407475"
          target="_blank"
          rel="noopener noreferrer"
          className="tina-support-link"
          aria-label="Soporte por WhatsApp (se abre en otra pestaña)"
          style={{ width: '100%', minHeight: '48px', marginTop: '12px', padding: '14px', borderRadius: '12px', background: '#167744', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '15px', fontWeight: 600, fontFamily: SYS_FONT, textDecoration: 'none' }}
        >
          <MessageCircle size={20} aria-hidden="true" />
          Soporte
        </a>
      </div>

    </div>
  );
}
