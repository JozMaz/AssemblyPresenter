"use client";

import Image from "next/image";
import { clampZoom, mediaUrl } from "../lib/graphics";

interface GraphicFrameProps {
  file: string;
  zoom: number;
  sizes: string;
  eager?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export default function GraphicFrame({
  file,
  zoom,
  sizes,
  eager = false,
  className = "",
  children,
}: GraphicFrameProps) {
  const scale = clampZoom(zoom);
  const offset = `${50 - 50 * scale}%`;
  const size = `${100 * scale}%`;
  return (
    <div
      className={`relative aspect-video bg-black overflow-hidden ${className}`}
    >
      <div
        className="absolute"
        style={{ left: offset, top: offset, width: size, height: size }}
      >
        <Image
          src={mediaUrl(file)}
          alt=""
          fill
          unoptimized
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          draggable={false}
          className="object-contain select-none"
        />
      </div>
      {children}
    </div>
  );
}
