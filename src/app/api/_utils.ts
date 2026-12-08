import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function apiUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({error:"Unauthorised"},{status:401}) };
  return { supabase, user };
}
export function badRequest(message:string,status=400) {
  return NextResponse.json({error:message},{status});
}