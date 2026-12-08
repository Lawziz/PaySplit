import { PageHeading } from "@/components/page-heading";
import { BeneficiaryForm } from "@/components/beneficiary-form";
export default function NewBeneficiaryPage(){return <><PageHeading title="Add beneficiary" description="Save a bank recipient. Saving details does not initiate a payment."/><BeneficiaryForm/></>;}