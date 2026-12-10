import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { parseBearerToken } from "@/lib/auth-bearer";
import { createClient } from "@/lib/supabase/server";

export async function apiUser() {
  const authorization = (await headers()).get("authorization");
  if (authorization) {
    const token = parseBearerToken(authorization);
    if (!token) return { response: NextResponse.json({error:"Unauthorised"},{status:401}) };

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Supabase public environment variables are missing.");

    const authClient = createSupabaseClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: { user }, error } = await authClient.auth.getUser(token);
    if (error || !user) return { response: NextResponse.json({error:"Unauthorised"},{status:401}) };

    const supabase = createSupabaseClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      accessToken: async () => token,
    });
    return { supabase, user };
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({error:"Unauthorised"},{status:401}) };
  return { supabase, user };
}
export function badRequest(message:string,status=400) {
  return NextResponse.json({error:message},{status});
}