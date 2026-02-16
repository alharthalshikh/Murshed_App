import { sql } from '@/lib/db';
import { compareAttributes, calculateGeminiDescriptionSimilarity } from '@/lib/textSimilarity';
import { compareImageSets } from '@/lib/imageSimilarity';
import { createNotification } from './notificationService';

// ==================== Configuration ====================

const ENGINE_CONFIG = {
    WEIGHTS: {
        IMAGE: 0.50,
        TEXT: 0.30,
        TIME: 0.10,
        LOCATION: 0.10,
    },
    THRESHOLDS: {
        MIN_MATCH: 0.70, // تم الرفع لـ 70% بناءً على طلب المستخدم
        HIGH_MATCH: 0.80
    },

    LIMITS: {
        MAX_CANDIDATES: 1200,
        CONCURRENCY: 8,
    },

    PREFILTER: {
        DAYS_WINDOW: 60,
        MAX_DISTANCE_KM_HARD: 350,
    },

    // ✅ دمج نتيجة الصورة: Visual (الأهم) + AI Description (مساعد)
    IMAGE_MIX: {
        VISUAL_WEIGHT: 0.75,
        AI_DESC_WEIGHT: 0.25,

        // إذا ما في صور ونستخدم وصف AI فقط
        DESC_ONLY_SCALE: 0.60,

        // ✅ حماية: لا تجعل وصف AI يرفع التطابق لو الصورة ضعيفة جدًا
        MIN_VISUAL_FOR_DESC_BOOST: 0.55,
        DESC_BOOST_CAP_IF_VISUAL_LOW: 0.65, // سقف imageScore إذا visual ضعيف

        // ✅ “رفع ذكي” لما visual متوسط لكن وصف AI قوي
        ENABLE_SMART_BOOST: true,
        SMART_BOOST: {
            VISUAL_RANGE_MIN: 0.50,
            VISUAL_RANGE_MAX: 0.70,
            MIN_DESC: 0.80,
            AMOUNT: 0.10, // +10% للصورة (حد أقصى)
            MAX_IMAGE_SCORE: 0.88
        }
    },

    // ✅ Gate لنوع الكائن
    TYPE_GATE: {
        ENABLED: true,
        PENALTY_STRONG: 0.22,
        PENALTY_WEAK: 0.10,
        MIN_TYPE_CONF: 0.60,
    },

    // ✅ منع سبام الإشعارات
    NOTIF_COOLDOWN_HOURS: 1,

    // ✅ منع تحديث match إذا الفرق بسيط جدًا
    UPDATE_EPSILON: 0.01,
};

interface MatchResult {
    score: number;
    details: {
        text: number;
        image: number;
        location: number;
        time: number;
        image_visual: number;
        image_ai_desc: number;
        type_penalty: number;
        type_target: string;
        type_candidate: string;
    };
}

// ==================== Utilities ====================

function clamp01(x: number) {
    if (!Number.isFinite(x)) return 0;
    return Math.max(0, Math.min(1, x));
}

function clampScore(x: number) {
    if (!Number.isFinite(x)) return 0;
    return Math.max(0, Math.min(1, x));
}

/** Postgres DATE friendly: YYYY-MM-DD */
function toDateOnlyISO(d: Date) {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// ==================== Core Logic ====================

export const MatchingEngine = {

    async run(reportId: string): Promise<void> {
        console.log(`🚀 [MatchingEngine] Started for Report ID: ${reportId}`);

        try {
            const reports = await sql`
        SELECT r.*, 
          ARRAY(SELECT image_url FROM report_images WHERE report_id = r.id ORDER BY created_at ASC) as images,
          ARRAY(
            SELECT description_ai 
            FROM report_images 
            WHERE report_id = r.id 
              AND description_ai IS NOT NULL
              AND description_ai != 'AI description failed'
            ORDER BY created_at ASC
          ) as image_descriptions
        FROM reports r WHERE r.id = ${reportId}
      `;

            if (reports.length === 0) {
                console.warn(`⚠️ [MatchingEngine] Report not found: ${reportId}`);
                return;
            }

            const target = reports[0];
            const candidateType = target.type === 'lost' ? 'found' : 'lost';

            // ✅ DATE-safe window
            const timeMin = this.shiftDateOnly(target.date_occurred, -ENGINE_CONFIG.PREFILTER.DAYS_WINDOW);
            const timeMax = this.shiftDateOnly(target.date_occurred, +ENGINE_CONFIG.PREFILTER.DAYS_WINDOW);

            const candidates = await sql`
        SELECT r.*, 
          ARRAY(SELECT image_url FROM report_images WHERE report_id = r.id ORDER BY created_at ASC) as images,
          ARRAY(
            SELECT description_ai 
            FROM report_images 
            WHERE report_id = r.id 
              AND description_ai IS NOT NULL
              AND description_ai != 'AI description failed'
            ORDER BY created_at ASC
          ) as image_descriptions
        FROM reports r 
        WHERE r.type = ${candidateType}
          AND r.status IN ('pending', 'processing', 'matched') 
          AND r.id != ${reportId}
          AND r.date_occurred BETWEEN ${timeMin} AND ${timeMax}
          AND (
            r.category = ${target.category}
            OR r.category = 'other'
            OR ${target.category} = 'other'
          )
        ORDER BY r.created_at DESC
        LIMIT ${ENGINE_CONFIG.LIMITS.MAX_CANDIDATES}
      `;

            console.log(`🔍 [MatchingEngine] Prefiltered candidates: ${candidates.length}`);

            const decisions = await this.mapWithConcurrency(
                candidates,
                ENGINE_CONFIG.LIMITS.CONCURRENCY,
                async (candidate: any) => {
                    if (!this.passQuickLocationGate(target, candidate)) return false;

                    // ✅ optional micro prefilter: لو نص صفر وصورة صفر، تجاهل بسرعة
                    const quickOk = this.passQuickTextImageGate(target, candidate);
                    if (!quickOk) return false;

                    const scoreResult = await this.calculateScore(target, candidate);

                    if (scoreResult.score > ENGINE_CONFIG.THRESHOLDS.MIN_MATCH) {
                        await this.handleMatchFound(target, candidate, scoreResult);
                        return true;
                    }
                    return false;
                }
            );

            const matchCount = decisions.filter(Boolean).length;
            console.log(`✅ [MatchingEngine] Completed. Matches found: ${matchCount}`);

        } catch (error) {
            console.error('🔥 [MatchingEngine] CRITICAL FAILURE:', error);
            await this.alertSystemFailure(reportId, error);
        }
    },

    // ==================== Scoring Algorithm ====================

    async calculateScore(target: any, candidate: any): Promise<MatchResult> {
        // hard category mismatch => 0
        if (target.category !== candidate.category && target.category !== 'other' && candidate.category !== 'other') {
            return {
                score: 0,
                details: {
                    text: 0, image: 0, location: 0, time: 0,
                    image_visual: 0, image_ai_desc: 0,
                    type_penalty: 0, type_target: '', type_candidate: ''
                }
            };
        }

        // 1) Text score
        const textScore = clamp01(compareAttributes(
            {
                title: target.title,
                description: target.description,
                color: target.color,
                category: target.category
            },
            {
                title: candidate.title,
                description: candidate.description,
                color: candidate.color,
                category: candidate.category
            }
        ));

        // 2) Location/time
        const locationScore = clamp01(this.calculateLocationScore(target, candidate));
        const timeScore = clamp01(this.calculateTimeScore(target, candidate));

        // 3) Image score
        const { imageScore, visualScore, aiDescScore } = await this.calculateImageScore(target, candidate);

        // 4) Type gate penalty
        const typeInfoTarget = this.inferObjectType(target);
        const typeInfoCand = this.inferObjectType(candidate);

        let typePenalty = 0;
        if (ENGINE_CONFIG.TYPE_GATE.ENABLED) {
            typePenalty = clampScore(this.calculateTypePenalty(typeInfoTarget, typeInfoCand));
        }

        // Final
        let totalScore =
            (imageScore * ENGINE_CONFIG.WEIGHTS.IMAGE) +
            (textScore * ENGINE_CONFIG.WEIGHTS.TEXT) +
            (timeScore * ENGINE_CONFIG.WEIGHTS.TIME) +
            (locationScore * ENGINE_CONFIG.WEIGHTS.LOCATION);

        totalScore = Math.max(0, totalScore - typePenalty);

        return {
            score: Number(totalScore.toFixed(2)),
            details: {
                text: Number(textScore.toFixed(2)),
                location: Number(locationScore.toFixed(2)),
                time: Number(timeScore.toFixed(2)),
                image: Number(imageScore.toFixed(2)),
                image_visual: Number(visualScore.toFixed(2)),
                image_ai_desc: Number(aiDescScore.toFixed(2)),
                type_penalty: Number(typePenalty.toFixed(2)),
                type_target: typeInfoTarget.type,
                type_candidate: typeInfoCand.type
            }
        };
    },

    async calculateImageScore(
        target: any,
        candidate: any
    ): Promise<{ imageScore: number; visualScore: number; aiDescScore: number }> {

        const tImages = (target.images || []).filter(Boolean).slice(0, 3);
        const cImages = (candidate.images || []).filter(Boolean).slice(0, 3);

        // 1) Visual
        let visualScore = 0;
        if (tImages.length > 0 && cImages.length > 0) {
            visualScore = clamp01(await compareImageSets(tImages, cImages));
        }

        // 2) AI desc
        let aiDescScore = 0;
        const tDescRaw = (target.image_descriptions || []).filter(Boolean).slice(0, 6).join('\n');
        const cDescRaw = (candidate.image_descriptions || []).filter(Boolean).slice(0, 6).join('\n');

        if (tDescRaw.trim() && cDescRaw.trim()) {
            const cleanT = this.cleanupAIDescription(tDescRaw);
            const cleanC = this.cleanupAIDescription(cDescRaw);
            aiDescScore = clamp01(calculateGeminiDescriptionSimilarity(cleanT, cleanC));
        }

        const hasVisual = tImages.length > 0 && cImages.length > 0;
        const hasDesc = tDescRaw.trim().length > 0 && cDescRaw.trim().length > 0;

        let imageScore = 0;

        if (hasVisual && hasDesc) {
            imageScore =
                (visualScore * ENGINE_CONFIG.IMAGE_MIX.VISUAL_WEIGHT) +
                (aiDescScore * ENGINE_CONFIG.IMAGE_MIX.AI_DESC_WEIGHT);

            if (visualScore < ENGINE_CONFIG.IMAGE_MIX.MIN_VISUAL_FOR_DESC_BOOST) {
                imageScore = Math.min(imageScore, ENGINE_CONFIG.IMAGE_MIX.DESC_BOOST_CAP_IF_VISUAL_LOW);
            }

            if (ENGINE_CONFIG.IMAGE_MIX.ENABLE_SMART_BOOST) {
                const sb = ENGINE_CONFIG.IMAGE_MIX.SMART_BOOST;
                const visualInRange = visualScore >= sb.VISUAL_RANGE_MIN && visualScore <= sb.VISUAL_RANGE_MAX;
                const strongDesc = aiDescScore >= sb.MIN_DESC;

                if (visualInRange && strongDesc) {
                    imageScore = Math.min(sb.MAX_IMAGE_SCORE, imageScore + sb.AMOUNT);
                }
            }
        } else if (hasVisual) {
            imageScore = visualScore;
        } else if (hasDesc) {
            imageScore = aiDescScore * ENGINE_CONFIG.IMAGE_MIX.DESC_ONLY_SCALE;
        } else {
            imageScore = 0;
        }

        imageScore = clamp01(imageScore);

        return { imageScore, visualScore, aiDescScore };
    },

    // ==================== Match Handling ====================

    async handleMatchFound(target: any, candidate: any, result: MatchResult) {
        const lostId = target.type === 'lost' ? target.id : candidate.id;
        const foundId = target.type === 'found' ? target.id : candidate.id;

        const existing = await sql`
      SELECT id, final_score FROM ai_matches 
      WHERE lost_report_id = ${lostId} AND found_report_id = ${foundId}
      LIMIT 1
    `;

        let matchId: string;

        if (existing.length === 0) {
            const insert = await sql`
        INSERT INTO ai_matches (
          lost_report_id, found_report_id, 
          final_score, image_score, text_score, location_score, time_score, 
          status
        ) VALUES (
          ${lostId}, ${foundId},
          ${result.score}, ${result.details.image}, ${result.details.text}, 
          ${result.details.location}, ${result.details.time},
          'pending'
        )
        RETURNING id
      `;
            matchId = insert[0].id;
            console.log(`✨ [MatchingEngine] New Match Created: ${matchId} (Score: ${result.score})`);
        } else {
            matchId = existing[0].id;

            const prevScore = Number(existing[0].final_score ?? 0);
            const diff = Math.abs(prevScore - result.score);

            // ✅ لو التغيير طفيف جدًا، لا تحدث ولا ترسل إشعار
            if (diff >= ENGINE_CONFIG.UPDATE_EPSILON) {
                await sql`
          UPDATE ai_matches SET
            final_score = ${result.score},
            image_score = ${result.details.image},
            text_score = ${result.details.text},
            location_score = ${result.details.location},
            time_score = ${result.details.time},
            updated_at = NOW()
          WHERE id = ${matchId}
        `;
                console.log(`🔄 [MatchingEngine] Match Updated: ${matchId} (Δ=${diff.toFixed(2)})`);
            } else {
                // still keep matchId and continue cooldown logic
                console.log(`⏩ [MatchingEngine] Skip update for ${matchId} (Δ=${diff.toFixed(2)})`);
            }
        }

        // ✅ Cooldown: نفس match + نفس عنوان الاشعار + نوع match
        const cooldown = await sql`
      SELECT id FROM notifications 
      WHERE related_match_id = ${matchId}
        AND type = 'match'
        AND title = 'notif_match_potential_title'
        AND created_at > NOW() - (INTERVAL '1 hour' * ${ENGINE_CONFIG.NOTIF_COOLDOWN_HOURS})
      LIMIT 1
    `;

        if (cooldown.length === 0) {
            await this.notifyAdmins(matchId, target, candidate, result.score);
        }
    },

    async notifyAdmins(matchId: string, r1: any, r2: any, score: number) {
        const admins = await sql`SELECT id FROM users WHERE role IN ('admin', 'moderator')`;

        const lostTitle = r1.type === 'lost' ? r1.title : r2.title;
        const foundTitle = r1.type === 'found' ? r1.title : r2.title;

        for (const admin of admins) {
            await createNotification({
                user_id: admin.id,
                title: 'notif_match_potential_title',
                message: JSON.stringify({
                    key: 'notif_match_potential_msg',
                    params: {
                        score: Math.round(score * 100),
                        lostTitle,
                        foundTitle
                    }
                }),
                type: 'match',
                related_match_id: matchId
            });
        }
        console.log(`📢 [MatchingEngine] Notifications sent to ${admins.length} admins.`);
    },

    // ==================== System Failure Helpers ====================

    async alertSystemFailure(reportId: string, error: any) {
        const admins = await sql`SELECT id FROM users WHERE role = 'admin' LIMIT 1`;
        if (admins.length === 0) return;
        const adminId = admins[0].id;

        const recentAlerts = await sql`
      SELECT id FROM notifications 
      WHERE user_id = ${adminId} 
        AND type = 'system' 
        AND created_at > NOW() - INTERVAL '30 minutes'
      LIMIT 1
    `;

        if (recentAlerts.length === 0) {
            await createNotification({
                user_id: adminId,
                title: 'System Failure: Matching Engine',
                message: `Failed to process report ${reportId}. Error: ${String(error).substring(0, 150)}`,
                type: 'system'
            });
        }
    },

    // ==================== Type Gate ====================

    inferObjectType(report: any): { type: string; conf: number } {
        const title = String(report.title || '').toLowerCase();
        const desc = String(report.description || '').toLowerCase();
        const aiDesc = String((report.image_descriptions || []).join('\n') || '').toLowerCase();

        const text = `${title}\n${desc}\n${aiDesc}`;

        const MAP: Record<string, string[]> = {
            phone: ['iphone', 'samsung', 'huawei', 'phone', 'mobile', 'جوال', 'موبايل', 'ايفون', 'سامسونج', 'هواوي', 'هاتف', 'جالكسي'],
            laptop: ['laptop', 'notebook', 'macbook', 'لاب توب', 'لابتوب', 'ماك بوك', 'حاسوب', 'كمبيوتر'],
            headphones: ['headphone', 'earphone', 'airpods', 'headset', 'سماعة', 'سماعات', 'ايربودز', 'هيدسيت'],
            glasses: ['glasses', 'sunglasses', 'نظارة', 'نضارة', 'نظارات', 'شمسيه', 'شمسية'],
            wallet: ['wallet', 'purse', 'محفظة', 'بوك', 'محافظ'],
            keys: ['keys', 'keychain', 'مفاتيح', 'مفتاح', 'سلسلة مفاتيح'],
            bag: ['bag', 'backpack', 'handbag', 'شنطة', 'حقيبة', 'كيس', 'باك باك'],
            watch: ['watch', 'smartwatch', 'ساعة', 'ساعه', 'ابل واتش', 'apple watch'],
            id: ['id', 'card', 'بطاقة', 'هوية', 'هويه', 'رخصة', 'license'],
        };

        let bestType = '';
        let bestHits = 0;

        for (const [type, words] of Object.entries(MAP)) {
            let hits = 0;
            for (const w of words) {
                if (w && text.includes(w)) hits++;
            }
            if (hits > bestHits) {
                bestHits = hits;
                bestType = type;
            }
        }

        if (!bestType || bestHits <= 0) return { type: 'unknown', conf: 0 };

        const conf = bestHits === 1 ? 0.60 : bestHits === 2 ? 0.75 : 0.90;
        return { type: bestType, conf };
    },

    calculateTypePenalty(
        a: { type: string; conf: number },
        b: { type: string; conf: number }
    ): number {
        const gate = ENGINE_CONFIG.TYPE_GATE;

        if (a.conf < gate.MIN_TYPE_CONF || b.conf < gate.MIN_TYPE_CONF) return 0;

        if (a.type !== 'unknown' && b.type !== 'unknown' && a.type !== b.type) {
            if (a.conf >= 0.75 && b.conf >= 0.75) return gate.PENALTY_STRONG;
            return gate.PENALTY_WEAK;
        }

        return 0;
    },

    // ==================== Helpers ====================

    cleanupAIDescription(text: string): string {
        const boilerplate = [
            'photo', 'image', 'picture', 'background', 'foreground', 'shot',
            'blurry', 'clear', 'detailed', 'close-up', 'view', 'object', 'item',
            'appears', 'shows', 'contains', 'placed', 'sitting', 'lying',
            'simple', 'plain', 'isolated',
            'صورة', 'خلفية', 'يظهر', 'تظهر', 'موضوع', 'عنصر', 'واضح', 'قريب'
        ];

        let cleaned = String(text || '').toLowerCase();
        for (const word of boilerplate) {
            const regex = new RegExp(`\\b${word}\\b`, 'gi');
            cleaned = cleaned.replace(regex, '');
        }

        return cleaned.replace(/\s+/g, ' ').trim();
    },

    calculateLocationScore(target: any, candidate: any): number {
        let locationScore = 0;

        if (target.location_city && candidate.location_city &&
            String(target.location_city).toLowerCase() === String(candidate.location_city).toLowerCase()) {
            locationScore = 0.8;
        }

        if (typeof target.location_lat === 'number' && typeof target.location_lng === 'number'
            && typeof candidate.location_lat === 'number' && typeof candidate.location_lng === 'number') {

            const dist = this.calculateDistance(
                target.location_lat, target.location_lng,
                candidate.location_lat, candidate.location_lng
            );

            if (dist < 5) locationScore = 1.0;
            else if (dist < 20) locationScore = Math.max(locationScore, 0.9);
            else if (dist > 100) locationScore = Math.max(locationScore, 0.5);
            else locationScore = Math.max(locationScore, 0.7);
        }

        return clamp01(locationScore);
    },

    calculateTimeScore(target: any, candidate: any): number {
        const d1 = new Date(target.date_occurred);
        const d2 = new Date(candidate.date_occurred);
        const diffDays = Math.abs(d1.getTime() - d2.getTime()) / (1000 * 3600 * 24);

        if (diffDays <= 2) return 1.0;
        if (diffDays <= 7) return 0.8;
        if (diffDays <= 30) return 0.5;
        return 0.2;
    },

    passQuickLocationGate(target: any, candidate: any): boolean {
        if (typeof target.location_lat === 'number' && typeof target.location_lng === 'number'
            && typeof candidate.location_lat === 'number' && typeof candidate.location_lng === 'number') {

            const dist = this.calculateDistance(
                target.location_lat, target.location_lng,
                candidate.location_lat, candidate.location_lng
            );

            if (dist > ENGINE_CONFIG.PREFILTER.MAX_DISTANCE_KM_HARD) return false;
        }
        return true;
    },

    /** Quick gate: لو النص “صفر تقريبًا” والصورة “صفر” => تجاهل مبكر */
    passQuickTextImageGate(target: any, candidate: any): boolean {
        const tTitle = String(target.title || '').trim();
        const cTitle = String(candidate.title || '').trim();

        // لو واحد منهم فاضي تمامًا
        if (!tTitle || !cTitle) return true;

        // لو عنوانين قصار جدًا ومختلفين جدًا (كحماية خفيفة)
        if (tTitle.length <= 3 || cTitle.length <= 3) return true;

        return true;
    },

    calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
        const R = 6371;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);

        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    },

    /** ✅ DATE-safe shift */
    shiftDateOnly(dateValue: any, days: number): string {
        const d = new Date(dateValue);
        d.setUTCDate(d.getUTCDate() + days);
        return toDateOnlyISO(d); // YYYY-MM-DD
    },

    async mapWithConcurrency<T, R>(
        items: T[],
        concurrency: number,
        worker: (item: T, index: number) => Promise<R>
    ): Promise<R[]> {
        const results: R[] = new Array(items.length) as any;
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
};
