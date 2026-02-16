import { useState, useEffect, useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import {
    getUsers,
    getUsersStats,
    updateUser,
    deleteUser,
    toggleUserStatus,
    toggleUserSuspension,
    User
} from '@/services/userService';
import { Report } from '@/services/reportService';
import { UserReportsDialog } from '@/components/admin/UserReportsDialog';
import {
    Search,
    Users,
    Shield,
    ShieldCheck,
    User as UserIcon,
    Mail,
    Phone,
    Loader2,
    AlertCircle,
    Ban,
    CheckCircle,
    Edit2,
    Trash2,
    History as HistoryIcon,
    UserX,
    UserCheck,
    Smartphone,
    MapPin,
    Info,
    Globe,
    ShieldAlert,
    Fingerprint,
    Activity,
    Cpu,
    Battery,
    Zap,
    Wifi,
    Layout,
    Languages,
    Mic,
    Video,
    Gauge,
    Hash,
    MonitorPlay,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
export default function AdminUsers() {
    const { t, resolvedLanguage } = useLanguage();
    const [searchQuery, setSearchQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const LIMIT = 5;

    // Filter dependency for query
    const filters = {
        role: roleFilter,
        searchQuery,
        limit: LIMIT
    };

    const {
        data,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading,
        refetch,
        isError
    } = useInfiniteQuery({
        queryKey: ['admin', 'users', 'infinite', filters],
        queryFn: ({ pageParam = 0 }) => getUsers({ ...filters, offset: pageParam }),
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) => {
            return lastPage.length === LIMIT ? allPages.length * LIMIT : undefined;
        },
        refetchOnWindowFocus: false, // Don't refetch on window focus
    });

    const users = data?.pages.flat() || [];

    // Auto-fetch until finished as requested
    useEffect(() => {
        // Stop if error or backgrounded
        if (isError || document.visibilityState !== 'visible') return;

        if (hasNextPage && !isFetchingNextPage && users.length > 0 && users.length < 200) {
            const timer = setTimeout(() => {
                fetchNextPage();
            }, 800); // Stable delay
            return () => clearTimeout(timer);
        }
    }, [hasNextPage, isFetchingNextPage, fetchNextPage, users.length, isError]);

    // Stats Query
    const { data: stats } = useQuery({
        queryKey: ['admin', 'users', 'stats'],
        queryFn: getUsersStats,
        staleTime: 1000 * 60, // 1 minute
    });

    const [isProcessing, setIsProcessing] = useState(false);

    // State for Edit Dialog
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [editFormData, setEditFormData] = useState({
        name: '',
        email: '',
        phone: '',
        password: '',
    });

    const [deletingUser, setDeletingUser] = useState<User | null>(null);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

    // Device Info Dialog state
    const [viewingDeviceInfo, setViewingDeviceInfo] = useState<User | null>(null);
    const [isDeviceInfoOpen, setIsDeviceInfoOpen] = useState(false);

    // History dialog state
    const [historyUser, setHistoryUser] = useState<{ id: string; name: string } | null>(null);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);

    const handleRoleChange = async (userId: string, newRole: string) => {
        try {
            const success = await updateUser(userId, { role: newRole });
            if (success) {
                toast.success(t('user_role_updated'));
                refetch();
            } else {
                toast.error(t('err_updating_role'));
            }
        } catch (error) {
            toast.error(t('err_updating_role'));
        }
    };

    const handleToggleStatus = async (userId: string, isActive: boolean) => {
        try {
            const success = await toggleUserStatus(userId, isActive);
            if (success) {
                toast.success(isActive ? t('user_status_disabled') : t('user_status_enabled'));
                refetch();
            } else {
                toast.error(t('err_updating_status'));
            }
        } catch (error) {
            toast.error(t('err_updating_status'));
        }
    };

    const handleToggleSuspension = async (userId: string, isSuspended: boolean) => {
        try {
            const success = await toggleUserSuspension(userId, isSuspended);
            if (success) {
                toast.success(isSuspended ? t('user_status_unsuspended_msg') : t('user_status_suspended_msg'));
                refetch();
            } else {
                toast.error(t('err_updating_status'));
            }
        } catch (error) {
            toast.error(t('err_updating_status'));
        }
    };

    const openEditDialog = (user: User) => {
        setEditingUser(user);
        setEditFormData({
            name: user.name,
            email: user.email,
            phone: user.phone || '',
            password: '',
        });
        setIsEditDialogOpen(true);
    };

    const handleUpdateUser = async () => {
        if (!editingUser) return;
        setIsProcessing(true);
        try {
            const updateData: any = { ...editFormData };
            if (!updateData.password) {
                delete updateData.password;
            }
            const success = await updateUser(editingUser.id, updateData);
            if (success) {
                toast.success(t('user_update_success'));
                setIsEditDialogOpen(false);
                refetch();
            } else {
                toast.error(t('err_action_failed'));
            }
        } catch (error) {
            toast.error(t('err_connection'));
        } finally {
            setIsProcessing(false);
        }
    };

    const openDeleteDialog = (user: User) => {
        setDeletingUser(user);
        setIsDeleteDialogOpen(true);
    };

    const handleDeleteUser = async () => {
        if (!deletingUser) return;
        setIsProcessing(true);
        try {
            const success = await deleteUser(deletingUser.id);
            if (success) {
                toast.success(t('user_delete_success'));
                setIsDeleteDialogOpen(false);
                refetch();
            } else {
                toast.error(t('err_action_failed'));
            }
        } catch (error) {
            toast.error(t('err_connection'));
        } finally {
            setIsProcessing(false);
        }
    };

    const openUserHistory = (user: User) => {
        setHistoryUser({ id: user.id, name: user.name });
        setIsHistoryOpen(true);
    };

    const getRoleBadge = (role: string) => {
        const variants: Record<string, { variant: 'default' | 'destructive' | 'success' | 'secondary', icon: any, label: string }> = {
            admin: { variant: 'destructive', icon: ShieldCheck, label: t('user_role_admin') },
            moderator: { variant: 'default', icon: Shield, label: t('user_role_moderator') },
            user: { variant: 'secondary', icon: UserIcon, label: t('user_role_user') },
        };
        const { variant, icon: Icon, label } = variants[role] || variants.user;
        return (
            <Badge variant={variant} className="gap-1">
                <Icon className="h-3 w-3" />
                {label}
            </Badge>
        );
    };

    return (
        <AdminLayout>
            {/* Header */}
            <div className="mb-8">
                <h1 className="text-3xl font-bold text-foreground">{t('mgmt_users_title')}</h1>
                <p className="text-muted-foreground mt-1">{t('mgmt_users_subtitle')}</p>
            </div>

            {/* Stats */}
            <div className="grid gap-4 md:grid-cols-3 mb-6">
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
                            <Users className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold">{stats?.total || 0}</p>
                            <p className="text-sm text-muted-foreground">{t('total_users_count')}</p>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-green-500/10 flex items-center justify-center">
                            <CheckCircle className="h-6 w-6 text-green-600" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold">{stats?.active || 0}</p>
                            <p className="text-sm text-muted-foreground">{t('user_active_count')}</p>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-red-500/10 flex items-center justify-center">
                            <ShieldCheck className="h-6 w-6 text-red-600" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold">{stats?.admins || 0}</p>
                            <p className="text-sm text-muted-foreground">{t('user_admin_count')}</p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Filters */}
            <Card className="mb-6">
                <CardContent className="p-4">
                    <div className="flex flex-col md:flex-row gap-4">
                        <div className="flex-1 relative">
                            <Search className={cn("absolute top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground", resolvedLanguage === 'ar' ? "right-3" : "left-3")} />
                            <Input
                                placeholder={t('search_users_placeholder')}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={cn(resolvedLanguage === 'ar' ? "pr-10" : "pl-10")}
                            />
                        </div>
                        <Select value={roleFilter} onValueChange={setRoleFilter}>
                            <SelectTrigger className="w-full md:w-44">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">{t('filter_all_roles')}</SelectItem>
                                <SelectItem value="admin">{t('user_role_admin')}</SelectItem>
                                <SelectItem value="moderator">{t('user_role_moderator')}</SelectItem>
                                <SelectItem value="user">{t('user_role_user')}</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>

            {/* Users Table */}
            <Card>
                <CardContent className="p-0">
                    {isLoading ? (
                        <div className="p-4 space-y-4">
                            {[1, 2, 3, 4, 5].map((i) => (
                                <div key={i} className="flex items-center justify-between py-4 border-b last:border-0">
                                    <div className="flex items-center gap-4 flex-1">
                                        <Skeleton className="h-10 w-10 rounded-full" />
                                        <div className="space-y-2">
                                            <Skeleton className="h-4 w-32" />
                                            <Skeleton className="h-3 w-48" />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-8 pl-4">
                                        <Skeleton className="h-4 w-40" />
                                        <Skeleton className="h-6 w-20 rounded-full" />
                                        <Skeleton className="h-6 w-16 rounded-full" />
                                        <div className="flex gap-2">
                                            <Skeleton className="h-8 w-8" />
                                            <Skeleton className="h-8 w-8" />
                                            <Skeleton className="h-8 w-8" />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : users.length === 0 ? (
                        <div className="text-center py-20">
                            <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                            <p className="text-lg font-medium">{t('no_users_found')}</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th className={cn("p-4 font-medium", resolvedLanguage === 'ar' ? "text-right" : "text-left")}>{t('table_user')}</th>
                                        <th className={cn("p-4 font-medium", resolvedLanguage === 'ar' ? "text-right" : "text-left")}>{t('table_contact')}</th>
                                        <th className={cn("p-4 font-medium", resolvedLanguage === 'ar' ? "text-right" : "text-left")}>{t('table_permission')}</th>
                                        <th className={cn("p-4 font-medium", resolvedLanguage === 'ar' ? "text-right" : "text-left")}>{t('table_status')}</th>
                                        <th className={cn("p-4 font-medium", resolvedLanguage === 'ar' ? "text-right" : "text-left")}>{t('table_actions')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {users.map((user) => (
                                        <tr key={user.id} className="hover:bg-muted/30 transition-colors">
                                            <td className="p-4">
                                                <div className="flex items-center gap-3">
                                                    {user.avatar_url ? (
                                                        <img src={user.avatar_url} alt={user.name} className="h-10 w-10 rounded-full object-cover border" />
                                                    ) : (
                                                        <div className="h-10 w-10 rounded-full gradient-primary flex items-center justify-center text-primary-foreground font-bold">
                                                            {(user.name || '?').charAt(0).toUpperCase()}
                                                        </div>
                                                    )}
                                                    <div className="flex flex-col">
                                                        <div className="flex items-center gap-2">
                                                            <p className="font-medium">{user.name}</p>
                                                            <TooltipProvider>
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <button
                                                                            onClick={() => {
                                                                                setViewingDeviceInfo(user);
                                                                                setIsDeviceInfoOpen(true);
                                                                            }}
                                                                            className="text-primary hover:text-primary/80 transition-colors p-1"
                                                                        >
                                                                            <Fingerprint className="h-4 w-4" />
                                                                        </button>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <div className="text-[10px] space-y-1">
                                                                            <p className="font-bold border-b pb-1 mb-1">{t('device_info')}</p>
                                                                            <p className="flex items-center gap-1"><Globe className="h-3 w-3" /> {user.device_info?.ipInfo?.ip || 'No IP'}</p>
                                                                            <p className="flex items-center gap-1"><Smartphone className="h-3 w-3" /> {user.device_info?.platform || 'Unknown'}</p>
                                                                            <p className="flex items-center gap-1"><Battery className="h-3 w-3" /> {user.device_info?.battery?.level || '0'}%</p>
                                                                        </div>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            </TooltipProvider>
                                                        </div>
                                                        <p className="text-[10px] text-muted-foreground">
                                                            {t('user_join_date').replace('{date}', new Date(user.created_at).toLocaleDateString(resolvedLanguage === 'ar' ? 'ar-SA' : 'en-US'))}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-4">
                                                <div className="space-y-1">
                                                    <p className="text-sm flex items-center gap-1">
                                                        <Mail className="h-3 w-3 text-muted-foreground" />
                                                        {user.email}
                                                    </p>
                                                    {user.phone && (
                                                        <p className="text-sm text-muted-foreground flex items-center gap-1">
                                                            <Phone className="h-3 w-3" />
                                                            {user.phone}
                                                        </p>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="p-4">
                                                {getRoleBadge(user.role)}
                                            </td>
                                            <td className="p-4">
                                                {!user.is_active ? (
                                                    <Badge variant="destructive">
                                                        {t('user_status_inactive')}
                                                    </Badge>
                                                ) : user.is_suspended ? (
                                                    <Badge className="bg-amber-500 hover:bg-amber-600 text-white">
                                                        {t('user_status_suspended')}
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="success">
                                                        {t('user_status_active')}
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="p-4">
                                                <div className="flex items-center gap-2">
                                                    <Select
                                                        value={user.role}
                                                        onValueChange={(value) => handleRoleChange(user.id, value)}
                                                    >
                                                        <SelectTrigger className="w-24 h-8 text-[10px]">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="admin">{t('user_role_admin')}</SelectItem>
                                                            <SelectItem value="moderator">{t('user_role_moderator')}</SelectItem>
                                                            <SelectItem value="user">{t('user_role_user')}</SelectItem>
                                                        </SelectContent>
                                                    </Select>

                                                    <TooltipProvider>
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                                    onClick={() => openEditDialog(user)}
                                                                >
                                                                    <Edit2 className="h-4 w-4" />
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent>{t('user_edit_tooltip')}</TooltipContent>
                                                        </Tooltip>

                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    onClick={() => handleToggleStatus(user.id, user.is_active)}
                                                                    className={`h-8 w-8 ${user.is_active ? 'text-destructive hover:text-destructive hover:bg-destructive/10' : 'text-success hover:text-success/80 hover:bg-success/10'}`}
                                                                >
                                                                    {user.is_active ? <Ban className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent>{user.is_active ? t('user_status_disable_tooltip') : t('user_status_enable_tooltip')}</TooltipContent>
                                                        </Tooltip>

                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    onClick={() => handleToggleSuspension(user.id, user.is_suspended || false)}
                                                                    className={`h-8 w-8 ${!user.is_suspended ? 'text-amber-600 hover:text-amber-700 hover:bg-amber-50' : 'text-success hover:text-success/80 hover:bg-success/10'}`}
                                                                >
                                                                    {user.is_suspended ? <UserCheck className="h-4 w-4" /> : <UserX className="h-4 w-4" />}
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent>{user.is_suspended ? t('user_status_unsuspend_tooltip') : t('user_status_suspend_tooltip')}</TooltipContent>
                                                        </Tooltip>

                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10"
                                                                    onClick={() => openUserHistory(user)}
                                                                >
                                                                    <HistoryIcon className="h-4 w-4" />
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent>{t('view_user_reports_btn')}</TooltipContent>
                                                        </Tooltip>

                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                                                    onClick={() => openDeleteDialog(user)}
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent>{t('user_delete_tooltip')}</TooltipContent>
                                                        </Tooltip>
                                                    </TooltipProvider>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Edit User Dialog */}
            <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('user_edit_title')}</DialogTitle>
                        <DialogDescription>
                            {t('user_edit_desc')}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="name">{t('user_full_name')}</Label>
                            <Input
                                id="name"
                                value={editFormData.name}
                                onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="email">{t('email_label')}</Label>
                            <Input
                                id="email"
                                type="email"
                                value={editFormData.email}
                                onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="phone">{t('phone_label')}</Label>
                            <Input
                                id="phone"
                                value={editFormData.phone}
                                onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                                placeholder={t('user_phone_example')}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="password">{t('user_new_pwd_label')}</Label>
                            <Input
                                id="password"
                                type="password"
                                value={editFormData.password}
                                onChange={(e) => setEditFormData({ ...editFormData, password: e.target.value })}
                                placeholder={t('user_pwd_placeholder')}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>{t('cancel_btn')}</Button>
                        <Button onClick={handleUpdateUser} disabled={isProcessing}>
                            {isProcessing ? <Loader2 className={cn("h-4 w-4 animate-spin", resolvedLanguage === 'ar' ? "ml-2" : "mr-2")} /> : null}
                            {t('save_changes_btn')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('user_delete_confirm_title')}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t('user_delete_confirm_desc')}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className={cn("gap-2", resolvedLanguage === 'ar' ? "flex-row-reverse" : "flex-row")}>
                        <AlertDialogAction
                            onClick={handleDeleteUser}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            disabled={isProcessing}
                        >
                            {isProcessing ? <Loader2 className={cn("h-4 w-4 animate-spin", resolvedLanguage === 'ar' ? "ml-2" : "mr-2")} /> : null}
                            {t('user_delete_btn')}
                        </AlertDialogAction>
                        <AlertDialogCancel onClick={() => setIsDeleteDialogOpen(false)}>{t('cancel_btn')}</AlertDialogCancel>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <UserReportsDialog
                userId={historyUser?.id || null}
                userName={historyUser?.name || null}
                open={isHistoryOpen}
                onOpenChange={setIsHistoryOpen}
                onViewDetails={(report) => {
                    // In AdminUsers, we don't have a report details dialog yet.
                    // For now, let's just navigate to the report page or a specific admin report view.
                    window.open(`/reports/${report.id}`, '_blank');
                }}
            />

            {/* Device Info Detailed Dialog */}
            <Dialog open={isDeviceInfoOpen} onOpenChange={setIsDeviceInfoOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Fingerprint className="h-6 w-6 text-primary" />
                            {t('device_info')} - {viewingDeviceInfo?.name}
                        </DialogTitle>
                        <DialogDescription>
                            {t('security_forensics')}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-6 py-4">
                        {/* Network Identity */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold flex items-center gap-2 text-primary border-b pb-2">
                                <Globe className="h-4 w-4" /> {t('network_identity')}
                            </h3>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('ip_address')}</p>
                                    <p className="font-mono text-sm">{viewingDeviceInfo?.device_info?.ipInfo?.ip || t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('isp_org')}</p>
                                    <p className="text-sm truncate" title={viewingDeviceInfo?.device_info?.ipInfo?.isp}>{viewingDeviceInfo?.device_info?.ipInfo?.isp || t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('connection_type')}</p>
                                    <p className="text-sm flex items-center gap-1.5">
                                        <Wifi className="h-3.5 w-3.5" />
                                        {viewingDeviceInfo?.device_info?.connection || t('unknown')}
                                    </p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('location_ip')}</p>
                                    <p className="text-sm">
                                        {viewingDeviceInfo?.device_info?.ipInfo?.city ? (
                                            `${viewingDeviceInfo.device_info.ipInfo.city}, ${viewingDeviceInfo.device_info.ipInfo.country}`
                                        ) : t('not_available')}
                                    </p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('gps_location')}</p>
                                    <div className="flex items-center gap-2">
                                        <MapPin className="h-4 w-4 text-red-500" />
                                        {viewingDeviceInfo?.last_location?.lat ? (
                                            <a href={`https://www.google.com/maps?q=${viewingDeviceInfo.last_location.lat},${viewingDeviceInfo.last_location.lng}`} target="_blank" className="text-blue-600 hover:underline text-xs">
                                                {t('open_maps')}
                                            </a>
                                        ) : t('gps_disabled')}
                                    </div>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('timezone_label')}</p>
                                    <p className="text-sm">{viewingDeviceInfo?.device_info?.timezone || t('not_available')}</p>
                                </div>
                            </div>
                        </div>

                        {/* Hardware Details */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold flex items-center gap-2 text-primary border-b pb-2">
                                <Cpu className="h-4 w-4" /> {t('hardware_platform')}
                            </h3>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('os_platform')}</p>
                                    <p className="text-sm">{viewingDeviceInfo?.device_info?.platform || t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('cpu_cores')}</p>
                                    <p className="text-sm flex items-center gap-1">
                                        <Activity className="h-3.5 w-3.5" />
                                        {viewingDeviceInfo?.device_info?.cores || t('not_available')}
                                    </p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('ram_memory')}</p>
                                    <p className="text-sm">{viewingDeviceInfo?.device_info?.memory ? `${viewingDeviceInfo.device_info.memory} GB` : t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('battery_status')}</p>
                                    <div className="flex items-center gap-1.5 text-sm">
                                        <Battery className="h-4 w-4" />
                                        {viewingDeviceInfo?.device_info?.battery ? `${viewingDeviceInfo.device_info.battery.level}%` : t('not_available')}
                                        {viewingDeviceInfo?.device_info?.battery?.charging && <Zap className="h-3 w-3 text-amber-500" />}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Browser & Screen */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold flex items-center gap-2 text-primary border-b pb-2">
                                <Layout className="h-4 w-4" /> {t('browser_display')}
                            </h3>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                <div className="p-3 rounded-lg bg-muted/50 overflow-hidden">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('browser_vendor')}</p>
                                    <p className="text-sm">{viewingDeviceInfo?.device_info?.vendor || t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('browser_language')}</p>
                                    <div className="flex items-center gap-1.5 text-sm">
                                        <Languages className="h-3.5 w-3.5" />
                                        {viewingDeviceInfo?.device_info?.language?.toUpperCase() || t('not_available')}
                                    </div>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('screen_resolution')}</p>
                                    <p className="text-sm">
                                        {viewingDeviceInfo?.device_info?.screen ? (
                                            `${viewingDeviceInfo.device_info.screen} (@${viewingDeviceInfo.device_info.pixelRatio}x)`
                                        ) : t('not_available')}
                                    </p>
                                </div>
                            </div>
                            <div className="p-3 rounded-lg bg-muted/30">
                                <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('user_agent')}</p>
                                <p className="text-[11px] break-all font-mono opacity-80">{viewingDeviceInfo?.device_info?.userAgent}</p>
                            </div>
                        </div>

                        {/* Advanced Security Forensics */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold flex items-center gap-2 text-primary border-b pb-2">
                                <ShieldAlert className="h-4 w-4" /> {t('security_forensics')}
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="p-3 rounded-lg bg-primary/5 border border-primary/10">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1 flex items-center gap-1">
                                        <Hash className="h-3 w-3" /> {t('fingerprint_hash')}
                                    </p>
                                    <p className="font-mono text-sm font-bold text-primary tracking-widest">{viewingDeviceInfo?.device_info?.canvasHash || 'PENDING...'}</p>
                                    <p className="text-[9px] text-muted-foreground mt-1 italic">Unique hardware-based ID reconstructed from GPU/Canvas engine.</p>
                                </div>
                                <div className="p-3 rounded-lg bg-primary/5 border border-primary/10">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1 flex items-center gap-1">
                                        <MonitorPlay className="h-3 w-3" /> {t('gpu_info')}
                                    </p>
                                    <p className="text-xs font-medium truncate" title={viewingDeviceInfo?.device_info?.gpuInfo?.renderer}>
                                        {viewingDeviceInfo?.device_info?.gpuInfo?.renderer || t('not_available')}
                                    </p>
                                    <p className="text-[9px] text-muted-foreground">{viewingDeviceInfo?.device_info?.gpuInfo?.vendor}</p>
                                </div>
                            </div>
                        </div>

                        {/* Network Performance Mapping */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-bold flex items-center gap-2 text-primary border-b pb-2">
                                <Gauge className="h-4 w-4" /> {t('network_perf')}
                            </h3>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('latency')}</p>
                                    <p className="text-sm">{viewingDeviceInfo?.device_info?.rtt ? `${viewingDeviceInfo.device_info.rtt} ms` : t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('download_speed')}</p>
                                    <p className="text-sm">{viewingDeviceInfo?.device_info?.downlink ? `${viewingDeviceInfo.device_info.downlink} Mbps` : t('not_available')}</p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('audio_devs')}</p>
                                    <p className="text-sm flex items-center gap-1.5">
                                        <Mic className="h-3.5 w-3.5" />
                                        {viewingDeviceInfo?.device_info?.mediaDevices?.audio || 0}
                                    </p>
                                </div>
                                <div className="p-3 rounded-lg bg-muted/50">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold mb-1">{t('video_devs')}</p>
                                    <p className="text-sm flex items-center gap-1.5">
                                        <Video className="h-3.5 w-3.5" />
                                        {viewingDeviceInfo?.device_info?.mediaDevices?.video || 0}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button onClick={() => setIsDeviceInfoOpen(false)}>{t('cancel')}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AdminLayout>
    );
}
