"use client";

import { presets } from "@/lib/content";
import { CatalogSection } from "./catalog-section";

export function Presets() {
  return (
    <CatalogSection
      id="presets"
      title="Editing Presets"
      subtitle="Ready-to-use presets & templates · instant checkout via UPI"
      items={presets}
    />
  );
}
