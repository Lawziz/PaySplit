import crypto from "node:crypto";
import {serverEnv} from "@/lib/env";

/**
 * Signature verification endpoint. Event persistence and financial processing
 * must be enabled only after the Paystack product, event types and reconciliation
 * contract have been verified for the actual account. This route does not infer
 * salary from an arbitrary successful charge.
 */
export async function POST(req:Request){
 const secret=serverEnv.PAYSTACK_WEBHOOK_SECRET;
 if(!secret)return Response.json({error:"Webhook is not configured."},{status:503});
 const raw=await req.text();
 const signature=req.headers.get("x-paystack-signature");
 if(!signature)return Response.json({error:"Missing webhook signature."},{status:401});
 const expected=crypto.createHmac("sha512",secret).update(raw).digest("hex");
 const a=Buffer.from(signature);const b=Buffer.from(expected);
 if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return Response.json({error:"Invalid webhook signature."},{status:401});
 // TODO: persist the verified event idempotently, fetch authoritative provider
 // status, identify qualifying salary credits, then invoke the transactional
 // ledger + split processor. Never process directly from untrusted event fields.
 return Response.json({received:true,processing:"disabled_until_provider_mapping_is_configured"});
}