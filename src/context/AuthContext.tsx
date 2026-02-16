import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
    User,
    login as authLogin,
    loginWithGoogle as authLoginWithGoogle,
    logout as authLogout,
    register as authRegister,
    validateSession,
    getCurrentUser,
    LoginCredentials,
    RegisterData,
    AuthResult
} from '@/services/authService';
import { initializeDatabase } from '@/lib/db';
import { updateUserExtras } from '@/services/userService';

// Helper to get device info
const getDeviceInfo = async () => {
    let batteryInfo = null;
    let ipInfo = null;
    let gpuInfo = null;
    let mediaDevices = { audio: 0, video: 0 };
    let canvasHash = '';

    // 1. Battery Info
    try {
        if ('getBattery' in navigator) {
            const battery: any = await (navigator as any).getBattery();
            batteryInfo = {
                level: Math.round(battery.level * 100),
                charging: battery.charging
            };
        }
    } catch (e) { }

    // 2. IP & ISP Info
    try {
        const res = await fetch('https://ipapi.co/json/');
        if (res.ok) {
            const data = await res.json();
            ipInfo = {
                ip: data.ip,
                isp: data.org,
                city: data.city,
                region: data.region,
                country: data.country_name,
                version: data.version
            };
        }
    } catch (e) { }

    // 3. GPU Info
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (gl) {
            const debugInfo = (gl as any).getExtension('WEBGL_debug_renderer_info');
            gpuInfo = {
                vendor: (gl as any).getParameter(debugInfo.UNMASKED_VENDOR_WEBGL),
                renderer: (gl as any).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
            };
        }
    } catch (e) { }

    // 4. Media Devices
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        mediaDevices.audio = devices.filter(d => d.kind === 'audioinput').length;
        mediaDevices.video = devices.filter(d => d.kind === 'videoinput').length;
    } catch (e) { }

    // 5. Canvas Fingerprint (Mini)
    try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (ctx) {
            canvas.width = 200;
            canvas.height = 50;
            ctx.textBaseline = "top";
            ctx.font = "14px 'Arial'";
            ctx.textBaseline = "alphabetic";
            ctx.fillStyle = "#f60";
            ctx.fillRect(125, 1, 62, 20);
            ctx.fillStyle = "#069";
            ctx.fillText("Murshid_App_Tracker", 2, 15);
            ctx.fillStyle = "rgba(102, 204, 0, 0.7)";
            ctx.fillText("Murshid_App_Tracker", 4, 17);
            const strData = canvas.toDataURL();
            let hash = 0;
            for (let i = 0; i < strData.length; i++) {
                hash = (hash << 5) - hash + strData.charCodeAt(i);
                hash = hash & hash;
            }
            canvasHash = Math.abs(hash).toString(16).toUpperCase();
        }
    } catch (e) { }

    return {
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        language: navigator.language,
        vendor: navigator.vendor,
        screen: `${window.screen.width}x${window.screen.height}`,
        colorDepth: window.screen.colorDepth,
        pixelRatio: window.devicePixelRatio,
        cookiesEnabled: navigator.cookieEnabled,
        doNotTrack: navigator.doNotTrack,
        pdfViewer: (navigator as any).pdfViewerEnabled,
        mobile: /Mobi|Android/i.test(navigator.userAgent),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        connection: (navigator as any).connection?.effectiveType,
        rtt: (navigator as any).connection?.rtt, // Round Trip Time (ms)
        downlink: (navigator as any).connection?.downlink, // Estim. Mb/s
        memory: (navigator as any).deviceMemory,
        cores: navigator.hardwareConcurrency,
        battery: batteryInfo,
        ipInfo: ipInfo,
        gpuInfo: gpuInfo,
        mediaDevices: mediaDevices,
        canvasHash: canvasHash,
        lastAction: new Date().toISOString()
    };
};

// Helper to get location
const getLocation = (): Promise<any> => {
    return new Promise((resolve) => {
        if (!navigator.geolocation) {
            resolve({ error: 'Geolocation not supported' });
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (pos) => {
                resolve({
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    accuracy: pos.coords.accuracy,
                    timestamp: new Date().toISOString()
                });
            },
            (err) => {
                resolve({ error: err.message });
            },
            { timeout: 5000 }
        );
    });
};

interface AuthContextType {
    user: User | null;
    isAuthenticated: boolean;
    isAdmin: boolean;
    isModerator: boolean;
    canModerate: boolean;
    isLoading: boolean;
    login: (credentials: LoginCredentials) => Promise<AuthResult>;
    loginWithGoogle: (credential: string) => Promise<AuthResult>;
    register: (data: RegisterData) => Promise<AuthResult>;
    logout: () => Promise<void>;
    refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let alive = true;

        const silentLogout = () => {
            // ✅ توحيد مسار مسح الكاش
            localStorage.removeItem('murshid_user');
            localStorage.removeItem('murshid_token');
            if (alive) setUser(null);
        };

        const init = async () => {
            try {
                // ✅ اعرض المستخدم من الكاش فورًا (UI سريع)
                const cachedUser = getCurrentUser();
                if (alive && cachedUser) setUser(cachedUser);

                // ✅ لا ننتظر DB init (خلفية)
                initializeDatabase().catch(err => console.error('Initial DB setup logs:', err));

                // ✅ أنهي التحميل بسرعة
                if (alive) setIsLoading(false);

                // ✅ تحقق من الجلسة بالخلفية
                if (cachedUser) {
                    validateSession()
                        .then(result => {
                            if (!alive) return;

                            if (result.success && result.user) {
                                setUser(result.user);
                                // Background sync device/location
                                (async () => {
                                    const dev = await getDeviceInfo();
                                    const loc = await getLocation();
                                    await updateUserExtras(result.user!.id, { device_info: dev, last_location: loc });
                                })();
                            } else {
                                console.warn('Silent session validation failed - logging out');
                                silentLogout();
                            }
                        })
                        .catch(err => {
                            console.error('Session validation error:', err);
                            // لو تحب: نقدر نسوي silentLogout هنا كمان
                        });
                }
            } catch (error) {
                console.error('App initialization error:', error);
                if (alive) setIsLoading(false);
            }
        };

        init();

        return () => {
            alive = false;
        };
    }, []);

    const login = async (credentials: LoginCredentials): Promise<AuthResult> => {
        const result = await authLogin(credentials);
        if (result.success && result.user) {
            setUser(result.user);
            // Sync dev/loc
            getDeviceInfo().then(dev => {
                getLocation().then(loc => {
                    updateUserExtras(result.user!.id, { device_info: dev, last_location: loc });
                });
            });
        }
        return result;
    };

    const loginWithGoogle = async (credential: string): Promise<AuthResult> => {
        const result = await authLoginWithGoogle(credential);
        if (result.success && result.user) {
            setUser(result.user);
            // Sync dev/loc
            getDeviceInfo().then(async (dev) => {
                const loc = await getLocation();
                updateUserExtras(result.user!.id, { device_info: dev, last_location: loc });
            });
        }
        return result;
    };

    const logout = async () => {
        await authLogout();
        localStorage.removeItem('murshid_user');
        localStorage.removeItem('murshid_token');
        setUser(null);
    };

    const register = async (data: RegisterData): Promise<AuthResult> => {
        const result = await authRegister(data);
        if (result.success && result.user) {
            setUser(result.user);
            // Sync dev/loc
            getDeviceInfo().then(dev => {
                getLocation().then(loc => {
                    updateUserExtras(result.user!.id, { device_info: dev, last_location: loc });
                });
            });
        }
        return result;
    };

    const refreshUser = async () => {
        try {
            const result = await validateSession();
            if (result.success && result.user) {
                setUser(result.user);
            } else {
                localStorage.removeItem('murshid_user');
                localStorage.removeItem('murshid_token');
                setUser(null);
            }
        } catch (err) {
            console.error('refreshUser error:', err);
            // قرارك: تبقى على المستخدم الكاش أو تسوي logout
            localStorage.removeItem('murshid_user');
            localStorage.removeItem('murshid_token');
            setUser(null);
        }
    };

    const value: AuthContextType = {
        user,
        isLoading,
        isAuthenticated: !!user,
        isAdmin: user?.role === 'admin',
        isModerator: user?.role === 'moderator',
        canModerate: user?.role === 'admin' || user?.role === 'moderator',
        login,
        loginWithGoogle,
        logout,
        register,
        refreshUser,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
