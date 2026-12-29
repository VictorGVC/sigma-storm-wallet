import { isTestAuthEnabled } from "@/adapters/container";
import { PortfolioWorkspace } from "./components/PortfolioWorkspace";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <PortfolioWorkspace testAuthEnabled={isTestAuthEnabled()} />;
}
