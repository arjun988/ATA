import type { Metadata } from "next";
import { MarketingHome } from "@/components/marketing/marketing-home";

export const metadata: Metadata = {
  title: "A.T.A. — AI for legal research, review and drafting.",
  description:
    "A.T.A. brings research, document analysis and drafting into one AI workspace for law firms, legal teams and individuals.",
};

export default function Home() {
  return <MarketingHome />;
}
