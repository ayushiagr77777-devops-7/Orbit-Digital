/** Original Orbit Digital wordmark: a ring crossing the "O". */
export function Logo({
  className = '',
  tone = 'light',
}: {
  className?: string;
  tone?: 'light' | 'dark';
}) {
  const text = tone === 'light' ? '#FFFFFF' : '#0B1026';
  return (
    <svg viewBox="0 0 190 44" className={className} role="img" aria-label="Orbit Digital">
      <title>Orbit Digital</title>
      <circle cx="22" cy="22" r="12" fill="none" stroke={text} strokeWidth="5.5" />
      <ellipse
        cx="22"
        cy="22"
        rx="21"
        ry="7.5"
        fill="none"
        stroke="#FFB020"
        strokeWidth="3"
        transform="rotate(-20 22 22)"
      />
      <text
        x="48"
        y="25"
        fontFamily="Inter Variable, Inter, system-ui, sans-serif"
        fontSize="22"
        fontWeight="700"
        letterSpacing="1.5"
        fill={text}
      >
        RBIT
      </text>
      <text
        x="49"
        y="39"
        fontFamily="Inter Variable, Inter, system-ui, sans-serif"
        fontSize="10.5"
        fontWeight="500"
        letterSpacing="5.4"
        fill={tone === 'light' ? '#9FB3FF' : '#3D5AFE'}
      >
        DIGITAL
      </text>
    </svg>
  );
}
