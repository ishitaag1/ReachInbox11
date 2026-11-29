import { useState } from 'react';
import { initials } from '../../lib/format';

const SIZES = { sm: 'size-7 text-[10px]', md: 'size-8 text-xs', lg: 'size-10 text-sm' } as const;

export function Avatar({ name, src, size = 'md' }: { name: string; src?: string | null; size?: keyof typeof SIZES }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${SIZES[size]} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span className={`${SIZES[size]} inline-flex shrink-0 items-center justify-center rounded-full bg-brand-500 font-semibold text-white`}>
      {initials(name)}
    </span>
  );
}
