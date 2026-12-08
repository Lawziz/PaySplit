import { PageHeading } from "@/components/page-heading";
import { WalletForm } from "@/components/wallet-form";

export default function NewWalletPage() {
  return <><PageHeading title="Create a wallet" description="Add a destination for your salary allocations."/><WalletForm/></>;
}