import { neon } from '@neondatabase/serverless';

const DATABASE_URL = "postgresql://neondb_owner:npg_lRrx0VFmoJD9@ep-falling-term-ahzt131h-pooler.c-3.us-east-1.aws.neon.tech/neondb?sslmode=require";
const sql = neon(DATABASE_URL);

async function checkData() {
    try {
        const ai_matches = await sql`SELECT status, final_score FROM ai_matches`;
        const reports_status = await sql`SELECT status, COUNT(*) as count FROM reports GROUP BY status`;

        console.log('--- AI Matches ---');
        console.log(JSON.stringify(ai_matches, null, 2));

        console.log('--- Reports Status Counts ---');
        console.log(JSON.stringify(reports_status, null, 2));
    } catch (e) {
        console.error(e);
    }
}

checkData();
