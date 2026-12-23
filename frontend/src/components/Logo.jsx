import { useId } from 'react'

/**
 * NexusAI mark: a bold "N" drawn as a single stroke with a champagne-to-antique-gold
 * gradient. useId() gives every instance its own gradient id, so several logos
 * on one page never clash.
 */
export default function Logo({ size = 32, className = '' }) {
  const gradientId = useId()

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="NexusAI logo"
    >
      <defs>
        <linearGradient id={gradientId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ddc18a" />
          <stop offset="1" stopColor="#ae7f39" />
        </linearGradient>
      </defs>
      <path
        d="M14 50V14l36 36V14"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
