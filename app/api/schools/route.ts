import { NextResponse } from "next/server";
import getSupabaseServerClient from "../../lib/supabaseServer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();
    const schools: Array<{ id: number; name: string; city: string }> = [];
    const pageSize = 1000;

    while (true) {
      const { data, error } = await supabase
        .from("nz_schools")
        .select("id, name, city")
        .order("name")
        .order("id")
        .range(schools.length, schools.length + pageSize - 1);
      if (error) throw new Error(error.message);
      if (!data) throw new Error("School query returned no data");
      schools.push(...data);
      if (data.length < pageSize) break;
    }

    if (schools.length === 0) throw new Error("The school directory has not been populated");
    return NextResponse.json({ schools });
  } catch (error) {
    console.error("[schools] Unable to load the school directory", error);
    return NextResponse.json({ error: "School list is unavailable. Please try again or choose Other / homeschool." }, { status: 503 });
  }
}
