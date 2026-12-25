import type { Metadata } from "next";
import { AddressesView } from "@/features/account/AddressesView";

export const metadata: Metadata = {
  title: "Buku Alamat",
  description: "Kelola alamat pengiriman beserta kecamatan dan kode pos akun Kofu Anda.",
};

export default function AccountAddressesPage() {
  return <AddressesView />;
}
