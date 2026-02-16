
import { Layout } from '@/components/layout/Layout';
import { HowItWorks as HowItWorksComponent } from '@/components/home/HowItWorks';
import { useLanguage } from '@/context/LanguageContext';

const HowItWorks = () => {
    const { t } = useLanguage();
    return (
        <Layout>
            <HowItWorksComponent />
        </Layout>
    );
};

export default HowItWorks;
