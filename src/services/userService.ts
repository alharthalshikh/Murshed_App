import { sql } from '@/lib/db';
import bcrypt from 'bcryptjs';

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
    updated_at: string;
}

export interface UserStats {
    total: number;
    active: number;
    admins: number;
}

/**
 * تحديث بيانات مستخدم (للأدمن)
 */
export async function updateUser(userId: string, data: { name?: string, email?: string, phone?: string, role?: string, password?: string }): Promise<boolean> {
    try {
        let hashedPassword = undefined;
        if (data.password) {
            const salt = await bcrypt.genSalt(10);
            hashedPassword = await bcrypt.hash(data.password, salt);
        }

        // Logic for common combinations to maintain simplicity without dynamic SQL mapping helper
        if (data.name !== undefined && data.email !== undefined && data.phone !== undefined && hashedPassword !== undefined) {
            await sql`
                UPDATE users 
                SET name = ${data.name}, email = ${data.email}, phone = ${data.phone}, password_hash = ${hashedPassword}, updated_at = NOW()
                WHERE id = ${userId}
            `;
        } else if (data.name !== undefined && data.email !== undefined && data.phone !== undefined) {
            await sql`
                UPDATE users 
                SET name = ${data.name}, email = ${data.email}, phone = ${data.phone}, updated_at = NOW()
                WHERE id = ${userId}
            `;
        } else if (hashedPassword !== undefined) {
            await sql`UPDATE users SET password_hash = ${hashedPassword}, updated_at = NOW() WHERE id = ${userId}`;
        } else if (data.name !== undefined) {
            await sql`UPDATE users SET name = ${data.name}, updated_at = NOW() WHERE id = ${userId}`;
        } else if (data.email !== undefined) {
            await sql`UPDATE users SET email = ${data.email}, updated_at = NOW() WHERE id = ${userId}`;
        } else if (data.phone !== undefined) {
            await sql`UPDATE users SET phone = ${data.phone}, updated_at = NOW() WHERE id = ${userId}`;
        } else if (data.role !== undefined) {
            await sql`UPDATE users SET role = ${data.role}, updated_at = NOW() WHERE id = ${userId}`;
        }

        return true;
    } catch (error) {
        console.error('Error updating user:', error);
        return false;
    }
}

/**
 * تغيير حالة تعليق المستخدم (تعطيل/تفعيل النشر)
 */
export async function toggleUserSuspension(userId: string, currentSuspension: boolean): Promise<boolean> {
    try {
        await sql`
            UPDATE users 
            SET is_suspended = ${!currentSuspension}, updated_at = NOW() 
            WHERE id = ${userId}
        `;
        return true;
    } catch (error) {
        console.error('Error toggling user suspension:', error);
        return false;
    }
}

/**
 * تغيير حالة حظر المستخدم (منع تسجيل الدخول)
 */
export async function toggleUserStatus(userId: string, currentStatus: boolean): Promise<boolean> {
    try {
        await sql`
            UPDATE users 
            SET is_active = ${!currentStatus}, updated_at = NOW() 
            WHERE id = ${userId}
        `;
        return true;
    } catch (error) {
        console.error('Error toggling user status:', error);
        return false;
    }
}

/**
 * تحديث بيانات الجوال والموقع للمستخدم
 */
export async function updateUserExtras(userId: string, data: { device_info?: any, last_location?: any }): Promise<boolean> {
    try {
        if (data.device_info && data.last_location) {
            await sql`
                UPDATE users 
                SET device_info = ${data.device_info}, 
                    last_location = ${data.last_location}, 
                    updated_at = NOW() 
                WHERE id = ${userId}
            `;
        } else if (data.device_info) {
            await sql`UPDATE users SET device_info = ${data.device_info}, updated_at = NOW() WHERE id = ${userId}`;
        } else if (data.last_location) {
            await sql`UPDATE users SET last_location = ${data.last_location}, updated_at = NOW() WHERE id = ${userId}`;
        }
        return true;
    } catch (error) {
        console.error('Error updating user extras:', error);
        return false;
    }
}

/**
 * حذف مستخدم نهائياً
 */
export async function deleteUser(userId: string): Promise<boolean> {
    try {
        // سيقوم بحذف البلاغات والتعليقات والإشعارات المرتبطة بسبب ON DELETE CASCADE في قاعدة البيانات
        await sql`DELETE FROM users WHERE id = ${userId}`;
        return true;
    } catch (error) {
        console.error('Error deleting user:', error);
        return false;
    }
}

/**
 * جلب جميع المستخدمين مع الفلترة
 */
export async function getUsers(filters?: { role?: string, searchQuery?: string, limit?: number, offset?: number }): Promise<User[]> {
    try {
        const role = filters?.role !== 'all' ? filters?.role : undefined;
        const search = filters?.searchQuery ? `%${filters.searchQuery}%` : undefined;
        const limit = filters?.limit || 50;
        const offset = filters?.offset || 0;

        let query;

        if (role && search) {
            query = sql`
                SELECT * FROM users 
                WHERE role = ${role} 
                AND (name ILIKE ${search} OR email ILIKE ${search} OR phone ILIKE ${search})
                ORDER BY created_at DESC
                LIMIT ${limit} OFFSET ${offset}
            `;
        } else if (role) {
            query = sql`
                SELECT * FROM users 
                WHERE role = ${role} 
                ORDER BY created_at DESC
                LIMIT ${limit} OFFSET ${offset}
            `;
        } else if (search) {
            query = sql`
                SELECT * FROM users 
                WHERE (name ILIKE ${search} OR email ILIKE ${search} OR phone ILIKE ${search})
                ORDER BY created_at DESC
                LIMIT ${limit} OFFSET ${offset}
            `;
        } else {
            query = sql`
                SELECT * FROM users 
                ORDER BY created_at DESC
                LIMIT ${limit} OFFSET ${offset}
            `;
        }

        const users = await query;
        return users as User[];
    } catch (error) {
        console.error('Error fetching users:', error);
        return [];
    }
}

/**
 * جلب إحصائيات المستخدمين (الإجماليات من قاعدة البيانات)
 */
export async function getUsersStats(): Promise<UserStats> {
    try {
        const stats = await sql`
            SELECT 
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE is_active = true) as active,
                COUNT(*) FILTER (WHERE role IN ('admin', 'moderator')) as admins
            FROM users
        `;

        return {
            total: Number(stats[0]?.total || 0),
            active: Number(stats[0]?.active || 0),
            admins: Number(stats[0]?.admins || 0)
        };
    } catch (error) {
        console.error('Error fetching user stats:', error);
        return { total: 0, active: 0, admins: 0 };
    }
}
