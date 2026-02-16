import { sql } from '@/lib/db';
import bcrypt from 'bcryptjs';
import { jwtDecode } from "jwt-decode";

export interface User {
    id: string;
    email: string;
    name: string;
    phone?: string;
    avatar_url?: string;
    cover_url?: string;
    role: 'admin' | 'moderator' | 'user';
    is_active: boolean;
    is_suspended: boolean;
    device_info?: any;
    last_location?: any;
    created_at: string;
}

export interface LoginCredentials {
    email: string;
    password: string;
}

export interface RegisterData {
    email: string;
    password: string;
    name: string;
    phone?: string;
}

export interface AuthResult {
    success: boolean;
    user?: User;
    token?: string;
    error?: string;
}

const SESSION_KEY = 'murshid_session';

/**
 * تسجيل الدخول
 */
export async function login(credentials: LoginCredentials): Promise<AuthResult> {
    try {
        console.log('🔄 Login attempt...');

        // 1. نجلب المستخدم بالبريد الإلكتروني فقط
        const users = await sql`
      SELECT id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at, password_hash, device_info, last_location
      FROM users
      WHERE email = ${credentials.email}
    `;

        console.log('User found:', users.length);

        if (users.length === 0) {
            return {
                success: false,
                error: 'err_invalid_credentials',
            };
        }

        const user = users[0] as any;

        // 2. مقارنة كلمة المرور المشفرة
        // ملاحظة: إذا كانت كلمة المرور القديمة نصاً صرفاً، سيفشل bcrypt.compare
        const isMatch = await bcrypt.compare(credentials.password, user.password_hash);

        if (!isMatch) {
            console.log('❌ Password mismatch');
            return {
                success: false,
                error: 'err_invalid_credentials',
            };
        }

        if (!user.is_active) {
            return {
                success: false,
                error: 'err_account_banned',
            };
        }

        // إنشاء جلسة جديدة
        const token = generateToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 أيام

        await sql`
      INSERT INTO user_sessions (user_id, token, expires_at)
      VALUES (${user.id}, ${token}, ${expiresAt.toISOString()})
    `;

        // تنظيف بيانات المستخدم قبل الحفظ (إزالة الهاش)
        const { password_hash, ...safeUser } = user;
        saveSession(token, safeUser);

        console.log('✅ Login successful');
        return {
            success: true,
            user: safeUser as User,
            token,
        };
    } catch (error) {
        console.error('❌ Login error:', error);
        return {
            success: false,
            error: 'err_login_failed_msg',
        };
    }
}


/**
 * تسجيل الدخول باستخدام Google
 */
export async function loginWithGoogle(credential: string): Promise<AuthResult> {
    try {
        console.log('🔄 Google Login initiated...');
        const decoded: any = jwtDecode(credential);
        const { email, name, picture, sub, email_verified } = decoded;

        if (!email_verified) {
            console.error('❌ Google email not verified');
            return { success: false, error: 'err_invalid_credentials' };
        }

        console.log('🔍 Checking for existing user:', email);
        const users = await sql`
            SELECT id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at, password_hash
            FROM users
            WHERE email = ${email}
        `;

        let user: any;

        if (users.length > 0) {
            console.log('✅ User exists');
            user = users[0];

            if (!user.is_active) {
                return { success: false, error: 'err_account_banned' };
            }
        } else {
            console.log('🆕 Creating new user from Google profile');
            // Generate a random high-entropy password since they won't use it
            const randomPassword = Math.random().toString(36).slice(-10) + crypto.randomUUID();
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(randomPassword, salt);

            const newUser = await sql`
                INSERT INTO users (email, password_hash, name, avatar_url, role, is_active, is_suspended)
                VALUES (${email}, ${hashedPassword}, ${name}, ${picture}, 'user', true, false)
                RETURNING id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at
            `;

            if (newUser.length === 0) throw new Error('Failed to create user');
            user = newUser[0];
        }

        // Create Session
        const token = generateToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

        await sql`
            INSERT INTO user_sessions (user_id, token, expires_at)
            VALUES (${user.id}, ${token}, ${expiresAt.toISOString()})
        `;

        // Clean sensitive data
        const { password_hash, ...safeUser } = user;
        saveSession(token, safeUser as User);

        console.log('✅ Google Login successful');
        return {
            success: true,
            user: safeUser as User,
            token
        };

    } catch (error) {
        console.error('Google Auth Error:', error);
        return { success: false, error: 'err_unexpected' };
    }
}

/**
 * إنشاء حساب جديد
 */
export async function register(data: RegisterData): Promise<AuthResult> {
    try {
        console.log('🔄 Register attempt...');

        // التحقق من عدم وجود حساب بنفس البريد
        const existingUsers = await sql`
      SELECT id FROM users WHERE email = ${data.email}
    `;

        if (existingUsers.length > 0) {
            return {
                success: false,
                error: 'err_email_exists',
            };
        }

        // 1. تشفير كلمة المرور قبل التخزين
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(data.password, salt);

        // 2. إنشاء المستخدم الجديد بكلمة المرور المشفرة
        const newUsers = await sql`
      INSERT INTO users (email, password_hash, name, phone)
      VALUES (${data.email}, ${hashedPassword}, ${data.name}, ${data.phone || null})
      RETURNING id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at
    `;

        const user = newUsers[0] as User;

        // إنشاء جلسة جديدة
        const token = generateToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        await sql`
      INSERT INTO user_sessions (user_id, token, expires_at)
      VALUES (${user.id}, ${token}, ${expiresAt.toISOString()})
    `;

        saveSession(token, user);

        console.log('✅ Account created successfully');
        return {
            success: true,
            user,
            token,
        };
    } catch (error) {
        console.error('❌ Register error:', error);
        return {
            success: false,
            error: 'err_register_failed_msg',
        };
    }
}

/**
 * تحديث صورة المستخدم
 */
export async function updateUserAvatar(userId: string, avatarUrl: string): Promise<User | null> {
    try {
        const users = await sql`
      UPDATE users 
      SET avatar_url = ${avatarUrl}
      WHERE id = ${userId}
      RETURNING id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at
    `;

        if (users.length === 0) return null;

        const user = users[0] as User;

        // تحديث الجلسة الحالية
        const session = getSession();
        if (session && session.user.id === userId) {
            saveSession(session.token, user);
        }

        return user;
    } catch (error) {
        console.error('Error updating avatar:', error);
        return null;
    }
}

/**
 * تحديث صورة الغلاف للمستخدم
 */
export async function updateUserCover(userId: string, coverUrl: string): Promise<User | null> {
    try {
        const users = await sql`
      UPDATE users 
      SET cover_url = ${coverUrl}
      WHERE id = ${userId}
      RETURNING id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at
    `;

        if (users.length === 0) return null;

        const user = users[0] as User;

        // تحديث الجلسة الحالية
        const session = getSession();
        if (session && session.user.id === userId) {
            saveSession(session.token, user);
        }

        return user;
    } catch (error) {
        console.error('Error updating cover:', error);
        return null;
    }
}

/**
 * تحديث بيانات المستخدم (الاسم ورقم الهاتف)
 */
export async function updateUserProfile(userId: string, data: { name: string; phone?: string }): Promise<User | null> {
    try {
        const users = await sql`
        UPDATE users 
        SET name = ${data.name}, phone = ${data.phone || null}
        WHERE id = ${userId}
        RETURNING id, email, name, phone, avatar_url, cover_url, role, is_active, is_suspended, created_at
        `;

        if (users.length === 0) return null;

        const user = users[0] as User;

        // تحديث الجلسة الحالية
        const session = getSession();
        if (session && session.user.id === userId) {
            // نحتفظ بالتوكن ونحدث بيانات المستخدم
            saveSession(session.token, user);
        }

        return user;
    } catch (error) {
        console.error('Error updating profile:', error);
        return null;
    }
}

/**
 * تغيير كلمة المرور
 */
export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    try {
        // 1. نجلب الهاش الحالي للتحقق
        const users = await sql`
        SELECT password_hash FROM users 
        WHERE id = ${userId}
        `;

        if (users.length === 0) {
            return {
                success: false,
                error: 'err_unexpected'
            };
        }

        const user = users[0] as any;

        // 2. التحقق من كلمة المرور الحالية
        const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isMatch) {
            return {
                success: false,
                error: 'err_current_password_incorrect'
            };
        }

        // 3. تشفير كلمة المرور الجديدة
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(newPassword, salt);

        // 4. تحديث كلمة المرور في القاعدة
        await sql`
        UPDATE users 
        SET password_hash = ${hashedPassword}
        WHERE id = ${userId}
        `;

        return { success: true };
    } catch (error) {
        console.error('Error changing password:', error);
        return {
            success: false,
            error: 'err_unexpected'
        };
    }
}

/**
 * تسجيل الخروج
 */
export async function logout(): Promise<void> {
    try {
        const session = getSession();
        if (session?.token) {
            await sql`
        DELETE FROM user_sessions WHERE token = ${session.token}
      `;
        }
    } catch (error) {
        console.error('خطأ في تسجيل الخروج:', error);
    } finally {
        clearSession();
    }
}

/**
 * التحقق من الجلسة الحالية
 */
export async function validateSession(): Promise<AuthResult> {
    try {
        const session = getSession();
        if (!session?.token) {
            return { success: false };
        }

        const sessions = await sql`
      SELECT u.id, u.email, u.name, u.phone, u.avatar_url, u.cover_url, u.role, u.is_active, u.is_suspended, u.created_at, u.device_info, u.last_location
      FROM user_sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ${session.token} AND s.expires_at > NOW()
    `;

        if (sessions.length === 0) {
            clearSession();
            return { success: false };
        }

        const user = sessions[0] as User;

        if (!user.is_active) {
            clearSession();
            return {
                success: false,
                error: 'err_account_banned',
            };
        }

        return {
            success: true,
            user,
            token: session.token,
        };
    } catch (error) {
        console.error('خطأ في التحقق من الجلسة:', error);
        return { success: false };
    }
}

/**
 * الحصول على المستخدم الحالي من الذاكرة المحلية
 */
export function getCurrentUser(): User | null {
    const session = getSession();
    return session?.user || null;
}

/**
 * التحقق من صلاحيات الأدمن
 */
export function isAdmin(): boolean {
    const user = getCurrentUser();
    return user?.role === 'admin';
}

/**
 * التحقق من صلاحيات المشرف
 */
export function isModerator(): boolean {
    const user = getCurrentUser();
    return user?.role === 'moderator';
}

/**
 * التحقق من صلاحيات الإشراف (أدمن أو مشرف)
 */
export function canModerate(): boolean {
    const user = getCurrentUser();
    return user?.role === 'admin' || user?.role === 'moderator';
}

// ==================== Helper Functions ====================

function generateToken(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
}

interface SessionData {
    token: string;
    user: User;
}

function saveSession(token: string, user: User): void {
    const session: SessionData = { token, user };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function getSession(): SessionData | null {
    try {
        const data = localStorage.getItem(SESSION_KEY);
        return data ? JSON.parse(data) : null;
    } catch {
        return null;
    }
}

function clearSession(): void {
    localStorage.removeItem(SESSION_KEY);
}
