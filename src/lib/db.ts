import { neon } from '@neondatabase/serverless';

// ✅ Required for browser usage (prototype). Keep RLS enabled in production.
const DATABASE_URL: string | undefined = import.meta.env.VITE_DATABASE_URL;

// @ts-ignore - disableWarningInBrowsers may not exist in typings yet
export const sql = neon(DATABASE_URL || '', {
  fullResults: false,
  disableWarningInBrowsers: true,
});

// ==================== Singleton Init Guard ====================

let _initPromise: Promise<boolean> | null = null;

function safeDbHost(url?: string) {
  try {
    if (!url) return 'URL not found';
    const at = url.split('@')[1] || '';
    return at.split('?')[0] || 'hidden';
  } catch {
    return 'hidden';
  }
}

// ==================== Init ====================

export async function initializeDatabase(): Promise<boolean> {
  // ✅ Prevent double init (important in React strict mode / hot reload)
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    try {
      if (!DATABASE_URL) {
        console.error('❌ VITE_DATABASE_URL is missing. Check your .env');
        return false;
      }

      console.log('🔄 جاري تهيئة قاعدة البيانات...');
      console.log('📡 Connecting to:', safeDbHost(DATABASE_URL));

      // =============== users ===============
      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          phone TEXT,
          avatar_url TEXT,
          cover_url TEXT,
          role TEXT NOT NULL DEFAULT 'user',
          is_active BOOLEAN DEFAULT true,
          is_suspended BOOLEAN DEFAULT false,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;

      // Add columns safely (for older DBs)
      try {
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN DEFAULT false`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS cover_url TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS device_info JSONB`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_location JSONB`;
      } catch (e) {
        // ignore
      }
      console.log('✅ جدول users تم إنشاؤه/تحديثه');

      // =============== reports ===============
      await sql`
        CREATE TABLE IF NOT EXISTS reports (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          short_id INTEGER UNIQUE,
          user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'other',
          color TEXT,
          distinguishing_marks TEXT,
          date_occurred DATE NOT NULL,
          location_address TEXT,
          location_city TEXT,
          location_lat DOUBLE PRECISION,
          location_lng DOUBLE PRECISION,
          reward_amount NUMERIC DEFAULT 0,
          reward_currency TEXT DEFAULT 'YER',
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;

      // ✅ Fix: SERIAL in ALTER TABLE is problematic; create sequence + default
      try {
        // ensure column exists
        await sql`ALTER TABLE reports ADD COLUMN IF NOT EXISTS short_id INTEGER UNIQUE`;
        await sql`ALTER TABLE reports ADD COLUMN IF NOT EXISTS reward_amount NUMERIC DEFAULT 0`;
        await sql`ALTER TABLE reports ADD COLUMN IF NOT EXISTS reward_currency TEXT DEFAULT 'YER'`;

        // create sequence if missing
        await sql`CREATE SEQUENCE IF NOT EXISTS reports_short_id_seq`;

        // attach default nextval
        await sql`
          ALTER TABLE reports
          ALTER COLUMN short_id SET DEFAULT nextval('reports_short_id_seq')
        `;

        // set sequence to max(short_id) (min start 5000)
        const maxRow = await sql`SELECT COALESCE(MAX(short_id), 0) AS m FROM reports`;
        const maxVal = Number(maxRow?.[0]?.m || 0);
        const start = Math.max(maxVal, 5000);

        // true => nextval returns start+1 (safe)
        await sql`SELECT setval('reports_short_id_seq', ${start}, true)`;
      } catch (e) {
        console.warn('⚠️ تنبيه أثناء تحديث جدول reports:', e);
      }

      console.log('✅ جدول reports تم إنشاؤه/تحديثه');

      // =============== report_images ===============
      await sql`
        CREATE TABLE IF NOT EXISTS report_images (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          report_id UUID REFERENCES reports(id) ON DELETE CASCADE NOT NULL,
          image_url TEXT NOT NULL,
          description_ai TEXT,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;

      try {
        await sql`ALTER TABLE report_images ADD COLUMN IF NOT EXISTS description_ai TEXT`;
        await sql`ALTER TABLE report_images ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()`;
      } catch (e) {
        // ignore
      }
      console.log('✅ جدول report_images تم إنشاؤه/تحديثه');

      // =============== ai_matches ===============
      await sql`
        CREATE TABLE IF NOT EXISTS ai_matches (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          lost_report_id UUID REFERENCES reports(id) ON DELETE CASCADE NOT NULL,
          found_report_id UUID REFERENCES reports(id) ON DELETE CASCADE NOT NULL,
          image_score DOUBLE PRECISION NOT NULL DEFAULT 0,
          text_score DOUBLE PRECISION NOT NULL DEFAULT 0,
          location_score DOUBLE PRECISION NOT NULL DEFAULT 0,
          time_score DOUBLE PRECISION NOT NULL DEFAULT 0,
          final_score DOUBLE PRECISION NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;

      try {
        await sql`ALTER TABLE ai_matches ADD COLUMN IF NOT EXISTS time_score DOUBLE PRECISION NOT NULL DEFAULT 0`;
      } catch (e) {
        // ignore
      }
      console.log('✅ جدول ai_matches تم إنشاؤه/تحديثه');

      // ✅ Cleanup Duplicates & Add Unique Constraint
      try {
        console.log('🧹 تنظيف التطابقات المكررة...');
        console.log('🧹 تنظيف التطابقات المكررة (مع الحفاظ على المؤكدة)...');
        await sql`
          DELETE FROM ai_matches
          WHERE id IN (
            SELECT id
            FROM (
              SELECT id,
                ROW_NUMBER() OVER (
                  PARTITION BY lost_report_id, found_report_id 
                  ORDER BY 
                    CASE status 
                      WHEN 'confirmed' THEN 1 
                      WHEN 'rejected' THEN 2 
                      ELSE 3 
                    END ASC,
                    updated_at DESC
                ) as rnum
              FROM ai_matches
            ) t
            WHERE t.rnum > 1
          )
        `;

        // Add Unique Constraint
        await sql`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_match_pair 
          ON ai_matches(lost_report_id, found_report_id)
        `;
        console.log('✅ تم إضافة قيد عدم التكرار (Unique Index) لجدول التطابقات');
      } catch (e) {
        console.warn('⚠️ تنبيه أثناء تنظيف التكرارات:', e);
      }

      // =============== notifications ===============
      await sql`
        CREATE TABLE IF NOT EXISTS notifications (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'system',
          is_read BOOLEAN NOT NULL DEFAULT false,
          related_report_id UUID,
          related_match_id UUID,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;

      try {
        await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS related_report_id UUID`;
        await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS related_match_id UUID`;
      } catch (e) {
        // ignore
      }
      console.log('✅ جدول notifications تم إنشاؤه/تحديثه');

      // =============== user_sessions ===============
      await sql`
        CREATE TABLE IF NOT EXISTS user_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
          token TEXT UNIQUE NOT NULL,
          expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;
      console.log('✅ جدول user_sessions تم إنشاؤه');

      // =============== system_settings ===============
      await sql`
        CREATE TABLE IF NOT EXISTS system_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
        )
      `;
      console.log('✅ جدول system_settings تم إنشاؤه');

      // Initialize matching weights if not present
      const weightData = await sql`SELECT value FROM system_settings WHERE key = 'matching_weights'`;
      if (weightData.length === 0) {
        await sql`
          INSERT INTO system_settings (key, value)
          VALUES ('matching_weights', ${JSON.stringify({
          TEXT_WEIGHT: 0.20,
          LOCATION_WEIGHT: 0.20,
          TIME_WEIGHT: 0.10,
          IMAGE_WEIGHT: 0.50,
          MIN_THRESHOLD: 0.70
        })})
        `;
        console.log('✅ تم تهيئة أوزان المطابقة التلقائية');
      }

      // =============== Indexes ===============
      console.log('🚀 إنشاء Indexes لتحسين الأداء...');
      try {
        await sql`CREATE INDEX IF NOT EXISTS idx_reports_user_id ON reports(user_id)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(type)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_reports_category ON reports(category)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports(created_at DESC)`;

        await sql`CREATE INDEX IF NOT EXISTS idx_report_images_report_id ON report_images(report_id)`;

        await sql`CREATE INDEX IF NOT EXISTS idx_matches_status ON ai_matches(status)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_matches_lost_report ON ai_matches(lost_report_id)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_matches_found_report ON ai_matches(found_report_id)`;

        await sql`CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC)`;

        console.log('✅ تم إنشاء Indexes بنجاح');
      } catch (e) {
        console.warn('⚠️ تنبيه أثناء إنشاء Indexes:', e);
      }

      // =============== Default Admin ===============
      const adminExists = await sql`
        SELECT id FROM users WHERE email = 'alharth465117@gmail.com'
      `;

      if (adminExists.length === 0) {
        await sql`
          INSERT INTO users (email, password_hash, name, role)
          VALUES ('alharth465117@gmail.com', '$2b$10$9uPyUo0hcj4jGJuriF4.nu89hT1xax4EOfdCAt7xH/Xed0uZlbZg2', 'مدير النظام', 'admin')
        `;
        console.log('✅ تم إنشاء حساب Admin الافتراضي');
      }

      console.log('✅ تم تهيئة قاعدة البيانات بنجاح');
      return true;
    } catch (error) {
      console.error('❌ خطأ في تهيئة قاعدة البيانات:', error);
      return false;
    }
  })();

  return _initPromise;
}

// ==================== Stats ====================

export async function getSystemStats() {
  try {
    // ✅ Using independent subqueries to strictly separate logic variables
    const stats = await sql`
      SELECT 
        (SELECT COUNT(*) FROM reports WHERE type = 'lost') as lost_count,
        (SELECT COUNT(*) FROM reports WHERE type = 'found') as found_count,
        (SELECT COUNT(*) FROM reports WHERE status = 'delivered') as delivered_count,
        (SELECT COUNT(*) FROM ai_matches WHERE status = 'confirmed') as confirmed_matches_count,
        (SELECT COALESCE(SUM(final_score), 0) FROM ai_matches WHERE status = 'confirmed') as match_score_sum
    `;

    console.log('📊 Stats Debug:', stats[0]);

    const usersCount = await sql`SELECT COUNT(*) as count FROM users WHERE role = 'user'`;

    const totalLostReports = Number(stats[0]?.lost_count || 0);
    const totalFoundReports = Number(stats[0]?.found_count || 0);
    const matchScoreSum = Number(stats[0]?.match_score_sum || 0);
    const confirmedMatchesCount = Number(stats[0]?.confirmed_matches_count || 0);

    // ✅ Strictly use the unique match count (pairs) as requested
    // This comes directly from "SELECT COUNT(*) FROM ai_matches WHERE status = 'confirmed'"
    const successfulMatches = confirmedMatchesCount;

    // ✅ Match Rate = Average of confirmed matches scores
    const matchRate =
      confirmedMatchesCount > 0 ? ((matchScoreSum / confirmedMatchesCount) * 100).toFixed(1) : '0';

    return {
      totalLostReports,
      totalFoundReports,
      successfulMatches, // Now represents 'Confirmed Matches' (pairs)
      deliveredCount: Number(stats[0]?.delivered_count || 0),
      totalUsers: Number(usersCount[0]?.count || 0),
      matchRate: Number(matchRate),
    };
  } catch (error) {
    console.error('خطأ في جلب الإحصائيات:', error);
    return {
      totalLostReports: 0,
      totalFoundReports: 0,
      successfulMatches: 0,
      totalUsers: 0,
      matchRate: 0,
    };
  }
}
