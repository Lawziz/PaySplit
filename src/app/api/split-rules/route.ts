import {NextResponse} from "next/server";
import {z} from "zod";
import {apiUser,badRequest} from "@/app/api/_utils";
import {nairaToKobo} from "@/lib/money";
const schema=z.object({name:z.string().trim().min(1).max(60),destinationType:z.enum(["wallet","beneficiary"]),destinationId:z.string().uuid(),method:z.enum(["fixed","percentage"]),value:z.union([z.string(),z.number()]),priority:z.coerce.number().int().min(1).max(10)});
export async function GET(){const a=await apiUser();if("response" in a)return a.response;const {data,error}=await a.supabase.from("split_rules").select("*").eq("user_id",a.user.id).order("priority").order("created_at");if(error)return badRequest(error.message,500);return NextResponse.json({data});}
export async function POST(req:Request){const a=await apiUser();if("response" in a)return a.response;const p=schema.safeParse(await req.json().catch(()=>null));if(!p.success)return badRequest(p.error.issues[0]?.message||"Invalid rule.");
 const d=p.data;const raw=String(d.value).trim();
 let allocation_value:number|string;
 if(d.method==="fixed"){try{allocation_value=nairaToKobo(raw);}catch{return badRequest("Enter a valid positive amount with no more than two decimal places.");}if(allocation_value<=0)return badRequest("Allocation value must be greater than zero.");}
 else{if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return badRequest("Enter a valid percentage with no more than two decimal places.");const [whole,fraction=""]=raw.split(".");const basisPoints=BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,"0")||"0");if(basisPoints<=BigInt(0))return badRequest("Allocation value must be greater than zero.");if(basisPoints>BigInt(10000))return badRequest("Percentage cannot exceed 100.");allocation_value=raw;}
 const table=d.destinationType==="wallet"?"wallets":"beneficiaries";
 const {data:destination,error:destError}=await a.supabase.from(table).select("id").eq("id",d.destinationId).eq("user_id",a.user.id).is("archived_at",null).maybeSingle();
 if(destError||!destination)return badRequest("Choose a destination that belongs to your account.");
 const {data:existing}=await a.supabase.from("split_rules").select("id").eq("user_id",a.user.id).eq("destination_type",d.destinationType).eq("destination_id",d.destinationId).maybeSingle();
 if(existing)return badRequest("This destination already has a split rule. Reconfigure the existing rule instead.",409);
 const {data,error}=await a.supabase.from("split_rules").insert({user_id:a.user.id,name:d.name,destination_type:d.destinationType,destination_id:d.destinationId,allocation_method:d.method,allocation_value,priority:d.priority,status:"draft"}).select("id").single();
 if(error)return badRequest(error.message,500);return NextResponse.json({id:data.id},{status:201});
}