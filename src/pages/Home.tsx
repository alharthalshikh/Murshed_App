import { Layout } from '@/components/layout/Layout';
import { HeroSection } from '@/components/home/HeroSection';
import { StatsCard } from '@/components/home/StatsCard';
import { HowItWorks } from '@/components/home/HowItWorks';
import { FileSearch, MapPin, CheckCircle, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getSystemStats } from '@/lib/db';
import { useLanguage } from '@/context/LanguageContext';

interface Stats {
  totalLostReports: number;
  totalFoundReports: number;
  successfulMatches: number;
  matchRate: number;
}

const Index = () => {
  const { t, resolvedLanguage } = useLanguage();
  const [stats, setStats] = useState<Stats>({
    totalLostReports: 0,
    totalFoundReports: 0,
    successfulMatches: 0,
    matchRate: 0,
  });

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const data = await getSystemStats();
      setStats(data);
    } catch (error) {
      console.error(t('stats_loading_error'), error);
    }
  };

  return (
    <Layout>
      <HeroSection />

      {/* Stats Section */}
      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-10">
        <StatsCard
          title={t('lost_reports')}
          value={stats.totalLostReports.toLocaleString('en-US')}
          icon={FileSearch}
          iconClassName="gradient-primary"
        />
        <StatsCard
          title={t('found_reports')}
          value={stats.totalFoundReports.toLocaleString('en-US')}
          icon={MapPin}
          iconClassName="gradient-secondary"
        />
        <StatsCard
          title={t('successful_matches_card')}
          value={stats.successfulMatches.toLocaleString('en-US')}
          icon={CheckCircle}
          iconClassName="bg-success"
          to="/achievements"
        />
        <StatsCard
          title={t('match_rate_card')}
          value={`${stats.matchRate.toLocaleString('en-US')}%`}
          icon={TrendingUp}
          iconClassName="bg-warning"
        />
      </section>

    </Layout>
  );
};

export default Index;

