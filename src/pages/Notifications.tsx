import { useEffect, forwardRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layout } from '@/components/layout/Layout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import {
    getUserNotifications,
    getUnreadNotificationsCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    deleteAllNotifications,
    openNotificationsAndMarkRead,
    onNotificationsChanged,
    Notification,
} from '@/services/notificationService';
import {
    Bell,
    CheckCheck,
    Sparkles,
    FileText,
    Shield,
    Clock,
    ArrowLeft,
    ArrowRight,
    Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { TranslationKey } from '@/i18n/translations';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion';
import { toast } from 'sonner';

const notificationIcons: Record<string, typeof Bell> = {
    match: Sparkles,
    status: FileText,
    system: Bell,
    admin: Shield,
};

const notificationColors: Record<string, string> = {
    match: 'bg-success/10 text-success',
    status: 'bg-primary/10 text-primary',
    system: 'bg-muted text-muted-foreground',
    admin: 'bg-destructive/10 text-destructive',
};

// --- Swipeable Notification Item Component ---
const NotificationItem = forwardRef<HTMLDivElement, {
    notification: Notification;
    onDelete: (id: string) => void;
    onClick: (n: Notification) => void;
    t: (key: TranslationKey | string, params?: any) => string;
    resolvedLanguage: string;
}>(({
    notification,
    onDelete,
    onClick,
    t,
    resolvedLanguage
}, ref) => {
    const x = useMotionValue(0);
    const opacity = useTransform(x, [-100, 0, 100], [0, 1, 0]);
    const backgroundOpacity = useTransform(x, [-100, 0, 100], [1, 0, 1]);

    const Icon = notificationIcons[notification.type] || Bell;
    const colorClass = notificationColors[notification.type] || notificationColors.system;

    const handleDragEnd = (_: any, info: { offset: { x: number } }) => {
        if (Math.abs(info.offset.x) > 100) {
            onDelete(notification.id);
        }
    };

    return (
        <div ref={ref} className="relative overflow-hidden rounded-xl mb-3">
            <motion.div
                style={{ opacity: backgroundOpacity }}
                className="absolute inset-0 bg-destructive/10 flex items-center justify-between px-6 rounded-xl"
            >
                <Trash2 className="h-6 w-6 text-destructive" />
                <Trash2 className="h-6 w-6 text-destructive" />
            </motion.div>

            <motion.div
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                onDragEnd={handleDragEnd}
                style={{ x, opacity, touchAction: 'pan-y' }}
                className={cn(
                    "relative bg-card border-none shadow-sm rounded-xl overflow-hidden cursor-grab active:cursor-grabbing",
                    !notification.is_read && (resolvedLanguage === 'ar' ? "bg-primary/5 border-r-4 border-r-primary" : "bg-primary/5 border-l-4 border-l-primary")
                )}
                onClick={() => onClick(notification)}
                layout
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0, transition: { duration: 0.2 } }}
            >
                <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                        <div className={cn(
                            "h-12 w-12 rounded-xl flex items-center justify-center flex-shrink-0",
                            colorClass
                        )}>
                            <Icon className="h-6 w-6" />
                        </div>

                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                                <h3 className={cn("font-semibold", !notification.is_read && "text-primary")}>
                                    {t(notification.title as TranslationKey)}
                                </h3>
                                <div className="flex items-center gap-2">
                                    {!notification.is_read && (
                                        <Badge variant="default" className="text-xs">{t('notif_new_badge')}</Badge>
                                    )}
                                    {resolvedLanguage === 'ar'
                                        ? <ArrowLeft className="h-4 w-4 text-muted-foreground" />
                                        : <ArrowRight className="h-4 w-4 text-muted-foreground" />
                                    }
                                </div>
                            </div>

                            <p className="text-muted-foreground text-sm line-clamp-2">
                                {(() => {
                                    try {
                                        const data = JSON.parse(notification.message);
                                        if (data && data.key) {
                                            const translatedParams = { ...data.params };
                                            if (translatedParams.status) {
                                                translatedParams.status = t(translatedParams.status as TranslationKey);
                                            }
                                            return t(data.key as TranslationKey, translatedParams);
                                        }
                                        return notification.message;
                                    } catch {
                                        return t(notification.message as TranslationKey);
                                    }
                                })()}
                            </p>

                            <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                                <Clock className="h-3 w-3" />
                                {new Date(notification.created_at).toLocaleDateString(
                                    resolvedLanguage === 'ar' ? 'ar-SA' : 'en-US',
                                    { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
                                )}
                            </div>
                        </div>
                    </div>
                </CardContent>
            </motion.div>
        </div>
    );
});

export default function Notifications() {
    const { user, canModerate } = useAuth();
    const navigate = useNavigate();
    const { t, resolvedLanguage } = useLanguage();
    const queryClient = useQueryClient();

    // ✅ Query 1: notifications list
    const { data: notificationsData, isLoading } = useQuery({
        queryKey: ['notifications', user?.id],
        queryFn: () => user ? getUserNotifications(user.id) : Promise.resolve([]),
        enabled: !!user,
        staleTime: 1000 * 60 * 2,
    });

    // ✅ Query 2: unread count (this is what header/badge should use everywhere)
    const { data: unreadCountFromServer = 0 } = useQuery({
        queryKey: ['notifications', 'unread', user?.id],
        queryFn: () => user ? getUnreadNotificationsCount(user.id) : Promise.resolve(0),
        enabled: !!user,
        staleTime: 10 * 1000,
    });

    const notifications = (notificationsData || []) as Notification[];

    // ✅ global live update hook (whenever notificationService emits)
    useEffect(() => {
        if (!user?.id) return;

        const unsub = onNotificationsChanged(() => {
            queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
            queryClient.invalidateQueries({ queryKey: ['notifications', 'unread', user.id] });
        });

        return () => { unsub(); };
    }, [user?.id, queryClient]);

    // ✅ أهم سطر: عند دخول صفحة الإشعارات خلّها "كلها مقروءة" + حدث عدّاد الهيدر فورًا
    useEffect(() => {
        if (!user?.id) return;

        const userId = user.id; // Capture ID consistently

        (async () => {
            try {
                await markAllNotificationsAsRead(userId);

                // Optimistic update local list
                queryClient.setQueryData(['notifications', userId], (old: Notification[] | undefined) =>
                    (old || []).map(n => ({ ...n, is_read: true }))
                );

                // ✅ تحديث عدّاد الهيدر فورًا
                await queryClient.invalidateQueries({ queryKey: ['notifications', 'unread', userId] });
            } catch (e) {
                console.warn('Failed to auto-mark notifications as read on open:', e);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, queryClient]);

    const handleNotificationClick = async (notification: Notification) => {
        if (!user) return;

        if (!notification.is_read) {
            await markNotificationAsRead(notification.id);

            queryClient.setQueryData(['notifications', user.id], (old: Notification[] | undefined) =>
                (old || []).map(n => n.id === notification.id ? { ...n, is_read: true } : n)
            );

            // ✅ update unread quickly
            queryClient.invalidateQueries({ queryKey: ['notifications', 'unread', user.id] });
        }

        if (notification.related_match_id && canModerate) {
            const basePath = user?.role === 'admin' ? 'admin' : 'moderator';
            navigate(`/${basePath}/matches?id=${notification.related_match_id}`);
        } else if (notification.related_report_id) {
            navigate(`/reports/${notification.related_report_id}`);
        } else if (notification.type === 'match') {
            navigate('/my-reports?status=matched');
        } else {
            navigate('/reports');
        }
    };

    const handleMarkAllAsRead = async () => {
        if (!user) return;

        await markAllNotificationsAsRead(user.id);

        queryClient.setQueryData(['notifications', user.id], (old: Notification[] | undefined) =>
            (old || []).map(n => ({ ...n, is_read: true }))
        );

        queryClient.setQueryData(['notifications', 'unread', user.id], 0);

        toast.success(t('all_read_success'));
    };

    const handleDeleteAll = async () => {
        if (!user) return;
        if (!confirm(t('confirm_delete_all_notifs') || 'هل أنت متأكد من حذف جميع الإشعارات؟')) return;

        await deleteAllNotifications(user.id);

        queryClient.setQueryData(['notifications', user.id], []);
        queryClient.setQueryData(['notifications', 'unread', user.id], 0);

        toast.success(t('all_deleted_success') || 'تم حذف جميع الإشعارات');
    };

    const handleDeleteNotification = async (id: string) => {
        if (!user) return;

        await deleteNotification(id);

        queryClient.setQueryData(['notifications', user.id], (old: Notification[] | undefined) =>
            (old || []).filter(n => n.id !== id)
        );

        queryClient.invalidateQueries({ queryKey: ['notifications', 'unread', user.id] });

        toast.success(t('notification_deleted') || 'تم حذف الإشعار');
    };

    if (isLoading) {
        return (
            <Layout>
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-4">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="space-y-2">
                            <Skeleton className="h-8 w-48" />
                            <Skeleton className="h-4 w-32" />
                        </div>
                    </div>
                </div>

                <div className="space-y-4">
                    {[1, 2, 3].map((i) => (
                        <Card key={i} className="border-0 shadow-md">
                            <CardContent className="p-4">
                                <Skeleton className="h-16 w-full" />
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </Layout>
        );
    }

    return (
        <Layout>
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-4">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => navigate(-1)}
                        className="rounded-full hover:bg-primary/5"
                    >
                        {resolvedLanguage === 'ar'
                            ? <ArrowRight className="h-5 w-5" />
                            : <ArrowLeft className="h-5 w-5" />
                        }
                    </Button>

                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold text-foreground flex items-center gap-3">
                            <Bell className="h-7 w-7 md:h-8 md:w-8 text-primary" />
                            {t('notifications')}
                        </h1>

                        <p className="text-muted-foreground mt-1 text-sm md:text-base">
                            {unreadCountFromServer > 0
                                ? (t('unread_notifications_count') as string).replace('{count}', unreadCountFromServer.toString())
                                : t('all_read_notifications')}
                        </p>
                    </div>
                </div>

                <div className="flex gap-2">
                    {notifications.length > 0 && (
                        <Button
                            variant="destructive"
                            size="sm"
                            onClick={handleDeleteAll}
                            className="flex items-center gap-2 h-9 px-3"
                        >
                            <Trash2 className="h-4 w-4" />
                            <span className="hidden md:inline">{t('delete_all_btn') || 'حذف الكل'}</span>
                        </Button>
                    )}

                    {unreadCountFromServer > 0 && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={handleMarkAllAsRead}
                            className="flex items-center gap-2 h-9 px-3"
                        >
                            <CheckCheck className="h-4 w-4" />
                            <span className="hidden md:inline">{t('mark_all_as_read')}</span>
                        </Button>
                    )}
                </div>
            </div>

            <div className="space-y-1">
                <AnimatePresence mode="popLayout">
                    {notifications.length === 0 ? (
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -20 }}
                        >
                            <Card className="border-0 shadow-xl bg-muted/20">
                                <CardContent className="p-12 text-center">
                                    <Bell className="h-16 w-16 text-muted-foreground/30 mx-auto mb-4" />
                                    <h3 className="text-xl font-semibold mb-2">{t('no_notifications')}</h3>
                                    <p className="text-muted-foreground">{t('no_notifications_desc')}</p>
                                </CardContent>
                            </Card>
                        </motion.div>
                    ) : (
                        notifications.map((notification) => (
                            <NotificationItem
                                key={notification.id}
                                notification={notification}
                                onDelete={handleDeleteNotification}
                                onClick={handleNotificationClick}
                                t={t}
                                resolvedLanguage={resolvedLanguage}
                            />
                        ))
                    )}
                </AnimatePresence>
            </div>
        </Layout>
    );
}
