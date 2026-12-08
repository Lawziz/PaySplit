import {z} from "zod";
import {apiUser,badRequest} from "@/app/api/_utils";
const schema=z.object({country:z.string().length(2),phone:z.string().trim().min(7).max(24),expectedSalaryDay:z.union([z.coerce.number().int().min(1).max(31),z.null()])});
export async function PATCH(req:Request){const a=await apiUser();if("response" in a)return a.response;const p=schema.safeParse(await req.json().catch(()=>null));if(!p.success)return badRequest(p.error.issues[0]?.message||"Invalid profile.");
 const {error}=await a.supabase.from("profiles").update({country:p.data.country,phone:p.data.phone,expected_salary_day:p.data.expectedSalaryDay,updated_at:new Date().toISOString()}).eq("id",a.user.id);if(error)return badRequest(error.message,500);return Response.json({ok:true});}