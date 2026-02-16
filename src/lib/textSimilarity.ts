/**
 * خوارزمية تشابه النصوص المتقدمة
 * تدعم العربية والإنجليزية + TF-IDF + Jaccard + N-gram
 * + ✅ دعم خاص لأوصاف Gemini المنظمة (TYPE/COLORS/BRAND/MATERIAL/FEATURES/SIZE)
 */

// ==================== Stop Words ====================

const ARABIC_STOP_WORDS = new Set([
    'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك',
    'الذي', 'التي', 'الذين', 'اللواتي', 'ما', 'ماذا', 'كيف', 'متى', 'أين',
    'لماذا', 'أن', 'إن', 'كان', 'كانت', 'يكون', 'تكون', 'هو', 'هي', 'هم',
    'نحن', 'أنا', 'أنت', 'أنتم', 'و', 'أو', 'ثم', 'لكن', 'بل', 'حتى',
    'قد', 'لقد', 'سوف', 'لن', 'لم', 'لا', 'نعم', 'كل', 'بعض', 'كلا',
    'بين', 'فوق', 'تحت', 'أمام', 'خلف', 'داخل', 'خارج', 'عند', 'منذ',
    'الى', 'اذا', 'لو', 'او', 'ان', 'كانوا', 'يكونوا', 'هناك', 'هنا',
    'عبر', 'حول', 'بأن', 'كذلك', 'بشكل',
    // filler common in descriptions
    'صورة', 'خلفية', 'لون', 'جدا', 'واضح', 'قريب'
]);

const ENGLISH_STOP_WORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when',
    'at', 'from', 'by', 'for', 'with', 'about', 'against', 'between',
    'into', 'through', 'during', 'before', 'after', 'above', 'below',
    'to', 'off', 'over', 'under', 'again', 'further', 'once',
    'here', 'there', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
    'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
    'so', 'than', 'too', 'very', 's', 't', 'can', 'will', 'just', 'don',
    'should', 'now', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing',
    'it', 'its', 'they', 'them', 'their', 'this', 'that', 'these', 'those',
    // filler in image descriptions
    'looking', 'like', 'seems', 'visible', 'clear', 'blurry', 'photo', 'image', 'picture',
    'background', 'foreground'
]);

const ARABIC_PREFIXES = ['ال', 'و', 'ب', 'ك', 'ل', 'ف'];
const ARABIC_SUFFIXES = ['ة', 'ات', 'ين', 'ون', 'ان', 'ها', 'هم', 'هن', 'ي', 'ك', 'نا'];

const COMMON_EMPTY_WORDS = new Set([
    'none', 'unknown', 'n/a', 'na', '-', 'null', 'nil'
]);

// ==================== Cleaning & Tokenization ====================

/**
 * تنظيف النص (يدعم العربية والإنجليزية)
 */
function cleanText(text: string): string {
    if (!text) return "";

    return text
        // remove Arabic diacritics
        .replace(/[\u064B-\u065F]/g, '')
        // unify alef forms
        .replace(/[أإآا]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .toLowerCase()
        // keep letters/numbers, replace punctuation with spaces
        .replace(/[.,،؛:؟!()[\]{}"']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * تجذير مبسط للكلمة (للعربية فقط)
 */
function stemWord(word: string): string {
    // إذا الكلمة إنجليزية أو قصيرة جدًا
    if (/[a-z]/.test(word) || word.length < 3) return word;

    let stemmed = word;

    for (const prefix of ARABIC_PREFIXES) {
        if (stemmed.startsWith(prefix) && stemmed.length > prefix.length + 2) {
            stemmed = stemmed.slice(prefix.length);
            break;
        }
    }

    for (const suffix of ARABIC_SUFFIXES) {
        if (stemmed.endsWith(suffix) && stemmed.length > suffix.length + 2) {
            stemmed = stemmed.slice(0, -suffix.length);
            break;
        }
    }

    return stemmed;
}

/**
 * تقسيم النص إلى كلمات مُعالجة
 */
function tokenize(text: string): string[] {
    const cleaned = cleanText(text);
    if (!cleaned) return [];

    const words = cleaned.split(/\s+/).filter(Boolean);

    return words
        // تجاهل توكنات قصيرة جدًا (تقلل الضجيج)
        .filter(w => w.length >= 2)
        // تجاهل stopwords
        .filter(word => !ARABIC_STOP_WORDS.has(word) && !ENGLISH_STOP_WORDS.has(word))
        // stem عربي
        .map(stemWord)
        // تجاهل tokens بعد التجذير إذا صارت قصيرة
        .filter(w => w.length >= 2);
}

// ==================== TF-IDF ====================

function calculateTF(tokens: string[]): Map<string, number> {
    const tf = new Map<string, number>();
    const total = tokens.length;
    if (total === 0) return tf;

    for (const token of tokens) {
        tf.set(token, (tf.get(token) || 0) + 1);
    }

    for (const [token, count] of tf) {
        tf.set(token, count / total);
    }

    return tf;
}

/**
 * ✅ TF-IDF vector for 2-doc corpus (fast)
 * df calculated using Sets (avoid includes O(n))
 */
function calculateTFIDF(tokens1: string[], tokens2: string[]) {
    const tf1 = calculateTF(tokens1);
    const tf2 = calculateTF(tokens2);

    const set1 = new Set(tokens1);
    const set2 = new Set(tokens2);
    const allTokens = new Set([...set1, ...set2]);

    const vec1 = new Map<string, number>();
    const vec2 = new Map<string, number>();

    for (const token of allTokens) {
        const df = (set1.has(token) ? 1 : 0) + (set2.has(token) ? 1 : 0);
        if (df === 0) continue;

        // for 2 docs: idf in [1 .. log(2)+1]
        const idf = Math.log(2 / df) + 1;
        vec1.set(token, (tf1.get(token) || 0) * idf);
        vec2.set(token, (tf2.get(token) || 0) * idf);
    }

    return { vec1, vec2 };
}

function cosineSimilarity(vec1: Map<string, number>, vec2: Map<string, number>): number {
    let dot = 0;
    let n1 = 0;
    let n2 = 0;

    const keys = new Set([...vec1.keys(), ...vec2.keys()]);
    for (const k of keys) {
        const a = vec1.get(k) || 0;
        const b = vec2.get(k) || 0;
        dot += a * b;
        n1 += a * a;
        n2 += b * b;
    }

    if (n1 === 0 || n2 === 0) return 0;
    return dot / (Math.sqrt(n1) * Math.sqrt(n2));
}

// ==================== Jaccard ====================

function jaccardSimilarity(tokens1: string[], tokens2: string[]): number {
    const set1 = new Set(tokens1);
    const set2 = new Set(tokens2);

    if (set1.size === 0 && set2.size === 0) return 0;
    if (set1.size === 0 || set2.size === 0) return 0;

    let inter = 0;
    for (const t of set1) if (set2.has(t)) inter++;

    const union = set1.size + set2.size - inter;
    return union === 0 ? 0 : inter / union;
}

// ==================== N-gram ====================

function createNGrams(text: string, n: number): Set<string> {
    const cleaned = cleanText(text).replace(/\s+/g, '');
    const ngrams = new Set<string>();
    if (!cleaned || cleaned.length < n) return ngrams;

    for (let i = 0; i <= cleaned.length - n; i++) {
        ngrams.add(cleaned.slice(i, i + n));
    }
    return ngrams;
}

function ngramSimilarity(text1: string, text2: string, n = 3): number {
    const n1 = createNGrams(text1, n);
    const n2 = createNGrams(text2, n);

    if (n1.size === 0 && n2.size === 0) return 0;
    if (n1.size === 0 || n2.size === 0) return 0;

    let inter = 0;
    for (const g of n1) if (n2.has(g)) inter++;

    const union = n1.size + n2.size - inter;
    return union === 0 ? 0 : inter / union;
}

// ==================== Main Text Similarity ====================

export interface TextSimilarityResult {
    overall: number;
    tfidf: number;
    jaccard: number;
    ngram: number;
    exactMatch: boolean;
}

export function calculateTextSimilarity(text1: string, text2: string): TextSimilarityResult {
    if (!text1 || !text2) {
        return { overall: 0, tfidf: 0, jaccard: 0, ngram: 0, exactMatch: false };
    }

    const c1 = cleanText(text1);
    const c2 = cleanText(text2);

    if (c1 && c2 && c1 === c2) {
        return { overall: 1, tfidf: 1, jaccard: 1, ngram: 1, exactMatch: true };
    }

    const tokens1 = tokenize(text1);
    const tokens2 = tokenize(text2);

    const { vec1, vec2 } = calculateTFIDF(tokens1, tokens2);
    const tfidf = cosineSimilarity(vec1, vec2);
    const jaccard = jaccardSimilarity(tokens1, tokens2);
    const ngram = ngramSimilarity(text1, text2, 3);

    // mix (balanced)
    const overall = tfidf * 0.45 + jaccard * 0.25 + ngram * 0.30;

    const round2 = (v: number) => Math.round(v * 100) / 100;

    return {
        overall: round2(overall),
        tfidf: round2(tfidf),
        jaccard: round2(jaccard),
        ngram: round2(ngram),
        exactMatch: false,
    };
}

// ==================== ✅ Gemini Structured Description Similarity ====================

type GeminiDesc = {
    type?: string;
    colors?: string;
    brand?: string;
    material?: string;
    features?: string;
    size?: string;
};

/**
 * ✅ Parser صارم: يقبل فقط مفاتيح Gemini الستة
 */
function parseGeminiDescription(text: string): GeminiDesc | null {
    if (!text) return null;

    const lines = String(text)
        .replace(/\r/g, '')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);

    // لازم يحتوي على واحد من المفاتيح المعروفة
    const allowedKeys = new Set(['type', 'colors', 'brand', 'material', 'features', 'size']);
    const out: GeminiDesc = {};

    let hit = 0;

    for (const line of lines) {
        const m = line.match(/^([a-z_ ]+)\s*:\s*(.+)$/i);
        if (!m) continue;

        const key = m[1].trim().toLowerCase();
        const val = m[2].trim();

        if (!allowedKeys.has(key)) continue;

        // خزّن فقط إذا قيمة لها معنى
        if (!val) continue;

        (out as any)[key] = val;
        hit++;
    }

    return hit > 0 ? out : null;
}

function normalizeFieldValue(v?: string): string {
    const s = String(v || '').trim().toLowerCase();
    if (!s) return '';
    if (COMMON_EMPTY_WORDS.has(s)) return '';
    return s;
}

function safeFieldSim(a?: string, b?: string): number {
    const aa = normalizeFieldValue(a);
    const bb = normalizeFieldValue(b);
    if (!aa || !bb) return 0;
    if (aa === bb) return 1;
    return calculateTextSimilarity(aa, bb).overall;
}

/**
 * ✅ مقارنة أوصاف Gemini المنظمة بوزن أعلى للنوع/البراند/الألوان
 * إذا النص ليس بصيغة منظمة، يرجع similarity عادي
 */
export function calculateGeminiDescriptionSimilarity(text1: string, text2: string): number {
    const p1 = parseGeminiDescription(text1);
    const p2 = parseGeminiDescription(text2);

    // fallback للنص العادي
    if (!p1 || !p2) {
        return calculateTextSimilarity(text1, text2).overall;
    }

    const typeSim = safeFieldSim(p1.type, p2.type);
    const brandSim = safeFieldSim(p1.brand, p2.brand);
    const colorSim = safeFieldSim(p1.colors, p2.colors);
    const materialSim = safeFieldSim(p1.material, p2.material);
    const featuresSim = safeFieldSim(p1.features, p2.features);
    const sizeSim = safeFieldSim(p1.size, p2.size);

    // ✅ أوزان مطابقة: TYPE/BRAND أقوى
    const score =
        typeSim * 0.32 +
        brandSim * 0.22 +
        colorSim * 0.18 +
        materialSim * 0.10 +
        featuresSim * 0.14 +
        sizeSim * 0.04;

    return Math.round(score * 100) / 100;
}

// ==================== Compare Attributes ====================

type AttrItem = {
    title: string;
    description: string;
    color?: string;
    category: string;
    // يدعم الاسمين
    marks?: string;
    distinguishing_marks?: string;
};

export function compareAttributes(item1: AttrItem, item2: AttrItem): number {
    const titleSim = calculateTextSimilarity(item1.title, item2.title).overall;
    const descSim = calculateTextSimilarity(item1.description, item2.description).overall;

    let colorSim = 0;
    if (item1.color && item2.color) {
        colorSim = calculateTextSimilarity(item1.color, item2.color).overall;
    }

    // ✅ يدعم marks أو distinguishing_marks
    const m1 = item1.marks ?? item1.distinguishing_marks ?? '';
    const m2 = item2.marks ?? item2.distinguishing_marks ?? '';

    let marksSim = 0;
    if (m1 && m2) {
        marksSim = calculateTextSimilarity(m1, m2).overall;
    }

    const categorySim = item1.category === item2.category ? 1 : 0;

    const total =
        titleSim * 0.30 +
        descSim * 0.40 +
        colorSim * 0.15 +
        marksSim * 0.10 +
        categorySim * 0.05;

    return Math.round(total * 100) / 100;
}
