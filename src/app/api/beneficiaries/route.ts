import {NextResponse} from "next/server";
import {z} from "zod";
import {apiUser,badRequest} from "@/app/api/_utils";
import {encryptKycIdentifier} from "@/lib/kyc/crypto";
const schema=z.object({name:z.string().trim().min(1).max(100),category:z.enum(["Family","Personal","Rent","Utilities","Education","Bills","Other"]),bankName:z.string().trim().min(1).max(100),bankCode:z.string().trim().min(1).max(20),accountNumber:z.string().regex(/^[0-9]{10}$/),narration:z.string().max(100).optional().nullable()});
export async function GET(){const a=await apiUser();if("response" in a)return a.response;const {data,error}=await a.supabase.from("beneficiaries").select("id,name,category,bank_name,account_number_masked,created_at").eq("user_id",a.user.id).is("archived_at",null);if(error)return badRequest(error.message,500);return NextResponse.json({data});}
export async function POST(req:Request){const a=await apiUser();if("response" in a)return a.response;const p=schema.safeParse(await req.json().catch(()=>null));if(!p.success)return badRequest(p.error.issues[0]?.message||"Invalid beneficiary.");
 const d=p.data;const masked=`******${d.accountNumber.slice(-4)}`;
 let encrypted:string;try{encrypted=encryptKycIdentifier(d.accountNumber);}catch{return badRequest("Secure beneficiary account storage is not configured.",503);}
 const {data,error}=await a.supabase.from("beneficiaries").insert({user_id:a.user.id,name:d.name,category:d.category,bank_name:d.bankName,bank_code:d.bankCode,account_number_encrypted:encrypted,account_number_masked:masked,narration:d.narration||null,verification_status:"unverified"}).select("id").single();
 if(error)return badRequest(error.message,500);return NextResponse.json({id:data.id},{status:201});
}