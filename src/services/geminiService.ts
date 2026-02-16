import { GoogleGenerativeAI } from "@google/generative-ai";

/**
 * تحويل File أو Blob إلى inlineData لاستخدامه مع Gemini
 */
async function fileToGenerativePart(file: File | Blob) {
    const mimeType = file.type || "image/jpeg";
    console.log(`📂 Converting file. Type: ${mimeType}, Size: ${file.size} bytes`);

    const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const base64 = (reader.result as string)?.split(",")[1];
            base64 ? resolve(base64) : reject(new Error("Base64 extraction failed"));
        };
        reader.onerror = () => reject(new Error("FileReader error"));
        reader.readAsDataURL(file);
    });

    return {
        inlineData: {
            data,
            mimeType,
        },
    };
}

/**
 * اختيار أفضل نموذج Gemini متاح (مجاني)
 */
async function getBestGeminiModel(genAI: GoogleGenerativeAI) {
    const preferredModels = [
        "gemini-2.0-flash-lite", // أحدث (إن توفر)
        "gemini-1.5-flash",      // مستقر ومضمون
    ];

    for (const modelName of preferredModels) {
        try {
            const model = genAI.getGenerativeModel({ model: modelName });
            await model.generateContent("ping"); // اختبار سريع
            console.log(`✅ Using Gemini model: ${modelName}`);
            return model;
        } catch {
            console.warn(`⚠️ Model not available: ${modelName}`);
        }
    }

    throw new Error("No compatible Gemini model available");
}

/**
 * توليد وصف دقيق للصورة باستخدام Gemini
 */
export async function generateImageDescriptionWithGemini(
    imageInput: File | Blob
): Promise<string | null> {

    const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
    if (!API_KEY) {
        console.error("❌ VITE_GEMINI_API_KEY is missing");
        return null;
    }

    try {
        console.log("🤖 Starting Gemini Image Analysis...");
        const genAI = new GoogleGenerativeAI(API_KEY);
        const model = await getBestGeminiModel(genAI);

        const prompt = `
You are an expert at identifying objects for a lost and found system.
Analyze the image and describe the main object.

Focus on:
1. Object type (specific).
2. Dominant and secondary colors.
3. Brand or logos (if visible).
4. Material and texture.
5. Unique details.
6. Approximate size.

Output ONLY the description in clear technical English.
Max 3–4 sentences.
        `.trim();

        const imagePart = await fileToGenerativePart(imageInput);

        console.log("📡 Sending request to Gemini...");
        const result = await model.generateContent([prompt, imagePart]);
        const text = result.response.text()?.trim();

        if (!text) {
            console.warn("⚠️ Gemini returned empty response");
            return null;
        }

        console.log("✅ Gemini result:", text.substring(0, 60) + "...");
        return text;

    } catch (error: any) {
        console.error("❌ Gemini Analysis Error:", error);
        return `AI description failed: ${error.message ?? "Unknown error"}`;
    }
}
