"use client";

import { plugins } from "@/lib/content";
import { CatalogSection } from "./catalog-section";

export function Plugins() {
  return (
    <CatalogSection
      id="plugins"
      title="Plugins"
      subtitle="Premiere Pro automation & MCP plugins · instant checkout via UPI"
      items={plugins}
      divider
    />
  );
}
