interface BrandMarkProps {
  size?: number;
  variant?: 'green' | 'amber';
  className?: string;
}

export function BrandMark({ size = 36, variant = 'green', className = '' }: BrandMarkProps) {
  const bg = variant === 'amber' ? '#F2A93B' : '#0B5D4B';
  const bookFill = '#FFFFFF';
  const linePrimary = '#0B5D4B';
  const lineAccent = variant === 'amber' ? '#10211C' : '#F2A93B';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="হিসাবনামা লোগো"
    >
      <rect width="64" height="64" rx="14" fill={bg} />
      <path
        d="M15 21C15 19.3431 16.3431 18 18 18H29.5C30.8807 18 32 19.1193 32 20.5V45.5C32 44.3954 31.1046 43.5 30 43.5H18C16.3431 43.5 15 42.1569 15 40.5V21Z"
        fill={bookFill}
      />
      <path
        d="M49 21C49 19.3431 47.6569 18 46 18H34.5C33.1193 18 32 19.1193 32 20.5V45.5C32 44.3954 32.8954 43.5 34 43.5H46C47.6569 43.5 49 42.1569 49 40.5V21Z"
        fill={bookFill}
      />
      <rect x="19" y="24" width="8.5" height="2.4" rx="1.2" fill={linePrimary} />
      <rect x="19" y="30" width="8.5" height="2.4" rx="1.2" fill={linePrimary} />
      <rect x="19" y="36" width="8.5" height="2.4" rx="1.2" fill={lineAccent} />
      <rect x="36.5" y="24" width="8.5" height="2.4" rx="1.2" fill={linePrimary} />
      <rect x="36.5" y="30" width="8.5" height="2.4" rx="1.2" fill={linePrimary} />
      <rect x="36.5" y="36" width="8.5" height="2.4" rx="1.2" fill={lineAccent} />
    </svg>
  );
}
