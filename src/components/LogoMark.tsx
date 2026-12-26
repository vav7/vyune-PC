import { createUniqueId } from 'solid-js';

export function LogoMark(props: { size?: number; class?: string }) {
  const size = () => props.size ?? 24;
  const gid = `vy-logo-${createUniqueId().replace(/:/g, '')}`;

  return (
    <svg
      width={size()}
      height={size()}
      viewBox="0 0 68 64"
      fill="none"
      aria-hidden="true"
      class={props.class}
    >
      <defs>
        <linearGradient id={gid} x1="8" y1="10" x2="60" y2="52" gradientUnits="userSpaceOnUse">
          <stop stop-color="#8b8e9a" />
          <stop offset=".22" stop-color="#f5f5f7" />
          <stop offset=".42" stop-color="#a5a6ad" />
          <stop offset=".54" stop-color="#ffffff" />
          <stop offset=".75" stop-color="#7d7f88" />
          <stop offset="1" stop-color="#dcdce0" />
        </linearGradient>
      </defs>
      <g transform="translate(0 1) scale(1 1.05)">
        <path
          d="M5 7h13c8 0 12 3.6 16 12l10 21 10-21c4-8.4 8-12 16-12H58c-4 0-6.2 2.2-9 8l-5 10-5-10c-2.8-5.8-5-8-9-8H5z"
          fill={`url(#${gid})`}
        />
        <path d="m29 17 8 17-4 8-12-24c2.8 0 5.3-.4 8 1Z" fill="#141419" opacity=".76" />
      </g>
    </svg>
  );
}
