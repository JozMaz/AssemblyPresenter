"use client";

import { useId } from "react";

interface AppLogoProps {
  className?: string;
  animated?: boolean;
}

export default function AppLogo({ className, animated = false }: AppLogoProps) {
  const id = useId().replace(/:/g, "");
  const bg = `${id}-bg`;
  const screen = `${id}-screen`;
  const glow = `${id}-glow`;
  const clip = `${id}-clip`;
  const anim = (name: string) => (animated ? name : undefined);

  return (
    <svg
      viewBox="100 100 824 824"
      className={className}
      aria-hidden
    >
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#312e81" />
          <stop offset="1" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id={screen} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e0e7ff" />
        </linearGradient>
        <radialGradient id={glow} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#a5b4fc" stopOpacity="0.55" />
          <stop offset="1" stopColor="#a5b4fc" stopOpacity="0" />
        </radialGradient>
        <clipPath id={clip}>
          <rect x="100" y="100" width="824" height="824" rx="185" />
        </clipPath>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="185" fill={`url(#${bg})`} />
      <g clipPath={`url(#${clip})`}>
        <ellipse
          cx="512"
          cy="420"
          rx="420"
          ry="300"
          fill={`url(#${glow})`}
          className={anim("logo-glow")}
        />
        <rect x="232" y="225" width="560" height="330" rx="40" fill={`url(#${screen})`} />
        <g fill="#4f46e5" opacity="0.75">
          <rect x="312" y="305" width="400" height="30" rx="15" className={anim("logo-line logo-line-1")} />
          <rect x="342" y="375" width="340" height="30" rx="15" className={anim("logo-line logo-line-2")} />
          <rect x="382" y="445" width="260" height="30" rx="15" className={anim("logo-line logo-line-3")} />
        </g>
        <g fill="#818cf8">
          <circle cx="272" cy="745" r="50" />
          <rect x="192" y="805" width="160" height="200" rx="80" />
          <circle cx="752" cy="745" r="50" />
          <rect x="672" y="805" width="160" height="200" rx="80" />
        </g>
        <g fill="#a5b4fc">
          <circle cx="392" cy="720" r="54" />
          <rect x="306" y="784" width="172" height="220" rx="86" />
          <circle cx="632" cy="720" r="54" />
          <rect x="546" y="784" width="172" height="220" rx="86" />
        </g>
        <g fill="#e0e7ff">
          <circle cx="512" cy="705" r="58" />
          <rect x="420" y="773" width="184" height="240" rx="92" />
        </g>
      </g>
    </svg>
  );
}
