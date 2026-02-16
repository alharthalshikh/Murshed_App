import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getSystemStats } from '@/lib/db';
import { getReports, Report } from '@/services/reportService';
import {
    FileSearch,
    MapPin,
    CheckCircle,
    Users,
    TrendingUp,
    ArrowLeft,
    Clock,
    AlertCircle,
    Loader2,
    Trash2,
} from 'lucide-react';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { runFullSystemMatching } from '@/services/matchingService';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { TranslationKey } from '@/i18n/translations';

interface Stats {
    totalLostReports: number;
    totalFoundReports: number;
    successfulMatches: number;
    totalUsers: number;
    matchRate: number;
}

export default function AdminDashboard() {
    const { t, resolvedLanguage } = useLanguage();
    const [isScanning, setIsScanning] = useState(false);

    // Stats Query
    const { data: stats, isLoading: statsLoading, refetch: refetchStats } = useQuery({
        queryKey: ['admin', 'stats'],
        queryFn: getSystemStats,
    });

    // Recent Reports Query
    const { data: recentReportsData, isLoading: reportsLoading, refetch: refetchReports } = useQuery({
        queryKey: ['admin', 'recent_reports'],
        queryFn: () => getReports({ limit: 5 }),
    });

    const recentReports = recentReportsData || [];
    const isLoading = statsLoading || reportsLoading;

    const handleFullScan = async () => {
        setIsScanning(true);
        toast.info(t('scan_starting_info'));

        try {
            const result = await runFullSystemMatching();
            if (result.matches > 0) {
                toast.success((t('success_scan_found') as string)
                    .replace('{count}', result.matches.toString())
                    .replace('{total}', result.processed.toString()));
                // Update data
                refetchStats();
                refetchReports();
            } else {
                toast.info((t('info_scan_no_new') as string)
                    .replace('{total}', result.processed.toString()));
            }
        } catch (error) {
            console.error(error);
            toast.error(t('err_scan_failed'));
        } finally {
            setIsScanning(false);
        }
    };

    const getStatusBadge = (status: string) => {
        const variants: Record<string, 'default' | 'destructive' | 'secondary' | 'warning'> = {
            pending: 'warning',
            processing: 'secondary',
            matched: 'default', // Using default since 'success' variant might not exist on Badge or requires custom CSS
            contacted: 'default',
            delivered: 'default',
            closed: 'destructive',
        };
        const label = t(`stat_${status}` as TranslationKey) || status;
        const variant = variants[status] || 'default';
        return <Badge variant={variant}>{label}</Badge>;
    };


    return (
        <AdminLayout>
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h1 className="text-3xl font-bold text-foreground">{t('admin_dashboard_title')}</h1>
                    <p className="text-muted-foreground mt-1">{t('admin_dashboard_subtitle')}</p>
                </div>
                <Button
                    variant="outline"
                    onClick={handleFullScan}
                    disabled={isScanning}
                    className="gap-2 border-primary/20 hover:bg-primary/5"
                >
                    {isScanning ? (
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                        <CheckCircle className="h-4 w-4 text-primary" />
                    )}
                    {isScanning ? t('scanning_status') : t('full_scan_btn')}
                </Button>
            </div>

            {/* Stats Grid */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-8">
                <Card className="bg-gradient-to-br from-red-500/10 to-red-600/5 border-red-200/50">
                    <CardContent className="p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">{t('lost_reports')}</p>
                                <div className="text-3xl font-bold text-foreground mt-1">
                                    {isLoading ? <Skeleton className="h-8 w-24 my-1" /> : (stats?.totalLostReports.toLocaleString('en-US') || 0)}
                                </div>
                            </div>
                            <div className="h-14 w-14 rounded-2xl bg-red-500/20 flex items-center justify-center">
                                <FileSearch className="h-7 w-7 text-red-600" />
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-gradient-to-br from-green-500/10 to-green-600/5 border-green-200/50">
                    <CardContent className="p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">{t('found_reports')}</p>
                                <div className="text-3xl font-bold text-foreground mt-1">
                                    {isLoading ? <Skeleton className="h-8 w-24 my-1" /> : (stats?.totalFoundReports.toLocaleString('en-US') || 0)}
                                </div>
                            </div>
                            <div className="h-14 w-14 rounded-2xl bg-green-500/20 flex items-center justify-center">
                                <MapPin className="h-7 w-7 text-green-600" />
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-gradient-to-br from-blue-500/10 to-blue-600/5 border-blue-200/50">
                    <CardContent className="p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">{t('successful_matches')}</p>
                                <div className="text-3xl font-bold text-foreground mt-1">
                                    {isLoading ? <Skeleton className="h-8 w-24 my-1" /> : (stats?.successfulMatches.toLocaleString('en-US') || 0)}
                                </div>
                            </div>
                            <div className="h-14 w-14 rounded-2xl bg-blue-500/20 flex items-center justify-center">
                                <CheckCircle className="h-7 w-7 text-blue-600" />
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-gradient-to-br from-purple-500/10 to-purple-600/5 border-purple-200/50">
                    <CardContent className="p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-muted-foreground">{t('total_users')}</p>
                                <div className="text-3xl font-bold text-foreground mt-1">
                                    {isLoading ? <Skeleton className="h-8 w-24 my-1" /> : (stats?.totalUsers.toLocaleString('en-US') || 0)}
                                </div>
                            </div>
                            <div className="h-14 w-14 rounded-2xl bg-purple-500/20 flex items-center justify-center">
                                <Users className="h-7 w-7 text-purple-600" />
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Match Rate Card */}
            <Card className="mb-8">
                <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-sm font-medium text-muted-foreground">{t('match_rate_label')}</p>
                            <div className="text-4xl font-bold text-primary mt-2">
                                {stats?.matchRate.toLocaleString('en-US') || 0}%
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">
                                {t('from_total_lost')}
                            </p>
                        </div>
                        <div className="h-20 w-20 rounded-full gradient-primary flex items-center justify-center">
                            <TrendingUp className="h-10 w-10 text-primary-foreground" />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Recent Reports */}
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                        <Clock className="h-5 w-5 text-primary" />
                        {t('recent_reports_title')}
                    </CardTitle>
                    <Link to="/admin/reports">
                        <Button variant="ghost" size="sm" className="gap-2">
                            {t('view_all_btn')}
                            <ArrowLeft className={cn("h-4 w-4", resolvedLanguage === 'ar' ? "" : "rotate-180")} />
                        </Button>
                    </Link>
                </CardHeader>
                <CardContent>
                    {recentReports.length === 0 ? (
                        <div className="text-center py-10 text-muted-foreground">
                            <AlertCircle className="h-10 w-10 mx-auto mb-3 opacity-50" />
                            <p>{t('no_reports_yet')}</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {recentReports.map((report) => (
                                <div
                                    key={report.id}
                                    className="flex items-center justify-between p-4 rounded-xl bg-muted/50 hover:bg-muted transition-colors"
                                >
                                    <div className="flex items-center gap-4">
                                        <div className={`h-12 w-12 rounded-xl flex items-center justify-center ${report.type === 'lost' ? 'bg-red-500/20' : 'bg-green-500/20'
                                            }`}>
                                            {report.type === 'lost' ? (
                                                <FileSearch className="h-6 w-6 text-red-600" />
                                            ) : (
                                                <MapPin className="h-6 w-6 text-green-600" />
                                            )}
                                        </div>
                                        <div>
                                            <p className="font-medium">{report.title}</p>
                                            <p className="text-sm text-muted-foreground">
                                                {report.user_name || t('unknown_user')} • {new Date(report.created_at).toLocaleDateString(resolvedLanguage === 'ar' ? 'ar-SA' : 'en-US')}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        {getStatusBadge(report.status)}
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <Link to={`/reports/${report.id}`}>
                                                    <Button variant="ghost" size="sm">
                                                        {t('view_details_btn')}
                                                    </Button>
                                                </Link>
                                            </TooltipTrigger>
                                            <TooltipContent>
                                                <p>{t('view_report_details_tooltip')}</p>
                                            </TooltipContent>
                                        </Tooltip>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* حالة تعلم الذكاء الاصطناعي */}
            <div className="mt-8">
                <LearningMonitor />
            </div>

            {/* قسم إدارة التطابقات المؤكدة - للمدير */}
            <div className="mt-12 overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-xl shadow-primary/5">
                <div className="bg-primary/5 p-4 border-b border-primary/10">
                    <h3 className="flex items-center gap-2 text-lg font-bold text-primary">
                        <TrendingUp className="h-5 w-5" />
                        {t('admin_manage_confirmed_matches')}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                        {t('admin_manage_confirmed_desc')}
                    </p>
                </div>
                <div className="p-4">
                    <DebugMatchesList />
                </div>
            </div>
        </AdminLayout>
    );
}


function LearningMonitor() {
    const { t } = useLanguage();
    const { data: weights, refetch } = useQuery({
        queryKey: ['ai_weights'],
        queryFn: async () => {
            const { getLiveWeights } = await import('@/services/matchingService');
            return getLiveWeights();
        },
        staleTime: 0 // Always fresh
    });

    const handleReset = async () => {
        if (!confirm(t('admin_reset_confirm'))) return;
        const { resetMatchingWeights } = await import('@/services/matchingService');
        const success = await resetMatchingWeights();
        if (success) {
            toast.success(t('admin_reset_success'));
            refetch();
        }
    };

    if (!weights) return <Skeleton className="h-48 w-full rounded-2xl" />;

    const items = [
        { label: t('admin_weight_image'), value: weights.IMAGE_WEIGHT, icon: TrendingUp, color: 'bg-blue-500' },
        { label: t('admin_weight_text'), value: weights.TEXT_WEIGHT, icon: FileSearch, color: 'bg-purple-500' },
        { label: t('admin_weight_location'), value: weights.LOCATION_WEIGHT, icon: MapPin, color: 'bg-green-500' },
        { label: t('admin_weight_time'), value: weights.TIME_WEIGHT, icon: Clock, color: 'bg-orange-500' },
    ];

    return (
        <Card className="border-primary/10 bg-gradient-to-br from-card to-primary/[0.02]">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-7">
                <div className="space-y-1">
                    <CardTitle className="text-xl font-bold flex items-center gap-2">
                        <TrendingUp className="h-5 w-5 text-primary" />
                        {t('admin_learning_monitor')}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                        {t('admin_current_weights')}
                    </p>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={handleReset}
                    className="h-8 text-[10px] border-primary/20 hover:bg-primary/5"
                >
                    <Clock className="h-3 w-3 mr-1 opacity-50" />
                    {t('admin_reset_learning')}
                </Button>
            </CardHeader>
            <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {items.map((item) => (
                        <div key={item.label} className="space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <div className={cn("p-1.5 rounded-lg text-white", item.color)}>
                                        <item.icon className="h-4 w-4" />
                                    </div>
                                    <span className="text-sm font-semibold">{item.label}</span>
                                </div>
                                <span className="text-sm font-bold text-primary">
                                    {(item.value * 100).toFixed(1)}%
                                </span>
                            </div>
                            <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                                <div
                                    className={cn("h-full transition-all duration-1000 ease-out", item.color)}
                                    style={{ width: `${item.value * 100}%` }}
                                />
                            </div>
                        </div>
                    ))}
                </div>

                <div className="mt-8 p-3 bg-primary/5 rounded-xl border border-primary/10">
                    <div className="flex gap-2 items-start text-[11px] text-primary/80 leading-relaxed">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <p>
                            <strong>{t('admin_monitor_help_title')}</strong> {t('admin_monitor_help_desc')}
                        </p>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

function DebugMatchesList() {
    const { t, resolvedLanguage } = useLanguage();
    const { data: matches, refetch } = useQuery({
        queryKey: ['debug_matches'],
        queryFn: async () => {
            const { getConfirmedMatchesDebug } = await import('@/services/matchingService');
            return getConfirmedMatchesDebug();
        }
    });

    const handleDelete = async (matchId: string) => {
        if (!confirm(t('admin_debug_confirm_cancel'))) return;

        try {
            const { deleteMatchAndRematch } = await import('@/services/matchingService');
            const success = await deleteMatchAndRematch(matchId);
            if (success) {
                toast.success(t('admin_debug_cancel_success'));
                refetch();
                setTimeout(() => window.location.reload(), 1000);
            } else {
                toast.error(t('match_generic_err'));
            }
        } catch (error) {
            toast.error(t('err_connection'));
        }
    };

    if (!matches) return (
        <div className="flex flex-col items-center justify-center py-12 gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm animate-pulse">{t('admin_debug_loading')}</p>
        </div>
    );

    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm text-right border-collapse">
                <thead>
                    <tr className="border-b bg-muted/30">
                        <th className="p-3 text-start font-bold text-foreground">{t('admin_debug_matches_cols')}</th>
                        <th className="p-3 text-center font-bold text-foreground">{t('admin_debug_score')}</th>
                        <th className="p-3 text-center font-bold text-foreground">{t('admin_debug_date')}</th>
                        <th className="p-3 text-center font-bold text-foreground">{t('admin_debug_actions')}</th>
                    </tr>
                </thead>
                <tbody>
                    {matches.map((m: any) => (
                        <tr key={m.id} className="border-b hover:bg-muted/10 transition-colors">
                            <td className="p-4">
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2">
                                        <div className="h-2 w-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]" />
                                        <span className="font-semibold text-foreground text-sm uppercase">{m.lost_title}</span>
                                        <Badge variant="outline" className="text-[10px] py-0 border-red-200 text-red-600 bg-red-50">{t('stat_lost')}</Badge>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="h-2 w-2 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]" />
                                        <span className="font-semibold text-foreground text-sm uppercase">{m.found_title}</span>
                                        <Badge variant="outline" className="text-[10px] py-0 border-green-200 text-green-600 bg-green-50">{t('stat_found')}</Badge>
                                    </div>
                                    <div className="text-[10px] text-muted-foreground font-mono mt-1 opacity-50">
                                        #ID: {m.id}
                                    </div>
                                </div>
                            </td>
                            <td className="p-4 text-center">
                                <div className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-primary/10 border border-primary/20 text-primary font-bold">
                                    {(m.final_score * 100).toFixed(0)}%
                                </div>
                            </td>
                            <td className="p-4 text-center text-xs text-muted-foreground">
                                {new Date(m.created_at).toLocaleDateString(resolvedLanguage === 'ar' ? 'ar-YE' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </td>
                            <td className="p-4 text-center">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleDelete(m.id)}
                                    className="h-8 px-3 text-xs gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:border-destructive transition-all active:scale-95"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    {t('admin_debug_cancel_rematch')}
                                </Button>
                            </td>
                        </tr>
                    ))}
                    {matches.length === 0 && (
                        <tr>
                            <td colSpan={4} className="p-12 text-center">
                                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                                    <CheckCircle className="h-10 w-10 opacity-20" />
                                    <p className="text-sm">{t('admin_debug_no_confirmed')}</p>
                                </div>
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}
