interface NexusLogoProps {
  className?: string;
}

export function NexusLogo({ className = 'w-7 h-7' }: NexusLogoProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="nexus-bezel" x1="3" y1="3" x2="33" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.45" />
          <stop offset="50%" stopColor="#3B82F6" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#1E293B" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id="nexus-ribbon" x1="10" y1="9" x2="26" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
      </defs>

      <rect
        x="2.25"
        y="2.25"
        width="31.5"
        height="31.5"
        rx="9.5"
        className="fill-white/75 dark:fill-slate-900/80"
        stroke="url(#nexus-bezel)"
        strokeWidth="1.25"
      />

      <path
        d="M11.25 25V12.2C11.25 11.42 12.18 11.02 12.74 11.56L23.26 21.64C23.82 22.18 24.75 21.78 24.75 21V11"
        stroke="url(#nexus-ribbon)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M24.75 21V25"
        className="stroke-slate-800 dark:stroke-slate-200"
        strokeWidth="2.1"
        strokeLinecap="round"
      />

      <circle cx="11.25" cy="11.25" r="1.65" fill="#2563EB" />
      <circle cx="24.75" cy="24.75" r="1.65" className="fill-slate-800 dark:fill-slate-100" />
    </svg>
  );
}
