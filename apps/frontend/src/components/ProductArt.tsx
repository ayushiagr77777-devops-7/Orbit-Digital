import type { ReactNode } from 'react';

// Original flat illustrations. No photos, no brand logos, nothing borrowed.
const INK = '#0B1026';
const BODY = '#1E2749';
const BLUE = '#3D5AFE';
const AMBER = '#FFB020';
const SCREEN = '#9FB3FF';
const SOFT = '#E7EBFF';

const BACKGROUNDS = [
  ['#EEF1FF', '#DDE3FF'],
  ['#FFF3DC', '#FFE2A8'],
  ['#E7F6EE', '#C6EBD7'],
];

const shapes: Record<string, () => ReactNode> = {
  phone: () => (
    <g>
      <rect x="150" y="40" width="100" height="200" rx="16" fill={INK} />
      <rect x="157" y="52" width="86" height="176" rx="9" fill={SCREEN} />
      <rect x="168" y="66" width="64" height="30" rx="6" fill="#fff" opacity=".7" />
      <circle cx="180" cy="120" r="9" fill={BLUE} />
      <circle cx="200" cy="120" r="9" fill={AMBER} />
      <circle cx="220" cy="120" r="9" fill={BODY} />
      <rect x="170" y="145" width="60" height="8" rx="4" fill="#fff" opacity=".6" />
      <rect x="170" y="162" width="40" height="8" rx="4" fill="#fff" opacity=".6" />
      <circle cx="200" cy="46" r="2.5" fill={BODY} />
    </g>
  ),
  laptop: () => (
    <g>
      <rect x="105" y="62" width="190" height="125" rx="9" fill={INK} />
      <rect x="114" y="71" width="172" height="107" rx="4" fill={SCREEN} />
      <rect x="126" y="84" width="70" height="46" rx="5" fill="#fff" opacity=".75" />
      <rect x="206" y="84" width="68" height="14" rx="4" fill="#fff" opacity=".55" />
      <rect x="206" y="106" width="50" height="14" rx="4" fill={BLUE} opacity=".8" />
      <path d="M70 196 H330 L318 214 H82 Z" fill={BODY} />
      <rect x="170" y="196" width="60" height="6" rx="3" fill={INK} />
    </g>
  ),
  tv: () => (
    <g>
      <rect x="62" y="55" width="276" height="160" rx="9" fill={INK} />
      <rect x="70" y="63" width="260" height="144" rx="4" fill={SCREEN} />
      <path d="M70 175 L140 120 L185 158 L235 100 L330 185 V207 H70Z" fill={BLUE} opacity=".55" />
      <circle cx="285" cy="98" r="14" fill={AMBER} />
      <rect x="170" y="215" width="60" height="14" fill={BODY} />
      <rect x="140" y="229" width="120" height="8" rx="4" fill={INK} />
    </g>
  ),
  earbuds: () => (
    <g>
      <rect x="120" y="120" width="160" height="110" rx="34" fill={BODY} />
      <path d="M120 165 H280" stroke={INK} strokeWidth="4" />
      <circle cx="200" cy="165" r="6" fill={AMBER} />
      <g transform="rotate(-18 165 80)">
        <ellipse cx="165" cy="70" rx="22" ry="28" fill="#fff" stroke={INK} strokeWidth="5" />
        <rect
          x="157"
          y="88"
          width="14"
          height="46"
          rx="7"
          fill="#fff"
          stroke={INK}
          strokeWidth="5"
        />
      </g>
      <g transform="rotate(18 235 80)">
        <ellipse cx="235" cy="70" rx="22" ry="28" fill="#fff" stroke={INK} strokeWidth="5" />
        <rect
          x="229"
          y="88"
          width="14"
          height="46"
          rx="7"
          fill="#fff"
          stroke={INK}
          strokeWidth="5"
        />
      </g>
    </g>
  ),
  headphones: () => (
    <g>
      <path
        d="M110 170 V140 A90 90 0 0 1 290 140 V170"
        fill="none"
        stroke={INK}
        strokeWidth="14"
        strokeLinecap="round"
      />
      <rect x="88" y="150" width="46" height="84" rx="20" fill={BODY} />
      <rect x="266" y="150" width="46" height="84" rx="20" fill={BODY} />
      <rect x="98" y="166" width="14" height="52" rx="7" fill={AMBER} />
      <rect x="288" y="166" width="14" height="52" rx="7" fill={AMBER} />
    </g>
  ),
  speaker: () => (
    <g>
      <rect x="95" y="105" width="210" height="95" rx="40" fill={BODY} />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <circle key={i} cx={135 + i * 22} cy="152" r="7" fill={SCREEN} opacity=".85" />
      ))}
      <circle cx="200" cy="125" r="4" fill={AMBER} />
      <rect x="95" y="190" width="210" height="10" rx="5" fill={INK} />
    </g>
  ),
  console: () => (
    <g>
      <path
        d="M170 40 Q200 28 230 40 V225 Q200 240 170 225Z"
        fill="#fff"
        stroke={INK}
        strokeWidth="6"
      />
      <path
        d="M160 50 Q150 130 160 215"
        stroke={INK}
        strokeWidth="9"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M240 50 Q250 130 240 215"
        stroke={INK}
        strokeWidth="9"
        fill="none"
        strokeLinecap="round"
      />
      <rect x="192" y="70" width="16" height="70" rx="8" fill={SOFT} />
      <circle cx="200" cy="170" r="9" fill={BLUE} />
      <circle cx="200" cy="198" r="5" fill={AMBER} />
    </g>
  ),
  controller: () => (
    <g>
      <path
        d="M100 120 Q110 95 150 95 H250 Q290 95 300 120 L320 190 Q326 220 300 220 Q282 220 272 200 L262 180 H138 L128 200 Q118 220 100 220 Q74 220 80 190Z"
        fill={BODY}
      />
      <rect x="125" y="125" width="34" height="10" rx="3" fill={SCREEN} />
      <rect x="137" y="113" width="10" height="34" rx="3" fill={SCREEN} />
      <circle cx="255" cy="118" r="8" fill={AMBER} />
      <circle cx="278" cy="136" r="8" fill={BLUE} />
      <circle cx="232" cy="136" r="8" fill="#fff" />
      <circle cx="255" cy="154" r="8" fill={SCREEN} />
      <circle cx="170" cy="162" r="14" fill={INK} />
      <circle cx="230" cy="162" r="14" fill={INK} />
    </g>
  ),
  watch: () => (
    <g>
      <rect x="168" y="22" width="64" height="62" rx="10" fill={BODY} />
      <rect x="168" y="196" width="64" height="62" rx="10" fill={BODY} />
      <rect x="146" y="80" width="108" height="124" rx="30" fill={INK} />
      <rect x="156" y="90" width="88" height="104" rx="22" fill={SCREEN} />
      <circle cx="200" cy="140" r="30" fill="none" stroke={BLUE} strokeWidth="7" />
      <path
        d="M200 140 V120 M200 140 L215 148"
        stroke={INK}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <rect x="254" y="118" width="8" height="26" rx="4" fill={AMBER} />
    </g>
  ),
  band: () => (
    <g>
      <rect x="180" y="20" width="40" height="95" rx="14" fill={BODY} />
      <rect x="180" y="185" width="40" height="95" rx="14" fill={BODY} />
      <rect x="165" y="100" width="70" height="100" rx="22" fill={INK} />
      <rect x="173" y="110" width="54" height="80" rx="14" fill={SCREEN} />
      <rect x="184" y="132" width="32" height="8" rx="4" fill={BLUE} />
      <rect x="184" y="148" width="22" height="8" rx="4" fill={BLUE} opacity=".6" />
      <circle cx="200" cy="170" r="5" fill={AMBER} />
    </g>
  ),
  'smart-speaker': () => (
    <g>
      <ellipse cx="200" cy="215" rx="70" ry="12" fill={INK} opacity=".18" />
      <path
        d="M135 95 Q135 70 200 70 Q265 70 265 95 V205 Q265 225 200 225 Q135 225 135 205Z"
        fill={BODY}
      />
      <ellipse cx="200" cy="95" rx="65" ry="20" fill={INK} />
      <ellipse cx="200" cy="95" rx="50" ry="12" fill="none" stroke={AMBER} strokeWidth="5" />
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x={158 + i * 22}
          y="150"
          width="10"
          height="46"
          rx="5"
          fill={SCREEN}
          opacity=".6"
        />
      ))}
    </g>
  ),
  camera: () => (
    <g>
      <rect x="140" y="195" width="120" height="28" rx="10" fill={INK} />
      <rect x="190" y="170" width="20" height="30" fill={BODY} />
      <circle cx="200" cy="120" r="62" fill="#fff" stroke={INK} strokeWidth="7" />
      <circle cx="200" cy="120" r="38" fill={INK} />
      <circle cx="200" cy="120" r="22" fill={BLUE} />
      <circle cx="192" cy="112" r="6" fill="#fff" opacity=".8" />
      <circle cx="248" cy="78" r="5" fill={AMBER} />
    </g>
  ),
  bulb: () => (
    <g>
      <path
        d="M200 38 A62 62 0 0 1 238 150 Q226 165 226 185 H174 Q174 165 162 150 A62 62 0 0 1 200 38Z"
        fill={AMBER}
        opacity=".92"
      />
      <path
        d="M200 38 A62 62 0 0 1 238 150"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        opacity=".5"
      />
      <rect x="170" y="185" width="60" height="14" rx="4" fill={BODY} />
      <rect x="174" y="203" width="52" height="14" rx="4" fill={INK} />
      <path d="M184 150 L200 115 L216 150" stroke={INK} strokeWidth="4" fill="none" />
    </g>
  ),
  charger: () => (
    <g>
      <rect
        x="145"
        y="62"
        width="110"
        height="130"
        rx="22"
        fill="#fff"
        stroke={INK}
        strokeWidth="6"
      />
      <rect x="170" y="38" width="12" height="26" rx="3" fill={BODY} />
      <rect x="218" y="38" width="12" height="26" rx="3" fill={BODY} />
      <rect x="165" y="95" width="70" height="14" rx="7" fill={INK} />
      <rect x="165" y="122" width="70" height="14" rx="7" fill={INK} />
      <circle cx="200" cy="165" r="7" fill={AMBER} />
    </g>
  ),
  'power-bank': () => (
    <g>
      <rect x="125" y="50" width="150" height="190" rx="26" fill={BODY} />
      <rect x="143" y="70" width="114" height="62" rx="12" fill={INK} />
      <text
        x="200"
        y="112"
        textAnchor="middle"
        fontFamily="Inter Variable, system-ui, sans-serif"
        fontSize="30"
        fontWeight="700"
        fill={AMBER}
      >
        20K
      </text>
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={158 + i * 28} cy="162" r="7" fill={i < 3 ? SCREEN : '#ffffff55'} />
      ))}
      <rect x="170" y="200" width="60" height="14" rx="7" fill={INK} />
    </g>
  ),
  generic: () => (
    <g>
      <rect x="140" y="80" width="120" height="120" rx="14" fill={BODY} />
      <path d="M140 110 H260" stroke={AMBER} strokeWidth="6" />
      <rect x="185" y="125" width="30" height="50" rx="6" fill={SCREEN} />
    </g>
  ),
};

/** variant 0 front view, 1 tilted on amber, 2 zoomed on green. Used for the 3-image gallery. */
export function ProductArt({
  imageKey,
  alt,
  variant = 0,
  className = '',
}: {
  imageKey: string;
  alt: string;
  variant?: 0 | 1 | 2;
  className?: string;
}) {
  const [from, to] = BACKGROUNDS[variant] as [string, string];
  const draw = shapes[imageKey] ?? shapes.generic!;
  const transform =
    variant === 1
      ? 'rotate(-9 200 150)'
      : variant === 2
        ? 'translate(-70 -52) scale(1.35)'
        : undefined;
  const id = `bg-${imageKey}-${variant}`;
  return (
    <svg
      viewBox="0 0 400 300"
      className={className}
      role="img"
      aria-label={alt}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#${id})`} />
      <circle cx="340" cy="50" r="70" fill="#fff" opacity=".35" />
      <g transform={transform}>{draw()}</g>
    </svg>
  );
}
