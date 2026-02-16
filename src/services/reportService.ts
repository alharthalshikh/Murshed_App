import { sql } from '@/lib/db';
import { uploadMultipleImages } from './imageService';
import { MatchingEngine } from './matchingEngine';
import { generateImageDescriptionWithGemini } from './geminiService';

export interface Report {
    id: string;
    short_id?: number;
    user_id: string;
    type: 'lost' | 'found';
    title: string;
    description: string;
    category: string;
    color?: string;
    distinguishing_marks?: string;
    date_occurred: string;
    location_address?: string;
    location_city?: string;
    location_lat?: number;
    location_lng?: number;
    reward_amount?: number;
    reward_currency?: 'YER' | 'USD';
    status: 'pending' | 'processing' | 'matched' | 'contacted' | 'delivered' | 'closed';
    created_at: string;
    updated_at: string;
    images?: string[];
    image_descriptions?: string[];
    user_name?: string;
    user_email?: string;
    user_phone?: string;
    user_avatar?: string;
    has_confirmed_match?: boolean;
}

export interface CreateReportData {
    user_id: string;
    type: 'lost' | 'found';
    title: string;
    description: string;
    category: string;
    color?: string;
    distinguishing_marks?: string;
    date_occurred: string;
    location_address?: string;
    location_city?: string;
    location_lat?: number;
    location_lng?: number;
    reward_amount?: number;
    reward_currency?: 'YER' | 'USD';
}

export interface ReportFilters {
    type?: 'lost' | 'found';
    status?: string;
    category?: string;
    city?: string;
    userId?: string;
    search?: string;
    limit?: number;
    offset?: number;
}

export interface ReportStats {
    total: number;
    lost: number;
    found: number;
}

/**
 * إعدادات توازي لتحليل Gemini (عشان ما يعلق)
 */
const AI_PROCESSING_CONFIG = {
    CONCURRENCY: 3,         // لا ترفعها كثير
    FAIL_COOLDOWN_HOURS: 6, // لو فشل، لا تعيد المحاولة إلا بعد 6 ساعات
};

// ==================== Helpers ====================

async function mapWithConcurrency<T, R>(
    items: T[],
    concurrency: number,
    worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let idx = 0;

    const runners = new Array(Math.min(concurrency, items.length)).fill(0).map(async () => {
        while (true) {
            const current = idx++;
            if (current >= items.length) break;
            results[current] = await worker(items[current], current);
        }
    });

    await Promise.all(runners);
    return results;
}

function isDataUrl(url: string): boolean {
    return typeof url === 'string' && url.startsWith('data:');
}

/**
 * تحويل data:image/...;base64,XXXX إلى Blob بدون fetch
 */
function dataUrlToBlob(dataUrl: string): Blob {
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta.match(/data:([^;]+);base64/i);
    const mime = mimeMatch?.[1] || 'image/jpeg';

    const binary = atob(base64 || '');
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);

    return new Blob([bytes], { type: mime });
}

function isAIDescriptionFailed(desc: any): boolean {
    if (!desc) return true;
    const t = String(desc).trim();
    if (!t) return true;
    if (t === 'AI description failed') return true;
    if (t.startsWith('AI description failed')) return true;
    return false;
}

/**
 * إنشاء بلاغ جديد مع تشغيل التطابق التلقائي
 */
export async function createReport(
    data: CreateReportData,
    imageFiles?: File[]
): Promise<{ success: boolean; report?: Report; matchesFound?: number; error?: string }> {
    try {
        console.log('📝 إنشاء بلاغ جديد...');

        // ✅ Ensure explicit nulls for optional fields to avoid undefined errors in SQL
        const reports = await sql`
            INSERT INTO reports (
                user_id, type, title, description, category, color,
                distinguishing_marks, date_occurred, location_address,
                location_city, location_lat, location_lng,
                reward_amount, reward_currency
            )
            VALUES (
                ${data.user_id}, ${data.type}, ${data.title}, ${data.description},
                ${data.category}, ${data.color || null}, ${data.distinguishing_marks || null},
                ${data.date_occurred}, ${data.location_address || null},
                ${data.location_city || null}, ${data.location_lat || null}, ${data.location_lng || null},
                ${data.reward_amount || 0}, ${data.reward_currency || 'YER'}
            )
            RETURNING *
        `;

        if (!reports || reports.length === 0) {
            throw new Error("Failed to insert report, no return value.");
        }

        const report = reports[0] as Report;
        console.log('✅ تم إنشاء البلاغ:', report.id);

        // رفع الصور
        if (imageFiles && imageFiles.length > 0) {
            console.log('📷 رفع الصور بشكل متوازي (بدون تحليل AI للسرعة)...');

            const imagePromises = imageFiles.map(async (file) => {
                try {
                    const uploadResult = await uploadMultipleImages([file]);

                    if (uploadResult.success && uploadResult.urls.length > 0) {
                        const url = uploadResult.urls[0];
                        const rawResponse = uploadResult.rawResponses ? uploadResult.rawResponses[0] : null;

                        await sql`
                            INSERT INTO report_images (report_id, image_url, raw_response, description_ai)
                            VALUES (${report.id}, ${url}, ${rawResponse}, ${null})
                        `;

                        return url;
                    }
                } catch (error) {
                    console.error('Failed to process image:', file.name, error);
                }
                return null;
            });

            const uploadedUrls = (await Promise.all(imagePromises)).filter((u): u is string => !!u);
            report.images = uploadedUrls;

            console.log(`✅ تم رفع ${uploadedUrls.length} صور بنجاح`);

            // ✅ matching بعد الصور مباشرة
            MatchingEngine.run(report.id).catch(err => console.error("BG Matching (after images) Failed:", err));
        }

        const autoMatchEnabled = import.meta.env.VITE_AI_AUTO_MATCH_ON_CREATE !== 'false';

        if (autoMatchEnabled) {
            console.log('🧠 Triggering Matching Engine + AI processing...');
            MatchingEngine.run(report.id).catch(err => console.error("BG Matching Failed:", err));

            processReportImagesWithAI(report.id).catch(error => {
                console.error('❌ AI Processing Error:', error);
            });
        }

        return { success: true, report, matchesFound: 0 };
    } catch (error: any) {
        console.error('❌ خطأ في إنشاء البلاغ:', error);
        return { success: false, error: 'حدث خطأ أثناء إنشاء البلاغ: ' + (error.message || String(error)) };
    }
}

/**
 * جلب البلاغات مع الفلترة
 */
export async function getReports(filters: ReportFilters = {}): Promise<Report[]> {
    try {
        console.log('🔄 جاري جلب البلاغات من قاعدة البيانات...');

        let whereClause = sql``;
        const conditions = [];

        if (filters.userId) conditions.push(sql`r.user_id = ${filters.userId}`);
        if (filters.type) conditions.push(sql`r.type = ${filters.type}`);
        if (filters.status) conditions.push(sql`r.status = ${filters.status}`);
        if (filters.category) conditions.push(sql`r.category = ${filters.category}`);
        if (filters.city) conditions.push(sql`r.location_city = ${filters.city}`);

        if (filters.search) {
            const searchPattern = `%${filters.search}%`;
            conditions.push(sql`(r.title ILIKE ${searchPattern} OR r.description ILIKE ${searchPattern} OR r.location_city ILIKE ${searchPattern})`);
        }

        if (conditions.length > 0) {
            whereClause = sql`WHERE ${conditions.reduce((acc, curr, i) => i === 0 ? curr : sql`${acc} AND ${curr}`, sql``)}`;
        }

        const reports = await sql`
            SELECT 
                r.*, 
                u.name as user_name, 
                u.email as user_email,
                u.phone as user_phone,
                u.avatar_url as user_avatar,
                ARRAY(
                    SELECT image_url 
                    FROM report_images 
                    WHERE report_id = r.id 
                    ORDER BY created_at ASC
                ) as images
            FROM reports r
            LEFT JOIN users u ON r.user_id = u.id
            ${whereClause}
            ORDER BY r.created_at DESC
            LIMIT ${filters.limit || 5}
            OFFSET ${filters.offset || 0}
        `;

        console.log(`✅ تم جلب ${reports.length} بلاغ`);

        return reports.map(r => ({
            ...r,
            images: Array.isArray((r as any).images) ? (r as any).images : []
        })) as Report[];
    } catch (error) {
        console.error('❌ خطأ في جلب البلاغات:', error);
        // Important: throw or return empty? Returning empty allows UI to show "No reports" instead of crash.
        return [];
    }
}

/**
 * جلب بلاغ واحد بالتفصيل
 */
export async function getReportById(id: string): Promise<Report | null> {
    try {
        const reports = await sql`
            SELECT 
                r.*, u.name as user_name, u.email as user_email, u.phone as user_phone, u.avatar_url as user_avatar,
                ARRAY(
                    SELECT image_url FROM report_images WHERE report_id = ${id} ORDER BY created_at ASC
                ) as images,
                EXISTS(
                    SELECT 1 FROM ai_matches 
                    WHERE (lost_report_id = r.id OR found_report_id = r.id) 
                    AND status = 'confirmed'
                ) as has_confirmed_match
            FROM reports r
            LEFT JOIN users u ON r.user_id = u.id
            WHERE r.id = ${id}
        `;

        if (!reports || reports.length === 0) return null;

        const report = reports[0] as Report;
        report.images = Array.isArray(report.images) ? report.images : [];

        const imageMetadata = await sql`
            SELECT description_ai FROM report_images WHERE report_id = ${id} ORDER BY created_at ASC
        `;

        report.image_descriptions = imageMetadata
            .map((img: { description_ai: string }) => img.description_ai)
            .filter(Boolean);

        return report;
    } catch (error) {
        console.error('خطأ في جلب البلاغ:', error);
        return null;
    }
}

/**
 * تحديث حالة البلاغ
 */
export async function updateReportStatus(id: string, status: string): Promise<boolean> {
    try {
        const report = await getReportById(id);
        if (!report) return false;

        await sql`UPDATE reports SET status = ${status}, updated_at = NOW() WHERE id = ${id}`;

        if (status === 'delivered') {
            // ✅ Only update the paired report if there is an ALREADY confirmed match
            // This prevents accidental confirmation of multiple pending matches
            await sql`
                UPDATE reports 
                SET status = 'delivered', updated_at = NOW()
                WHERE id IN (
                    SELECT CASE 
                        WHEN lost_report_id = ${id} THEN found_report_id 
                        ELSE lost_report_id 
                    END
                    FROM ai_matches 
                    WHERE (lost_report_id = ${id} OR found_report_id = ${id})
                    AND status = 'confirmed'
                )
            `;
        }

        import('@/services/notificationService').then(service => {
            service.notifyUserOfStatusChange(report.user_id, report.title, status, id);
        });

        return true;
    } catch (error) {
        console.error('خطأ في تحديث حالة البلاغ:', error);
        return false;
    }
}

/**
 * حذف بلاغ
 */
export async function deleteReport(id: string): Promise<boolean> {
    try {
        await sql`DELETE FROM reports WHERE id = ${id}`;
        return true;
    } catch (error) {
        console.error('خطأ في حذف البلاغ:', error);
        return false;
    }
}

/**
 * جلب عدد البلاغات
 */
export async function getReportsCount(filters: ReportFilters = {}): Promise<number> {
    try {
        let result;
        // ✅ Simplified logic for cleaner SQL generation
        const conditions = [];
        if (filters.userId) conditions.push(sql`user_id = ${filters.userId}`);
        if (filters.type) conditions.push(sql`type = ${filters.type}`);
        if (filters.status) conditions.push(sql`status = ${filters.status}`);

        let whereClause = sql``;
        if (conditions.length > 0) {
            whereClause = sql`WHERE ${conditions.reduce((acc, curr, i) => i === 0 ? curr : sql`${acc} AND ${curr}`, sql``)}`;
        }

        result = await sql`SELECT COUNT(*) as count FROM reports ${whereClause}`;

        return Number(result[0]?.count || 0);
    } catch (error) {
        console.error('خطأ في جلب عدد البلاغات:', error);
        return 0;
    }
}

/**
 * تحديث بلاغ موجود
 */
export async function updateReport(
    reportId: string,
    userId: string,
    data: Partial<CreateReportData>,
    newImages?: File[],
    removedImageUrls?: string[]
): Promise<{ success: boolean; error?: string }> {
    try {
        console.log(`🔄 تحديث البلاغ: ${reportId}`);

        const { getCurrentUser } = await import('./authService');
        const sessionUser = getCurrentUser();

        if (!sessionUser || sessionUser.id !== userId) {
            console.error('❌ محاولة تعديل غير مصرح بها: معرف المستخدم لا يطابق الجلسة');
            return { success: false, error: 'جلسة غير صالحة أو منتهية' };
        }

        const userCheck = await sql`SELECT role FROM users WHERE id = ${userId}`;
        if (userCheck.length === 0) return { success: false, error: 'المستخدم غير موجود' };

        const isAdmin = userCheck[0].role === 'admin';

        const existingReports = await sql`SELECT user_id FROM reports WHERE id = ${reportId}`;
        if (existingReports.length === 0) return { success: false, error: 'البلاغ غير موجود' };

        const isOwner = existingReports[0].user_id === userId;

        if (!isAdmin && !isOwner) {
            console.warn(`⛔ رفض التعديل: المستخدم ${userId} ليس المالك وليس أدمن`);
            return { success: false, error: 'ليس لديك صلاحية لتعديل هذا البلاغ (403)' };
        }

        // ✅ FIXED: Using ?? null explicitly to avoid undefined values in COALESCE
        await sql`
            UPDATE reports SET
                type = COALESCE(${data.type ?? null}, type),
                title = COALESCE(${data.title ?? null}, title),
                description = COALESCE(${data.description ?? null}, description),
                category = COALESCE(${data.category ?? null}, category),
                color = ${data.color ?? null},
                distinguishing_marks = ${data.distinguishing_marks ?? null},
                date_occurred = COALESCE(${data.date_occurred ?? null}, date_occurred),
                location_address = COALESCE(${data.location_address ?? null}, location_address),
                location_city = COALESCE(${data.location_city ?? null}, location_city),
                location_lat = ${data.location_lat ?? null},
                location_lng = ${data.location_lng ?? null},
                reward_amount = ${data.reward_amount ?? 0},
                reward_currency = ${data.reward_currency ?? 'YER'},
                updated_at = NOW()
            WHERE id = ${reportId}
        `;

        if (removedImageUrls && removedImageUrls.length > 0) {
            for (const url of removedImageUrls) {
                await sql`DELETE FROM report_images WHERE report_id = ${reportId} AND image_url = ${url}`;
            }
        }

        if (newImages && newImages.length > 0) {
            const imagePromises = newImages.map(async (file) => {
                try {
                    const uploadResult = await uploadMultipleImages([file]);
                    if (uploadResult.success && uploadResult.urls.length > 0) {
                        const url = uploadResult.urls[0];
                        const rawResponse = uploadResult.rawResponses ? uploadResult.rawResponses[0] : null;

                        await sql`
                            INSERT INTO report_images (report_id, image_url, raw_response, description_ai)
                            VALUES (${reportId}, ${url}, ${rawResponse}, ${null})
                        `;
                    }
                } catch (error) {
                    console.error('Failed to process new image:', error);
                }
            });

            await Promise.all(imagePromises);

            MatchingEngine.run(reportId).catch(err => console.error("BG Matching (after update images) Failed:", err));
        }

        MatchingEngine.run(reportId).catch(err => console.error("BG Matching Failed:", err));
        processReportImagesWithAI(reportId).catch(err => console.error('Error in AI processing after update:', err));

        return { success: true };
    } catch (error: any) {
        console.error('❌ خطأ في تحديث البلاغ:', error);
        return { success: false, error: 'حدث خطأ أثناء تحديث البلاغ: ' + (error.message || String(error)) };
    }
}

/**
 * معالجة صور البلاغ باستخدام الذكاء الاصطناعي (Gemini) وإعادة المطابقة
 */
export async function processReportImagesWithAI(reportId: string): Promise<void> {
    try {
        console.log(`🤖 البدء في تحليل بلاغ ${reportId} بالذكاء الاصطناعي...`);

        // ✅ نجيب الصور اللي:
        // - description_ai NULL
        // - أو فشل سابقًا
        // + مع احترام cooldown
        const imagesToProcess = await sql`
            SELECT id, image_url, description_ai, updated_at
            FROM report_images 
            WHERE report_id = ${reportId}
        `;

        const now = Date.now();
        const cooldownMs = AI_PROCESSING_CONFIG.FAIL_COOLDOWN_HOURS * 3600 * 1000;

        const filtered = imagesToProcess.filter((img: any) => {
            const failed = isAIDescriptionFailed(img.description_ai);
            if (!failed) return false;

            // cooldown: لو updated_at قريب، لا تعيدها
            // ✅ Handle date conversion safely
            const updatedAt = img.updated_at ? new Date(img.updated_at).getTime() : 0;
            if (updatedAt && (now - updatedAt) < cooldownMs) return false;

            return true;
        });

        if (filtered.length === 0) {
            console.log('⏩ لا توجد صور تحتاج تحليل الآن (أو ضمن cooldown)');
            await MatchingEngine.run(reportId);
            return;
        }

        console.log(`📸 جاري تحليل ${filtered.length} صور باستخدام Gemini...`);

        await mapWithConcurrency(filtered, AI_PROCESSING_CONFIG.CONCURRENCY, async (img: any) => {
            try {
                let blob: Blob;

                if (isDataUrl(img.image_url)) {
                    blob = dataUrlToBlob(img.image_url);
                } else {
                    const response = await fetch(img.image_url);
                    // Check if fetch was successful
                    if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
                    blob = await response.blob();
                }

                const description = await generateImageDescriptionWithGemini(blob);

                if (description && !String(description).includes('AI description failed')) {
                    await sql`
                        UPDATE report_images 
                        SET description_ai = ${description}, updated_at = NOW()
                        WHERE id = ${img.id}
                    `;
                } else {
                    await sql`
                        UPDATE report_images 
                        SET description_ai = 'AI description failed', updated_at = NOW()
                        WHERE id = ${img.id}
                    `;
                }
            } catch (imgError) {
                console.error(`❌ فشل تحليل الصورة ${img.id}:`, imgError);
                await sql`
                    UPDATE report_images 
                    SET description_ai = 'AI description failed', updated_at = NOW()
                    WHERE id = ${img.id}
                `;
            }
        });

        console.log('✅ اكتمل تحليل الصور، جاري إعادة حساب التطابقات...');
        await MatchingEngine.run(reportId);

    } catch (error) {
        console.error('❌ خطأ في معالجة الصور بالذكاء الاصطناعي:', error);
    }
}

/**
 * جلب إحصائيات البلاغات (الإجماليات من قاعدة البيانات)
 */
export async function getReportsStats(): Promise<ReportStats> {
    try {
        const stats = await sql`
            SELECT 
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE type = 'lost') as lost,
                COUNT(*) FILTER (WHERE type = 'found') as found
            FROM reports
        `;

        return {
            total: Number(stats[0]?.total || 0),
            lost: Number(stats[0]?.lost || 0),
            found: Number(stats[0]?.found || 0)
        };
    } catch (error) {
        console.error('Error fetching report stats:', error);
        return { total: 0, lost: 0, found: 0 };
    }
}
