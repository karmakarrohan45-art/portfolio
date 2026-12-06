"use client";

import { useState } from "react";
import type { EditingPreset, VideoProject } from "@/lib/content";
import { Lightbox } from "./lightbox";
import { PresetCard } from "./preset-card";
import { Reveal } from "./reveal";

function toVideoProject(preset: EditingPreset, duration?: string): VideoProject {
  return {
    id: preset.id,
    title: preset.title,
    client: preset.software,
    year: "2026",
    duration: duration ?? "Preview",
    resolution: preset.resolution ?? "1920×1080",
    src: preset.previewSrc ?? "",
    description: preset.description,
    tags: preset.tags,
  };
}

type CatalogSectionProps = {
  id: string;
  title: string;
  subtitle: string;
  items: EditingPreset[];
  divider?: boolean;
};

export function CatalogSection({
  id,
  title,
  subtitle,
  items,
  divider = false,
}: CatalogSectionProps) {
  const [active, setActive] = useState<VideoProject | null>(null);

  const handleWatch = (preset: EditingPreset, duration?: string) => {
    if (!preset.previewSrc) return;
    setActive(toVideoProject(preset, duration));
  };

  return (
    <section
      id={id}
      className={`${divider ? "border-t border-white/8 " : ""}px-6 py-20 sm:px-8 sm:py-24`}
    >
      <div className="mx-auto max-w-6xl">
        <Reveal className="mb-10">
          <h2 className="text-3xl font-extrabold sm:text-4xl">{title}</h2>
          <p className="mt-2 text-sm text-mist-400">{subtitle}</p>
        </Reveal>

        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, i) => (
            <Reveal key={item.id} delay={i * 90} className="h-full">
              <PresetCard preset={item} onWatch={handleWatch} />
            </Reveal>
          ))}
        </div>
      </div>

      <Lightbox project={active} onClose={() => setActive(null)} />
    </section>
  );
}
