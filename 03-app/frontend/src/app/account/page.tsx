import type { Metadata } from "next";
import { AccountProfileView } from "@/features/account/AccountProfileView";

export const metadata: Metadata = {
  title: "Akun Saya",
  description: "Profil pelanggan, progres EXP Member VIP, dan keamanan akun Kofu.",
};

export default function AccountPage() {
  return <AccountProfileView />;
}
