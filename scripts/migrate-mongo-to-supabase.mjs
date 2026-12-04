// One-time migration: copies profile, experience and contact from MongoDB to Supabase.
//
// Usage:
//   node --env-file=.env scripts/migrate-mongo-to-supabase.mjs           # dry run
//   node --env-file=.env scripts/migrate-mongo-to-supabase.mjs --apply   # write
//
// Needs MONGODB_HOST, MONGODB_USER, MONGODB_PASSWORD, MONGODB_DB (MONGODB_AUTH_SOURCE optional)
// and SUPABASE_URL + SUPABASE_SECRET_KEY (service role; only for this script, never in the app).
import { MongoClient } from "mongodb";
import { createClient } from "@supabase/supabase-js";

const apply = process.argv.includes("--apply");
const env = (key) => process.env[key];

const PROFILE_COLUMNS = [
    "first_name", "last_name", "nicknames", "country", "location", "birthdate", "grade",
    "job_title", "volunteer_work", "hobbies", "learning", "translations",
];
const EXPERIENCE_COLUMNS = [
    "grade", "title", "company", "logo", "badge", "description", "location_city",
    "location_country", "location_type", "employment_type", "start", "end", "projects",
    "certifications", "skills", "translations",
];
const CONTACT_COLUMNS = [
    "address", "phone", "mail", "vcall", "linkedin", "github", "discord", "mastodon",
];

function pick(doc, columns, label) {
    const row = {};
    for (const column of columns) {
        if (doc[column] !== undefined) row[column] = doc[column];
    }
    const dropped = Object.keys(doc).filter((key) => key !== "_id" && !columns.includes(key));
    if (dropped.length) console.warn(`  ! ${label}: fields without a column are skipped: ${dropped.join(", ")}`);
    if ("translations" in row && row.translations == null) row.translations = {};
    return row;
}

function must(key) {
    const value = env(key);
    if (!value) throw new Error(`${key} isn't set.`);
    return value;
}

const params = new URLSearchParams({ serverSelectionTimeoutMS: "7000", directConnection: "true" });
if (env("MONGODB_AUTH_SOURCE")) params.set("authSource", env("MONGODB_AUTH_SOURCE"));

const dbName = must("MONGODB_DB");
const mongoUri =
    `mongodb://${encodeURIComponent(must("MONGODB_USER"))}:${encodeURIComponent(must("MONGODB_PASSWORD"))}` +
    `@${must("MONGODB_HOST")}/${encodeURIComponent(dbName)}?${params}`;

const supabase = createClient(must("SUPABASE_URL"), must("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
});

const mongo = await new MongoClient(mongoUri).connect();

try {
    const db = mongo.db(dbName);
    const [profileDoc, experienceDocs, contactDoc] = await Promise.all([
        db.collection("profile").findOne({}),
        db.collection("experience").find({}).sort({ start: -1 }).toArray(),
        db.collection("contact").findOne({}),
    ]);

    const profile = profileDoc ? { id: 1, ...pick(profileDoc, PROFILE_COLUMNS, "profile") } : null;
    const experience = experienceDocs.map((doc, i) => pick(doc, EXPERIENCE_COLUMNS, `experience[${i}]`));
    const contact = contactDoc ? { id: 1, ...pick(contactDoc, CONTACT_COLUMNS, "contact") } : null;

    console.log(`profile: ${profile ? 1 : 0}, experience: ${experience.length}, contact: ${contact ? 1 : 0}`);

    if (!apply) {
        console.log("Dry run. Re-run with --apply to write to Supabase.");
        process.exit(0);
    }

    const check = ({ error }, label) => {
        if (error) throw new Error(`${label}: ${error.message}`);
    };

    if (profile) check(await supabase.from("profile").upsert(profile), "profile");
    if (contact) check(await supabase.from("contact").upsert(contact), "contact");

    // Experience has no natural key: replace the whole table.
    check(await supabase.from("experience").delete().not("id", "is", null), "experience delete");
    if (experience.length) check(await supabase.from("experience").insert(experience), "experience insert");

    console.log("Done.");
} finally {
    await mongo.close();
}
