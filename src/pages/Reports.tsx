import { useState, useMemo, useEffect } from 'react';
import { useInfiniteQuery, useIsMutating } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { Layout } from '@/components/layout/Layout';
import { ReportsList } from '@/components/reports/ReportsList';
import { getReports, Report } from '@/services/reportService';
import {
  Loader2,
  AlertCircle,
  Plus,
  ChevronDown,
  Search,
  Filter
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useLanguage } from '@/context/LanguageContext';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { TranslationKey } from '@/i18n/translations';

const Reports = () => {
  const { t, resolvedLanguage } = useLanguage();
  const { user, isLoading: authLoading } = useAuth();
  const isMutating = useIsMutating();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const LIMIT = 10;

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['reports', 'infinite', typeFilter, searchQuery],
    queryFn: ({ pageParam = 0 }) => getReports({
      limit: LIMIT,
      offset: pageParam,
      type: typeFilter === 'all' ? undefined : (typeFilter as 'lost' | 'found'),
      search: searchQuery || undefined
    }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      return lastPage.length === LIMIT ? allPages.length * LIMIT : undefined;
    },
    enabled: !authLoading,
    staleTime: 1000 * 60 * 5, // 5 minutes
    refetchOnWindowFocus: false, // Don't refetch on window focus
  });

  const reports = useMemo(() => {
    return data?.pages.flat() || [];
  }, [data]);

  const error = isError ? t('err_loading_reports') : null;

  useEffect(() => {
    // Stop if there is an error or the window is not active to save DB connections
    if (isError || document.visibilityState !== 'visible') return;

    const itemsCount = reports.length;
    const isReadyForMore = hasNextPage && !isFetchingNextPage;

    // Auto-fetch until safe limit is reached (e.g., 200 items)
    if (isReadyForMore && itemsCount > 0 && itemsCount < 200) {
      const timer = setTimeout(() => {
        fetchNextPage();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, reports.length, isError]);

  return (
    <Layout>
      {authLoading || (isLoading && !data) ? (
        <>
          <div className="flex items-center justify-between mb-6">
            <div className="space-y-2">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-4 w-64" />
            </div>
            <Skeleton className="h-10 w-32" />
          </div>

          {/* Filters Skeleton */}
          <Card className="shadow-md border-0 mb-6">
            <CardContent className="p-4">
              <div className="flex flex-col md:flex-row gap-4">
                <Skeleton className="flex-1 h-10" />
                <Skeleton className="w-full md:w-[150px] h-10" />
                <Skeleton className="w-full md:w-[150px] h-10" />
              </div>
            </CardContent>
          </Card>

          {/* Reports Grid Skeleton */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Card key={i} className="overflow-hidden shadow-lg border-0">
                <CardContent className="p-0">
                  <Skeleton className="aspect-video w-full" />
                  <div className="p-4 space-y-3">
                    <div className="space-y-2">
                      <Skeleton className="h-6 w-3/4" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-2/3" />
                    </div>
                    <div className="flex gap-2">
                      <Skeleton className="h-5 w-16 rounded-full" />
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-3xl font-bold text-foreground">{t('reports_title')}</h1>
              <p className="text-muted-foreground mt-2">
                {t('reports_subtitle')}
              </p>
            </div>
          </div>

          {error ? (
            <div className="text-center py-20">
              <AlertCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
              <h3 className="text-xl font-semibold mb-2">{t('error_occurred')}</h3>
              <p className="text-muted-foreground">{error}</p>
              <Button variant="outline" className="mt-4" onClick={() => refetch()}>
                {t('retry_btn')}
              </Button>
            </div>
          ) : reports.length === 0 && !isLoading ? (
            <div className="text-center py-20">
              <AlertCircle className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-xl font-semibold mb-2">{t('no_reports')}</h3>
              <p className="text-muted-foreground mb-4">{t('no_reports_desc')}</p>
              <Link to="/new-report">
                <Button variant="hero">
                  <Plus className="h-4 w-4" />
                  {t('first_report_btn')}
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-8">
              <ReportsList reports={reports} />

              <AnimatePresence>
                {isFetchingNextPage && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="flex flex-col items-center justify-center py-10 gap-3"
                  >
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground animate-pulse">
                      {t('loading_more_reports')}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {hasNextPage && !isFetchingNextPage && reports.length >= 200 && (
                <div className="flex justify-center pb-10">
                  <Button
                    variant="ghost"
                    className="text-muted-foreground hover:text-primary transition-colors"
                    onClick={() => fetchNextPage()}
                  >
                    {t('load_more')}
                  </Button>
                </div>
              )}

              {!hasNextPage && reports.length > 0 && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-center text-muted-foreground pb-10"
                >
                  {t('no_more_reports')}
                </motion.p>
              )}
            </div>
          )}
        </>
      )
      }
    </Layout >
  );
};

export default Reports;
