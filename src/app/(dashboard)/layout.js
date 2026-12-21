import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import DashboardShell from "./components/DashboardShell";

export const metadata = {
  title: "Wardal Inventory",
  description: "Sistem Manajemen Inventaris Gudang",
  icons: {
    icon: [
      { url: "/images/wardal-icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/images/wardal-icon.svg",
    apple: "/images/wardal-icon.svg",
  },
};
export default async function DashboardLayout({ children }) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  return (
    <DashboardShell session={session}>
      {children}
    </DashboardShell>
  );
}
