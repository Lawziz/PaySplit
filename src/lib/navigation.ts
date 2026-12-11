import {
  ArrowLeftRight, Bell, CreditCard, GitBranch, LayoutDashboard, Settings, ShieldCheck, Users, Wallet,
} from "lucide-react";

export const primaryNavigation = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/wallets", label: "Wallets", icon: Wallet },
  { href: "/beneficiaries", label: "Beneficiaries", icon: Users },
  { href: "/rules", label: "Split rules", icon: GitBranch },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/salary-account", label: "Salary account", icon: CreditCard },
];

export const preferenceNavigation = [
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/admin", label: "Admin", icon: ShieldCheck },
];
