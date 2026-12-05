interface NexusAvatarProps {
  customPhotoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  isActive?: boolean;
  alt?: string;
}

const SIZE_CLASSES = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-20 h-20',
};

export function NexusAvatar({
  customPhotoUrl,
  size = 'md',
  isActive = false,
  alt = 'Avatar de Nexus',
}: NexusAvatarProps) {
  const sizeClass = SIZE_CLASSES[size];

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden shrink-0 flex items-center justify-center relative border ${
        isActive
          ? 'border-blue-400 ring-2 ring-blue-500/40'
          : 'border-white/75 dark:border-white/20'
      } bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 shadow-md`}
    >
      {customPhotoUrl ? (
        <img
          src={customPhotoUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full" aria-label={alt}>
          <defs>
            <linearGradient id="char-body" x1="12" y1="10" x2="52" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <linearGradient id="char-visor" x1="16" y1="22" x2="48" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
          </defs>

          {/* Subtle ambient dome */}
          <rect width="64" height="64" fill="url(#char-body)" />

          {/* Tiny acoustic antenna node */}
          <line x1="32" y1="7" x2="32" y2="14" stroke="#93C5FD" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="32" cy="6.5" r="2.5" fill="#E0F2FE" />

          {/* Character head */}
          <rect
            x="12"
            y="14"
            width="40"
            height="34"
            rx="15"
            fill="#F8FAFC"
            fillOpacity="0.94"
          />

          {/* Side acoustic ear pods */}
          <rect x="7" y="25" width="5" height="12" rx="2.5" fill="#60A5FA" />
          <rect x="52" y="25" width="5" height="12" rx="2.5" fill="#60A5FA" />

          {/* Glass visor */}
          <rect x="17" y="22" width="30" height="18" rx="9" fill="url(#char-visor)" />

          {/* Expressive eyes */}
          <ellipse
            cx="25.5"
            cy="31"
            rx="2.6"
            ry={isActive ? '3.8' : '3.2'}
            fill="#60A5FA"
          />
          <ellipse
            cx="38.5"
            cy="31"
            rx="2.6"
            ry={isActive ? '3.8' : '3.2'}
            fill="#60A5FA"
          />
          <circle cx="24.8" cy="29.8" r="0.9" fill="#FFFFFF" />
          <circle cx="37.8" cy="29.8" r="0.9" fill="#FFFFFF" />

          {/* Friendly subtle smile */}
          <path
            d="M28.5 35.5C29.7 36.8 34.3 36.8 35.5 35.5"
            stroke="#93C5FD"
            strokeWidth="1.7"
            strokeLinecap="round"
          />

          {/* Shoulders silhouette */}
          <path
            d="M17 64C18 54 24 50 32 50C40 50 46 54 47 64"
            fill="#E2E8F0"
            fillOpacity="0.9"
          />
        </svg>
      )}
    </div>
  );
}

export async function resizeAvatarImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Imagen no válida.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}
