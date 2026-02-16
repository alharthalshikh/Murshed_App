import { motion } from 'framer-motion';
import {
  FileText,
  Brain,
  Bell,
  CheckCircle,
  Search,
  Shield,
  Users,
  Zap,
  Plus,
  LayoutDashboard
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

export function HowItWorks() {
  const { t, resolvedLanguage } = useLanguage();
  const isRTL = resolvedLanguage === 'ar';

  const steps = [
    {
      icon: FileText,
      title: "step_1_title",
      description: "step_1_desc",
      color: "text-cyan-600 dark:text-cyan-400",
      bgColor: "bg-cyan-100 dark:bg-cyan-900/20",
      borderColor: "border-cyan-200 dark:border-cyan-800",
      number: "1"
    },
    {
      icon: Brain,
      title: "step_2_title",
      description: "step_2_desc",
      color: "text-orange-600 dark:text-orange-400",
      bgColor: "bg-orange-100 dark:bg-orange-900/20",
      borderColor: "border-orange-200 dark:border-orange-800",
      number: "2"
    },
    {
      icon: Bell,
      title: "step_3_title",
      description: "step_3_desc",
      color: "text-emerald-600 dark:text-emerald-400",
      bgColor: "bg-emerald-100 dark:bg-emerald-900/20",
      borderColor: "border-emerald-200 dark:border-emerald-800",
      number: "3"
    },
    {
      icon: CheckCircle,
      title: "step_4_title",
      description: "step_4_desc",
      color: "text-blue-600 dark:text-blue-400",
      bgColor: "bg-blue-100 dark:bg-blue-900/20",
      borderColor: "border-blue-200 dark:border-blue-800",
      number: "4"
    }
  ];

  const features = [
    {
      icon: Search,
      title: "feature_smart_search_title",
      desc: "feature_smart_search_desc",
      color: "text-blue-600 dark:text-blue-400",
      bgColor: "bg-blue-100 dark:bg-blue-900/20"
    },
    {
      icon: Shield,
      title: "feature_security_title",
      desc: "feature_security_desc",
      color: "text-cyan-600 dark:text-cyan-400",
      bgColor: "bg-cyan-100 dark:bg-cyan-900/20"
    },
    {
      icon: Users,
      title: "feature_community_title",
      desc: "feature_community_desc",
      color: "text-orange-600 dark:text-orange-400",
      bgColor: "bg-orange-100 dark:bg-orange-900/20"
    },
    {
      icon: Zap,
      title: "feature_speed_title",
      desc: "feature_speed_desc",
      color: "text-emerald-600 dark:text-emerald-400",
      bgColor: "bg-emerald-100 dark:bg-emerald-900/20"
    }
  ];

  return (
    <div className="min-h-screen bg-background text-foreground relative overflow-hidden">
      <div className="container px-4 py-16 relative z-10 space-y-32">
        {/* Header Section */}
        <div className="text-center space-y-6 max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium border border-primary/20"
          >
            <Zap className="h-4 w-4" />
            <span>{t('how_it_works_guide_badge')}</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-4xl md:text-5xl font-extrabold tracking-tight text-foreground"
          >
            {t('how_it_works')}
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-lg text-muted-foreground leading-relaxed"
          >
            {t('how_it_works_desc')}
          </motion.p>
        </div>

        {/* Timeline Section */}
        <div className="relative max-w-5xl mx-auto">
          {/* Vertical Line - Centered */}

          <div className="absolute left-[20px] rtl:left-auto rtl:right-[20px] md:left-1/2 md:rtl:left-1/2 md:rtl:right-auto top-0 bottom-0 w-px bg-border md:-translate-x-1/2" />

          <div className="space-y-16">
            {steps.map((step, index) => {
              const Icon = step.icon;
              // In RTL, flex-row-reverse behaves opposite, so invert the pattern
              const isEndSide = isRTL ? (index % 2 !== 0) : (index % 2 === 0);

              return (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-100px" }}
                  transition={{ duration: 0.5, delay: index * 0.1 }}
                  className={cn(
                    "relative flex flex-col md:flex-row items-center",
                    isEndSide ? "md:flex-row-reverse" : ""
                  )}
                >
                  {/* Content Side */}
                  <div className={cn(
                    "w-full md:w-1/2 py-4",
                    // Mobile: add more padding on circle side
                    "ps-[104px] pe-4",
                    // Desktop: flip padding based on side with more spacing
                    isEndSide ? "md:pe-[104px] md:ps-10 text-center md:text-start" : "md:ps-[104px] md:pe-10 text-center md:text-end"
                  )}>
                    <div className={cn(
                      "flex flex-col gap-3",
                      isEndSide ? "items-center md:items-start" : "items-center md:items-end"
                    )}>
                      {/* Icon Box */}
                      <div className={cn(
                        "flex items-center justify-center p-3 rounded-2xl mb-2",
                        step.bgColor,
                        step.color
                      )}>
                        <Icon className="h-6 w-6" />
                      </div>

                      <h3 className="text-xl font-bold text-foreground">{t(step.title as any)}</h3>
                      <p className="text-muted-foreground leading-relaxed max-w-sm">
                        {t(step.description as any)}
                      </p>
                    </div>
                  </div>

                  {/* Center Circle */}
                  <div className="absolute left-[20px] rtl:left-auto rtl:right-[20px] md:left-1/2 md:rtl:left-1/2 md:rtl:right-auto md:-translate-x-1/2 flex items-center justify-center h-full pointer-events-none">
                    <div className={cn(
                      "w-12 h-12 rounded-full bg-background border-4 z-10 flex items-center justify-center font-bold text-lg shadow-sm relative transition-transform hover:scale-110",
                      step.borderColor,
                      step.color
                    )}>
                      {step.number}
                    </div>
                  </div>

                  {/* Empty Side for balance */}
                  <div className="hidden md:block w-1/2" />
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* Features Section */}
        <div className="space-y-12">
          {/* ... existing features code ... */}
          <div className="text-center space-y-4">
            <h2 className="text-3xl font-bold tracking-tight">{t('why_choose_murshed')}</h2>
            <p className="text-muted-foreground">{t('why_choose_desc')}</p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.1 }}
                >
                  <Card className="h-full border-border/50 shadow-sm hover:shadow-md hover:border-primary/50 transition-all duration-300 bg-card">
                    <CardContent className="p-6 text-center space-y-4">
                      <div className={cn(
                        "w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-4 transition-transform hover:scale-110",
                        feature.bgColor,
                        feature.color
                      )}>
                        <Icon className="h-7 w-7" />
                      </div>
                      <h3 className="text-lg font-bold text-foreground">{t(feature.title as any)}</h3>
                      <p className="text-sm text-muted-foreground">{t(feature.desc as any)}</p>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* CTA Section */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          className="relative rounded-3xl overflow-hidden bg-primary/5 border border-primary/10 p-8 md:p-12 text-center"
        >
          <div className="relative z-10 space-y-8">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground">{t('cta_start_journey')}</h2>
            <div className="flex flex-col sm:flex-row justify-center gap-4">
              <Link to="/new-report">
                <Button size="lg" className="w-full sm:w-auto h-12 px-8 text-lg shadow-lg shadow-primary/20">
                  <Plus className="mr-2 h-5 w-5" />
                  {t('nav_new_report')}
                </Button>
              </Link>
              <Link to="/reports">
                <Button size="lg" variant="outline" className="w-full sm:w-auto h-12 px-8 text-lg border-primary/20 hover:bg-primary/5" >
                  <LayoutDashboard className="mr-2 h-5 w-5" />
                  {t('nav_reports')}
                </Button>
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
