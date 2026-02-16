import { sql } from '@/lib/db';

export interface Notification {
    id: string;
    user_id: string;
    title: string;
    message: string;
    type: 'match' | 'status' | 'system' | 'admin';
    is_read: boolean;
    related_report_id?: string;
    related_match_id?: string;
    created_at: string;
    // Joined data
    user_name?: string;
    user_email?: string;
}

export interface NotificationStats {
    total: number;
    unread: number;
    match: number;
    status: number;
}

// ==================== Live Update (simple event) ====================

type NotificationsListener = () => void;
const listeners = new Set<NotificationsListener>();

export function onNotificationsChanged(listener: NotificationsListener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function emitNotificationsChanged() {
    for (const l of listeners) {
        try { l(); } catch (e) { console.warn('Notifications listener failed:', e); }
    }
}

// ==================== Deduplication Helper ====================

async function existsRecentDuplicate(params: {
    user_id: string;
    title: string;
    type: string;
    related_report_id?: string | null;
    related_match_id?: string | null;
    windowSeconds?: number;
}): Promise<boolean> {
    const window = params.windowSeconds || 60; // default 1 minute
    try {
        let query = sql`
            SELECT id FROM notifications 
            WHERE user_id = ${params.user_id}
            AND title = ${params.title}
            AND type = ${params.type}
            AND created_at > NOW() - (INTERVAL '1 second' * ${window})
        `;

        if (params.related_report_id) {
            query = sql`${query} AND related_report_id = ${params.related_report_id}`;
        }

        if (params.related_match_id) {
            query = sql`${query} AND related_match_id = ${params.related_match_id}`;
        }

        const result = await query;
        return result.length > 0;
    } catch (e) {
        console.warn('⚠️ Failed to check notification duplicate:', e);
        return false;
    }
}

// ==================== إنشاء الإشعارات ====================

export async function createNotification(data: {
    user_id: string;
    title: string;
    message: string;
    type: 'match' | 'status' | 'system' | 'admin';
    related_report_id?: string;
    related_match_id?: string;
    // ✅ optional dedupe control
    dedupeWindowSeconds?: number;
    skipDedupe?: boolean;
}): Promise<Notification | null> {
    try {
        // ✅ dedupe (prevents double notifications on concurrency/retries)
        if (!data.skipDedupe) {
            const dupe = await existsRecentDuplicate({
                user_id: data.user_id,
                title: data.title,
                type: data.type,
                related_report_id: data.related_report_id || null,
                related_match_id: data.related_match_id || null,
                windowSeconds: data.dedupeWindowSeconds,
            });

            if (dupe) {
                console.log('⏩ تخطي الإشعار (مكرر):', data.title);
                // still emit so badge can refresh if UI expects it
                emitNotificationsChanged();
                return null;
            }
        }

        const result = await sql`
            INSERT INTO notifications (user_id, title, message, type, related_report_id, related_match_id)
            VALUES (
                ${data.user_id},
                ${data.title},
                ${data.message},
                ${data.type},
                ${data.related_report_id || null},
                ${data.related_match_id || null}
            )
            RETURNING *
        `;

        console.log('✅ تم إنشاء إشعار جديد');
        emitNotificationsChanged(); // ✅ يحدث البادج فورًا
        return result[0] as Notification;
    } catch (error) {
        console.error('❌ خطأ في إنشاء الإشعار:', error);
        return null;
    }
}

export async function notifyAdminsOfMatch(matchId: string, lostReportTitle: string, foundReportTitle: string, score: number): Promise<void> {
    try {
        // ✅ Batch Dedupe: Check if ANY notification was sent for this match recently (globally)
        const recentNotification = await sql`
            SELECT id FROM notifications 
            WHERE related_match_id = ${matchId} 
            AND title = 'notif_match_potential_title'
            AND created_at > NOW() - INTERVAL '24 hours'
            LIMIT 1
        `;

        if (recentNotification.length > 0) {
            console.log('⏩ تخطي إشعار الأدمن: تم إرسال إشعار لهذا التطابق مؤخراً');
            return;
        }

        const admins = await sql`SELECT id FROM users WHERE role = 'admin' OR role = 'moderator'`;
        const scorePercent = Math.round(score * 100);

        for (const admin of admins) {
            await createNotification({
                user_id: admin.id,
                title: 'notif_match_potential_title',
                message: JSON.stringify({
                    key: 'notif_match_potential_msg',
                    params: { score: scorePercent, lostTitle: lostReportTitle, foundTitle: foundReportTitle }
                }),
                type: 'match',
                related_match_id: matchId,
                dedupeWindowSeconds: 3600 // Extra safety per admin
            });
        }

        console.log(`✅ Sent notification to ${admins.length} admins/moderators`);
    } catch (error) {
        console.error('❌ Error sending admin notifications:', error);
    }
}

export async function notifyUserOfConfirmedMatch(
    userId: string,
    reportTitle: string,
    matchedReportTitle: string,
    reportId: string,
    matchId: string
): Promise<void> {
    try {
        await createNotification({
            user_id: userId,
            title: 'notif_match_confirmed_title',
            message: JSON.stringify({
                key: 'notif_match_confirmed_msg',
                params: { reportTitle, matchedReportTitle }
            }),
            type: 'match',
            related_report_id: reportId,
            related_match_id: matchId,
            dedupeWindowSeconds: 3600 * 24 // Don't notify same match confirmation twice in 24h
        });
        console.log('✅ Sent confirmed match notification to user');
    } catch (error) {
        console.error('❌ Error sending confirmed match notification:', error);
    }
}

export async function notifyUserOfStatusChange(
    userId: string,
    reportTitle: string,
    newStatus: string,
    reportId: string
): Promise<void> {
    try {
        await createNotification({
            user_id: userId,
            title: 'notif_status_change_title',
            message: JSON.stringify({
                key: 'notif_status_change_msg',
                params: { reportTitle, status: `stat_${newStatus}` }
            }),
            type: 'status',
            related_report_id: reportId,
            dedupeWindowSeconds: 60 // Prevent double clicks
        });
    } catch (error) {
        console.error('❌ Error sending status change notification:', error);
    }
}

// ==================== جلب الإشعارات ====================

export async function getUserNotifications(userId: string, limit = 20, offset = 0): Promise<Notification[]> {
    try {
        const notifications = await sql`
            SELECT * FROM notifications
            WHERE user_id = ${userId}
            ORDER BY created_at DESC
            LIMIT ${limit} OFFSET ${offset}
        `;
        return notifications as Notification[];
    } catch (error) {
        console.error('خطأ في جلب الإشعارات:', error);
        return [];
    }
}

export async function getUnreadNotificationsCount(userId: string): Promise<number> {
    try {
        const result = await sql`
            SELECT COUNT(*) as count FROM notifications
            WHERE user_id = ${userId} AND is_read = false
        `;
        return Number(result[0]?.count || 0);
    } catch (error) {
        // Quiet log for network errors to avoid console spam during downtime
        const isNetworkError = error instanceof TypeError || (error as any)?.message?.includes('fetch') || (error as any)?.message?.includes('connect');
        if (isNetworkError) {
            console.warn('⚠️ Notification check skipped: Database connection issue.');
        } else {
            console.error('❌ Error fetching notification count:', error);
        }
        return 0;
    }
}

export async function getAllNotifications(limit = 50, offset = 0): Promise<Notification[]> {
    try {
        const notifications = await sql`
            SELECT n.*, u.name as user_name, u.email as user_email
            FROM notifications n
            LEFT JOIN users u ON n.user_id = u.id
            ORDER BY n.created_at DESC
            LIMIT ${limit} OFFSET ${offset}
        `;
        return notifications as Notification[];
    } catch (error) {
        console.error('خطأ في جلب الإشعارات:', error);
        return [];
    }
}

// ==================== إدارة الإشعارات ====================

export async function markNotificationAsRead(notificationId: string): Promise<boolean> {
    try {
        await sql`UPDATE notifications SET is_read = true WHERE id = ${notificationId}`;
        emitNotificationsChanged(); // ✅ يحدث البادج فورًا
        return true;
    } catch (error) {
        console.error('خطأ في تحديث الإشعار:', error);
        return false;
    }
}

export async function markAllNotificationsAsRead(userId: string): Promise<boolean> {
    try {
        await sql`UPDATE notifications SET is_read = true WHERE user_id = ${userId} AND is_read = false`;
        emitNotificationsChanged(); // ✅ يحدث البادج فورًا
        return true;
    } catch (error) {
        console.error('خطأ في تحديث الإشعارات:', error);
        return false;
    }
}

/**
 * ✅ دالة مهمة: عند فتح صفحة الإشعارات
 * - تجيب الإشعارات
 * - تعمل Mark all read
 * - ترجع الإشعارات (وبتكون is_read updated بعد ما ترجع تجيبها ثانية)
 */
export async function openNotificationsAndMarkRead(userId: string, limit = 30): Promise<Notification[]> {
    // 1) get
    const list = await getUserNotifications(userId, limit);

    // 2) mark all read
    await markAllNotificationsAsRead(userId);

    // 3) return updated list (اختياري لكن يخلي UI يتطابق)
    const updated = list.map(n => ({ ...n, is_read: true }));
    return updated;
}

export async function deleteNotification(notificationId: string): Promise<boolean> {
    try {
        await sql`DELETE FROM notifications WHERE id = ${notificationId}`;
        emitNotificationsChanged();
        return true;
    } catch (error) {
        console.error('خطأ في حذف الإشعار:', error);
        return false;
    }
}

export async function deleteAllNotifications(userId: string): Promise<boolean> {
    try {
        await sql`DELETE FROM notifications WHERE user_id = ${userId}`;
        emitNotificationsChanged();
        return true;
    } catch (error) {
        console.error('خطأ في حذف جميع الإشعارات:', error);
        return false;
    }
}

/**
 * جلب إحصائيات الإشعارات (الإجماليات من قاعدة البيانات)
 */
export async function getNotificationsStats(): Promise<NotificationStats> {
    try {
        const stats = await sql`
            SELECT 
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE is_read = false) as unread,
                COUNT(*) FILTER (WHERE type = 'match') as match,
                COUNT(*) FILTER (WHERE type = 'status') as status
            FROM notifications
        `;

        return {
            total: Number(stats[0]?.total || 0),
            unread: Number(stats[0]?.unread || 0),
            match: Number(stats[0]?.match || 0),
            status: Number(stats[0]?.status || 0)
        };
    } catch (error) {
        console.error('Error fetching notification stats:', error);
        return { total: 0, unread: 0, match: 0, status: 0 };
    }
}
