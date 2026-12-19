import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before updating schools");
}

const resourceId = "4b292323-9fcc-41f8-814b-3c7b19cf14b3";
const pageSize = 1000;
const schools = [];
let offset = 0;
let total;

do {
  const url = new URL("https://catalogue.data.govt.nz/api/3/action/datastore_search");
  url.searchParams.set("resource_id", resourceId);
  url.searchParams.set("fields", "School_Id,Org_Name,Add1_City,Status");
  url.searchParams.set("limit", String(pageSize));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("sort", "School_Id asc");
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`School directory returned ${response.status}`);
  const data = await response.json();
  if (!data.success || !Array.isArray(data.result?.records) || !Number.isInteger(data.result.total)) {
    throw new Error("School directory returned an invalid response");
  }
  const records = data.result.records;
  total = data.result.total;
  if (records.length === 0 && offset < total) throw new Error("School directory returned an incomplete response");
  for (const record of records) {
    if (typeof record.Status !== "string") throw new Error("School directory returned an invalid status");
    if (record.Status !== "Open") continue;
    if (!record.School_Id || typeof record.Org_Name !== "string" || !record.Org_Name.trim() ||
        (record.Add1_City !== null && typeof record.Add1_City !== "string")) {
      throw new Error("School directory returned an invalid school");
    }
    schools.push({
      id: Number(record.School_Id),
      name: record.Org_Name.trim(),
      city: record.Add1_City?.trim() || "",
    });
  }
  offset += records.length;
} while (offset < total);

if (schools.length < 1000 || schools.some((school) => !Number.isSafeInteger(school.id) || school.id <= 0) ||
    new Set(schools.map((school) => school.id)).size !== schools.length) {
  throw new Error("School directory returned an incomplete list or invalid school IDs");
}
const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const { data, error } = await supabase.rpc("replace_nz_schools", { schools });
if (error) throw new Error(`Failed to update schools: ${error.message}`);
if (data !== schools.length) throw new Error(`School count mismatch: expected ${schools.length}, got ${data}`);
console.log(`Updated ${data} open schools.`);
