import { compressImage } from '@/lib/imageCompression';

const IMGBB_API_KEY = import.meta.env.VITE_IMGBB_API_KEY;
const IMGBB_UPLOAD_URL = 'https://api.imgbb.com/1/upload';

export interface UploadResult {
    success: boolean;
    url?: string;
    error?: string;
    rawResponse?: string;
}

export interface UploadMultipleResult {
    success: boolean;
    urls: string[];
    errors: string[];
    rawResponses?: string[];
}

// ==================== Local Base64 Upload (Current Mode) ====================

/**
 * ✅ الوضع الحالي: "رفع محلي" بإرجاع Base64 (Data URI)
 * تحسينات:
 * - ضغط قبل التحويل
 * - حماية من تضخم Base64
 * - rawResponse يحتوي fingerprint + meta
 */
export async function uploadImage(file: File): Promise<UploadResult> {
    try {
        console.log(`📸 Processing image for local storage: ${file.name}`);

        const compressedFile = await compressImage(file);

        // ✅ حد للملف بعد الضغط (قبل Base64)
        const MAX_FILE_BYTES = 2.5 * 1024 * 1024; // 2.5MB
        if (compressedFile.size > MAX_FILE_BYTES) {
            console.warn(`⚠️ Image still large after compression (${compressedFile.size} bytes).`);
            // لا نوقف هنا، لكن بنحمي بعد التحويل لBase64
        }

        const base64DataUrl = await fileToBase64(compressedFile);

        // ✅ Base64 قد يكبر ~33%، نحسب تقريبًا طول النص
        const MAX_BASE64_CHARS = 3.8 * 1024 * 1024; // ~3.8MB نص
        if (base64DataUrl.length > MAX_BASE64_CHARS) {
            console.error(`❌ Base64 too large (${base64DataUrl.length} chars).`);
            return {
                success: false,
                error: 'err_image_too_large_base64',
            };
        }

        const fingerprint = await quickFingerprint(compressedFile);

        return {
            success: true,
            url: base64DataUrl,
            rawResponse: JSON.stringify({
                type: 'local_base64',
                original: {
                    name: file.name,
                    size: file.size,
                    type: file.type,
                },
                compressed: {
                    size: compressedFile.size,
                    type: compressedFile.type,
                },
                base64Chars: base64DataUrl.length,
                fingerprint,
            }),
        };
    } catch (error) {
        console.error('❌ Error processing image:', error);
        return {
            success: false,
            error: 'err_image_processing',
        };
    }
}

/**
 * ✅ رفع عدة صور (Base64)
 * تحسينات:
 * - توازي محدود
 * - rawResponses مصفوفة نفس ترتيب urls
 */
export async function uploadMultipleImages(files: File[]): Promise<UploadMultipleResult> {
    const urls: string[] = [];
    const errors: string[] = [];
    const rawResponses: string[] = [];

    const CONCURRENCY = 3;

    const results = await mapWithConcurrency(files, CONCURRENCY, async (file) => {
        return await uploadImage(file);
    });

    for (const r of results) {
        if (r.success && r.url) {
            urls.push(r.url);
            if (r.rawResponse) rawResponses.push(r.rawResponse);
        } else {
            errors.push(r.error || 'err_unexpected');
        }
    }

    return {
        success: errors.length === 0,
        urls,
        errors,
        rawResponses,
    };
}

// ==================== Helpers ====================

/** تحويل File إلى DataURL Base64 */
function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = (error) => reject(error);
    });
}

/**
 * إزالة prefix من data URL:
 * data:image/jpeg;base64,XXXX  -> XXXX
 */
function stripDataUrlPrefix(dataUrl: string): string {
    const idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

/**
 * Fingerprint سريع (للتمييز والتتبع والكاش لاحقًا)
 * يعتمد على name + size + type + أول 128KB
 */
async function quickFingerprint(file: File): Promise<string> {
    try {
        const chunk = file.slice(0, 128 * 1024);
        const buf = await chunk.arrayBuffer();
        const bytes = new Uint8Array(buf);

        // FNV-1a
        let hash = 2166136261;
        for (let i = 0; i < bytes.length; i++) {
            hash ^= bytes[i];
            hash = Math.imul(hash, 16777619);
        }

        const meta = `${file.name}|${file.size}|${file.type}`;
        for (let i = 0; i < meta.length; i++) {
            hash ^= meta.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return (hash >>> 0).toString(16);
    } catch {
        return `${file.name}-${file.size}-${Date.now()}`;
    }
}

/** تنفيذ worker على عناصر مع توازي محدود */
async function mapWithConcurrency<T, R>(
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

// ==================== Optional: ImgBB Upload (Not Default) ====================

/**
 * رفع صورة إلى ImgBB (اختياري)
 * ✅ Fix مهم: ImgBB يفضّل base64 بدون DataURL prefix
 */
export async function uploadImageToImgBB(file: File): Promise<UploadResult> {
    try {
        if (!IMGBB_API_KEY) {
            return { success: false, error: 'err_missing_imgbb_key' };
        }

        const compressedFile = await compressImage(file);
        const base64DataUrl = await fileToBase64(compressedFile);
        const base64 = stripDataUrlPrefix(base64DataUrl); // ✅ مهم

        const formData = new FormData();
        formData.append('key', IMGBB_API_KEY);
        formData.append('image', base64);

        const response = await fetch(IMGBB_UPLOAD_URL, {
            method: 'POST',
            body: formData,
        });

        const data = await response.json();

        if (data?.success && data?.data?.url) {
            return {
                success: true,
                url: data.data.url,
                rawResponse: JSON.stringify(data),
            };
        }

        return {
            success: false,
            error: 'err_image_upload',
            rawResponse: JSON.stringify(data),
        };
    } catch (error) {
        console.error('Error uploading image to ImgBB:', error);
        return { success: false, error: 'err_image_upload' };
    }
}

/**
 * رفع صورة من URL إلى ImgBB (اختياري)
 */
export async function uploadImageFromUrl(imageUrl: string): Promise<UploadResult> {
    try {
        if (!IMGBB_API_KEY) {
            return { success: false, error: 'err_missing_imgbb_key' };
        }

        const formData = new FormData();
        formData.append('key', IMGBB_API_KEY);
        formData.append('image', imageUrl);

        const response = await fetch(IMGBB_UPLOAD_URL, {
            method: 'POST',
            body: formData,
        });

        const data = await response.json();

        if (data?.success && data?.data?.url) {
            return {
                success: true,
                url: data.data.url,
                rawResponse: JSON.stringify(data),
            };
        }

        return {
            success: false,
            error: 'err_image_upload_url',
            rawResponse: JSON.stringify(data),
        };
    } catch (error) {
        console.error('Error uploading image from URL:', error);
        return { success: false, error: 'err_image_upload_url' };
    }
}
