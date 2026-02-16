import { useState, useEffect, useRef } from 'react';
import { Layout } from '@/components/layout/Layout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getContactInfo, ContactInfo, getActiveContacts, getActiveContactsCount } from '@/services/contactService';
import { Contact } from '@/types/contact';
import { Loader2, Phone, Facebook, Instagram, Youtube, MessagesSquare, X, Mail, MessageCircle, Ghost, ChevronDown } from 'lucide-react';
import { Dialog, DialogContent, DialogTrigger, DialogClose } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';

export const BATCH_SIZE = 2;

const SocialButton = ({ href, icon: Icon, label, colorClass, isLoading }: { href?: string, icon: any, label: string, colorClass: string, isLoading?: boolean }) => {
    if (isLoading) return <Skeleton className="w-full h-14 rounded-2xl" />;
    if (!href) return null;
    return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="w-full block transform hover:-translate-y-1 transition-all duration-300">
            <Button className={`w-full gap-3 h-14 text-lg font-medium rounded-2xl ${colorClass}`} size="lg">
                <Icon className="h-6 w-6" />
                {label}
            </Button>
        </a>
    );
};

const WhatsAppButton = ({ number, label, isLoading }: { number?: string, label: string, isLoading?: boolean }) => {
    if (isLoading) return <Skeleton className="w-full h-14 rounded-2xl" />;
    if (!number) return null;
    const href = `https://wa.me/${number.replace(/\D/g, '')}`;
    return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="w-full block transform hover:-translate-y-1 transition-all duration-300">
            <Button className="w-full gap-3 h-14 text-lg font-medium rounded-2xl bg-gradient-to-r from-green-500 to-emerald-600 hover:to-emerald-700 text-white shadow-lg shadow-green-500/30 hover:shadow-green-500/50 border-0" size="lg">
                <Phone className="h-6 w-6" />
                {label}
            </Button>
        </a>
    );
};

// Contact Card Component with animation
const ContactCard = ({ contact, index, t }: { contact: Contact, index: number, t: any }) => (
    <motion.div
        layout
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{
            type: "spring",
            stiffness: 100,
            damping: 20,
            delay: (index % 2) * 0.15,
        }}
    >
        <Card className="hover:shadow-xl transition-all duration-300 overflow-hidden border-2 border-transparent hover:border-primary/10 h-full">
            <CardContent className="p-6">
                <div className="flex items-center gap-6">
                    {/* Avatar */}
                    <div className="h-20 w-20 rounded-full overflow-hidden border-2 border-primary/20 bg-muted shrink-0 shadow-md">
                        {contact.avatar_url ? (
                            <img src={contact.avatar_url} alt={contact.full_name} className="h-full w-full object-cover" />
                        ) : (
                            <div className="h-full w-full flex items-center justify-center bg-primary/10 text-primary/40 font-bold text-2xl">
                                {contact.full_name.charAt(0)}
                            </div>
                        )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0 space-y-2 text-right">
                        <h3 className="font-bold text-xl leading-tight text-foreground">{contact.full_name}</h3>
                        {contact.note && (
                            <p className="text-sm text-muted-foreground">{contact.note}</p>
                        )}

                        {/* Social Links for Team Member */}
                        <div className="flex justify-start gap-2 pt-1">
                            {contact.facebook_url && (
                                <a href={contact.facebook_url} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors">
                                    <Facebook className="h-4 w-4" />
                                </a>
                            )}
                            {contact.instagram_url && (
                                <a href={contact.instagram_url} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded-lg bg-pink-50 text-pink-600 hover:bg-pink-100 transition-colors">
                                    <Instagram className="h-4 w-4" />
                                </a>
                            )}
                            {contact.youtube_url && (
                                <a href={contact.youtube_url} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors">
                                    <Youtube className="h-4 w-4" />
                                </a>
                            )}
                        </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex flex-col gap-3 shrink-0">
                        <a href={`tel:${contact.phone}`} className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-green-100 text-green-600 hover:bg-green-200 shadow-sm transition-all active:scale-95">
                            <Phone className="h-6 w-6" />
                        </a>
                        {contact.email && (
                            <a href={`mailto:${contact.email}`} className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-blue-100 text-blue-600 hover:bg-blue-200 shadow-sm transition-all active:scale-95">
                                <Mail className="h-6 w-6" />
                            </a>
                        )}
                    </div>
                </div>
            </CardContent>
            {contact.phone && (
                <div className="grid grid-cols-1 divide-x divide-muted border-t border-muted">
                    <a
                        href={`https://wa.me/${contact.phone.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-4 px-6 bg-primary/5 text-center text-sm font-bold text-primary hover:bg-primary/10 transition-colors"
                    >
                        <span className="flex items-center justify-center gap-2">
                            <MessageCircle className="h-5 w-5" />
                            {t('message_whatsapp') || "Message on WhatsApp"}
                        </span>
                    </a>
                </div>
            )}
        </Card>
    </motion.div>
);

export default function ContactPage() {
    const { t, resolvedLanguage } = useLanguage();
    const [isInfoLoading, setIsInfoLoading] = useState(true);
    const [isContactsLoading, setIsContactsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [info, setInfo] = useState<ContactInfo>({});
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [totalContacts, setTotalContacts] = useState(0);
    const [isImageOpen, setIsImageOpen] = useState(false);
    const loadedBatchRef = useRef(0);

    useEffect(() => {
        // Load Admin Info first
        const loadAdminInfo = async () => {
            try {
                const contactInfo = await getContactInfo();
                setInfo(contactInfo);
            } finally {
                setIsInfoLoading(false);
            }
        };

        // Load initial batch of Team Contacts
        const loadInitialTeam = async () => {
            try {
                const [activeContacts, count] = await Promise.all([
                    getActiveContacts(BATCH_SIZE, 0),
                    getActiveContactsCount()
                ]);
                setContacts(activeContacts);
                setTotalContacts(count);
                loadedBatchRef.current = 1;
            } finally {
                setIsContactsLoading(false);
            }
        };

        loadAdminInfo();
        loadInitialTeam();
    }, []);

    const loadMoreContacts = async () => {
        if (isLoadingMore || contacts.length >= totalContacts) return;

        setIsLoadingMore(true);
        try {
            const offset = loadedBatchRef.current * BATCH_SIZE;
            const moreContacts = await getActiveContacts(BATCH_SIZE, offset);
            if (moreContacts.length > 0) {
                setContacts(prev => [...prev, ...moreContacts]);
                loadedBatchRef.current += 1;
            }
        } finally {
            setIsLoadingMore(false);
        }
    };

    // Auto-fetch remainder until finished (as previously agreed: 2 by 2)
    useEffect(() => {
        if (!isContactsLoading && contacts.length < totalContacts && !isLoadingMore && contacts.length > 0) {
            const timer = setTimeout(() => {
                loadMoreContacts();
            }, 600);
            return () => clearTimeout(timer);
        }
    }, [isContactsLoading, contacts.length, totalContacts, isLoadingMore]);

    const hasMoreContacts = contacts.length < totalContacts;


    return (
        <Layout>
            <div className="container max-w-4xl mx-auto py-8 px-4 mb-20">
                {/* --- Static Texts: Load Immediately --- */}
                <div className="text-center mb-8">
                    <motion.h1
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-3xl font-bold mb-2"
                    >
                        {t('contact_us_title')}
                    </motion.h1>
                    <motion.p
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.2 }}
                        className="text-muted-foreground"
                    >
                        {t('contact_us_desc')}
                    </motion.p>
                </div>

                {/* --- Communication Officer Section --- */}
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.3 }}
                    className="flex flex-col items-center gap-6 mb-16"
                >
                    <Dialog open={isImageOpen} onOpenChange={setIsImageOpen}>
                        <DialogTrigger asChild>
                            <div className="h-48 w-48 rounded-full border-4 border-white shadow-lg overflow-hidden bg-gray-100 cursor-pointer transform hover:scale-105 transition-all duration-300 group relative">
                                {isInfoLoading ? (
                                    <Skeleton className="h-full w-full" />
                                ) : info.admin_avatar ? (
                                    <>
                                        <img src={info.admin_avatar} alt="Admin" className="h-full w-full object-cover" />
                                        <div className="absolute inset-0 bg-black/10 group-hover:bg-black/20 transition-colors" />
                                    </>
                                ) : (
                                    <div className="h-full w-full flex items-center justify-center bg-primary/10 text-primary font-bold text-3xl">
                                        {t('nav_contact').charAt(0)}
                                    </div>
                                )}
                            </div>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-md p-0 overflow-hidden bg-transparent border-0 shadow-none">
                            <div className="relative">
                                <DialogClose className="absolute right-4 top-4 z-50 rounded-full bg-black/50 p-2 text-white hover:bg-black/70 transition-colors">
                                    <X className="h-6 w-6" />
                                </DialogClose>
                                {info.admin_avatar && (
                                    <img
                                        src={info.admin_avatar}
                                        alt="Admin Full"
                                        className="w-full h-auto max-h-[80vh] object-contain rounded-lg"
                                    />
                                )}
                            </div>
                        </DialogContent>
                    </Dialog>

                    {isInfoLoading ? (
                        <div className="text-center mb-8 -mt-6">
                            <Skeleton className="h-6 w-32 mb-1 mx-auto" />
                            <Skeleton className="h-4 w-24 mx-auto" />
                        </div>
                    ) : info.admin_name && (
                        <div className="text-center mb-8 -mt-6">
                            <h2 className="text-xl font-semibold">{info.admin_name}</h2>
                            <p className="text-sm text-muted-foreground">{t('contact_manager')}</p>
                        </div>
                    )}

                    <Card className="w-full max-w-lg border-t-8 border-t-primary shadow-2xl rounded-3xl overflow-hidden transform hover:scale-[1.02] transition-all duration-300">
                        <CardContent className="p-8 space-y-6">
                            <WhatsAppButton number={info.whatsapp_number} label={t('contact_wa_label')} isLoading={isInfoLoading} />

                            <SocialButton
                                href={info.whatsapp_group_url}
                                icon={MessagesSquare}
                                label={t('join_wa_group')}
                                colorClass="bg-teal-600 hover:bg-teal-700 text-white shadow-lg shadow-teal-600/20 hover:shadow-teal-600/40"
                                isLoading={isInfoLoading}
                            />

                            <SocialButton
                                href={info.facebook_url}
                                icon={Facebook}
                                label={t('follow_facebook')}
                                colorClass="bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20 hover:shadow-blue-600/40"
                                isLoading={isInfoLoading}
                            />

                            <SocialButton
                                href={info.instagram_url}
                                icon={Instagram}
                                label={t('follow_instagram')}
                                colorClass="bg-pink-600 hover:bg-pink-700 text-white shadow-lg shadow-pink-600/20 hover:shadow-pink-600/40"
                                isLoading={isInfoLoading}
                            />

                            <SocialButton
                                href={info.youtube_url}
                                icon={Youtube}
                                label={t('subscribe_youtube')}
                                colorClass="bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/20 hover:shadow-red-600/40"
                                isLoading={isInfoLoading}
                            />

                            <SocialButton
                                href={info.snapchat_url}
                                icon={Ghost}
                                label={t('follow_snapchat') || "Snapchat"}
                                colorClass="bg-yellow-400 hover:bg-yellow-500 text-black shadow-lg shadow-yellow-400/20 hover:shadow-yellow-400/40"
                                isLoading={isInfoLoading}
                            />
                        </CardContent>
                    </Card>
                </motion.div>

                {/* --- Team Contacts Section --- */}
                <div className="space-y-8">
                    <div className="text-center">
                        <h2 className="text-2xl font-bold">{t('our_team') || 'Our Team'}</h2>
                        <p className="text-muted-foreground">{t('contact_team_desc') || "Feel free to reach out to any of our team members."}</p>
                    </div>

                    <div className="grid gap-6 sm:grid-cols-2">
                        {isContactsLoading ? (
                            // Use Skeleton boxes for team while loading
                            [1, 2].map((i) => (
                                <Card key={i} className="overflow-hidden border-2 border-transparent">
                                    <CardContent className="p-6">
                                        <div className="flex items-center gap-6">
                                            <Skeleton className="h-20 w-20 rounded-full shrink-0" />
                                            <div className="flex-1 space-y-2">
                                                <Skeleton className="h-6 w-3/4" />
                                                <Skeleton className="h-4 w-1/2" />
                                                <div className="flex gap-2">
                                                    <Skeleton className="h-8 w-8 rounded-lg" />
                                                    <Skeleton className="h-8 w-8 rounded-lg" />
                                                </div>
                                            </div>
                                            <div className="flex flex-col gap-3">
                                                <Skeleton className="h-12 w-12 rounded-2xl" />
                                                <Skeleton className="h-12 w-12 rounded-2xl" />
                                            </div>
                                        </div>
                                    </CardContent>
                                    <div className="border-t border-muted">
                                        <Skeleton className="h-14 w-full" />
                                    </div>
                                </Card>
                            ))
                        ) : (
                            <AnimatePresence>
                                {contacts.map((contact, index) => (
                                    <ContactCard key={contact.id} contact={contact} index={index} t={t} />
                                ))}
                            </AnimatePresence>
                        )}
                    </div>


                    {/* Loading More Skeletons */}
                    <AnimatePresence>
                        {isLoadingMore && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                className="grid gap-6 sm:grid-cols-2 mt-6"
                            >
                                {[1, 2].map((i) => (
                                    <Card key={`loading-${i}`} className="overflow-hidden border-2 border-transparent bg-muted/30">
                                        <CardContent className="p-6">
                                            <div className="flex items-center gap-6">
                                                <Skeleton className="h-20 w-20 rounded-full shrink-0" />
                                                <div className="flex-1 space-y-2">
                                                    <Skeleton className="h-6 w-3/4" />
                                                    <Skeleton className="h-4 w-1/2" />
                                                </div>
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </Layout>
    );
}
