/**
 * ضغط + تطبيع الصور باستخدام Canvas (ثابت ومناسب للتطابق)
 * - ALWAYS normalizes (حتى لو كانت صغيرة) لتثبيت نتائج الـ hash
 * - يحافظ على Orientation (EXIF) عند توفر createImageBitmap
 * - يعيد التحجيم + يخرج JPEG بجودة ثابتة
 */

export async function compressImage(
    file: File,
    maxWidth = 1024,
    quality = 0.82
): Promise<File> {
    // لو الملف ليس صورة
    if (!file.type.startsWith("image/")) return file;

    // نقرأ الصورة بطريقة ثابتة (مع احترام الـ orientation)
    const bitmap = await decodeToBitmap(file);

    // حساب أبعاد جديدة
    const { width, height } = fitInside(bitmap.width, bitmap.height, maxWidth);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // جودة رسم عالية (تثبيت أفضل للتطابق)
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, "image/jpeg", quality);

    // ✅ مهم: خلي lastModified ثابت (الأصلي) عشان ما يصير اختلاف “غير ضروري”
    const out = new File([blob], normalizeFileName(file.name), {
        type: "image/jpeg",
        lastModified: file.lastModified,
    });

    // لو صار حجمها أكبر (نادرًا) رجع الأصل (خصوصًا لو الأصل JPEG)
    if (out.size >= file.size && file.type === "image/jpeg") return file;

    console.log(
        `✅ Normalized: ${(file.size / 1024).toFixed(2)}KB -> ${(out.size / 1024).toFixed(2)}KB | ${bitmap.width}x${bitmap.height} -> ${width}x${height}`
    );

    return out;
}

/** Decode to ImageBitmap with orientation support when possible */
async function decodeToBitmap(file: File): Promise<ImageBitmap> {
    // أفضل خيار: createImageBitmap مع احترام اتجاه الصورة
    if (typeof createImageBitmap !== "undefined") {
        try {
            // بعض المتصفحات تدعم imageOrientation
            // @ts-ignore
            return await createImageBitmap(file, { imageOrientation: "from-image" });
        } catch {
            // fallback بدون options
            return await createImageBitmap(file);
        }
    }

    // fallback نهائي: Image element
    const img = await loadHtmlImage(file);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context not available");
    ctx.drawImage(img, 0, 0);

    // @ts-ignore
    return await createImageBitmap(canvas);
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);

        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = (e) => {
            URL.revokeObjectURL(url);
            reject(e);
        };

        img.src = url;
    });
}

function canvasToBlob(
    canvas: HTMLCanvasElement,
    type: string,
    quality: number
): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (!blob) return reject(new Error("Canvas toBlob failed"));
                resolve(blob);
            },
            type,
            quality
        );
    });
}

/** Resize so longest side <= maxWidth */
function fitInside(w: number, h: number, maxWidth: number) {
    let width = w;
    let height = h;

    const maxSide = Math.max(width, height);
    if (maxSide <= maxWidth) {
        // حتى لو ما تحتاج تصغير، نخليها كما هي (لكن نعيد ترميزها) للتطبيع
        return { width, height };
    }

    const scale = maxWidth / maxSide;
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));

    return { width, height };
}

function normalizeFileName(name: string) {
    // نخلي الاسم ثابت ومناسب
    const base = (name || "image").replace(/\.[^/.]+$/, "");
    return `${base}.jpg`;
}
