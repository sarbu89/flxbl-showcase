import type { ReactNode, SVGProps } from 'react';

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

function Svg({ size = 16, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** The Beacon mark: a light on a mast with two signal arcs and a baseline. */
export function BeaconMark({ size = 28, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false" {...rest}>
      <rect width="32" height="32" rx="7" fill="#0b0c0e" />
      <path d="M16 26V15" stroke="#f4f1e8" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
      <circle cx="16" cy="12" r="3" fill="#d7ff3f" />
      <path d="M9.6 18.4a9 9 0 0 1 0-12.8" stroke="#f4f1e8" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
      <path d="M22.4 18.4a9 9 0 0 0 0-12.8" stroke="#f4f1e8" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
      <path d="M6 26h20" stroke="#ff5a1f" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4.5v11M4.5 10h11" />
    </Svg>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6h12M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6M8.4 9v4M11.6 9v4" />
    </Svg>
  );
}

export function IconArrowLeft(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12.5 4.5 7 10l5.5 5.5M7 10h9" />
    </Svg>
  );
}

export function IconArrowUpRight(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 14 14 6M7.5 6H14v6.5" />
    </Svg>
  );
}

export function IconClose(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5 5 10 10M15 5 5 15" />
    </Svg>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="7" y="7" width="8.5" height="9" rx="1.5" />
      <path d="M12.5 7V5.5A1.5 1.5 0 0 0 11 4H5.5A1.5 1.5 0 0 0 4 5.5V11a1.5 1.5 0 0 0 1.5 1.5H7" />
    </Svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </Svg>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5 7.5 5 5 5-5" />
    </Svg>
  );
}

export function IconRefresh(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16 10a6 6 0 1 1-1.8-4.3M16 4v3.5h-3.5" />
    </Svg>
  );
}

export function IconSend(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16.5 3.5 9 11M16.5 3.5 11.5 16.5l-2.5-5.5-5.5-2.5 13-5Z" />
    </Svg>
  );
}

export function IconSignOut(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 4H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 16h3M13 13.5 16.5 10 13 6.5M16.5 10H8" />
    </Svg>
  );
}

export function IconInfo(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 9v4.5M10 6.5v.2" />
    </Svg>
  );
}

export function IconActivity(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M2.5 10.5h3l2-5.5 3.5 10 2.2-4.5h4.3" />
    </Svg>
  );
}

export function IconWifi(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 7.5a10 10 0 0 1 14 0M5.5 10.5a6 6 0 0 1 9 0M8 13.5a2.5 2.5 0 0 1 4 0M10 16.5v.2" />
    </Svg>
  );
}
