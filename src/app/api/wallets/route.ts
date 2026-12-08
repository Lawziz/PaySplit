import {NextResponse} from "next/server";
import {z} from "zod";
import {apiUser,badRequest} from "@/app/api/_utils";
import {nairaToKobo} from "@/lib/money";

const schema=z.object({name:z.string().trim().min(1).max(60),category:z.enum(["Savings","Emergency","Rent","Bills","Education","Travel","Investment","Other"]),description:z.string().max(240).nullable().optional(),targetAmount:z.union([z.string(),z.number()]).nullable().optional()});
export async function GET(){const auth=await apiUser();if("response" in auth)return auth.response;const {data,error}=await auth.supabase.from("wallets").select("*").eq("user_id",auth.user.id).is("archived_at",null);if(error)return badRequest(error.message,500);return NextResponse.json({data});}
export async function POST(req:Request){
 const auth=await apiUser();if("response" in auth)return auth.response;
 const parsed=schema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return badRequest(parsed.error.issues[0]?.message||"Invalid wallet details.");
 const d=parsed.data;let target_kobo:number|null=null;
 try{if(d.targetAmount!==null&&d.targetAmount!==undefined&&d.targetAmount!=="")target_kobo=nairaToKobo(d.targetAmount);}catch{return badRequest("Enter a valid positive target amount.");}
 if(target_kobo!==null&&target_kobo<=0)return badRequest("Target amount must be positive.");
 const {data,error}=await auth.supabase.from("wallets").insert({user_id:auth.user.id,name:d.name,category:d.category,description:d.description||null,target_kobo}).select("id").single();
 if(error)return badRequest(error.message,500);return NextResponse.json({id:data.id},{status:201});
}