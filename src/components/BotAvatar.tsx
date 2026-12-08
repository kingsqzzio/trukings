import React from 'react';

interface AvatarAppearance {
  bgFrom: string;
  bgTo: string;
  skin: string;
  skinShadow: string;
  hair: string;
  hairStyle:
    | 'wavy_short'
    | 'bun'
    | 'curly_fade'
    | 'parted'
    | 'braids'
    | 'slick'
    | 'afro'
    | 'silver_classic'
    | 'long_wavy'
    | 'bob'
    | 'curly_top'
    | 'high_bun';
  eyes: string;
  expression: 'smirk' | 'warm' | 'confident' | 'calm' | 'sly' | 'cheerful';
  facialHair?: 'mustache' | 'goatee' | 'beard' | 'stubble';
  hat?: 'llanero' | 'gorra' | 'boina' | 'panuelo';
  glasses?: 'reading' | 'sunglasses' | 'round';
  earrings?: boolean;
  shirt: string;
  collar: string;
  blush?: boolean;
}

const APPEARANCES: Record<string, AvatarAppearance> = {
  el_catire: {
    bgFrom: '#1C3E2D',
    bgTo: '#0F251A',
    skin: '#F3C9A5',
    skinShadow: '#DCA37A',
    hair: '#D6A445',
    hairStyle: 'wavy_short',
    eyes: '#2F6F5E',
    expression: 'smirk',
    facialHair: 'stubble',
    shirt: '#F3EFE6',
    collar: '#D4A843',
  },
  dona_carmen: {
    bgFrom: '#3A232B',
    bgTo: '#211318',
    skin: '#DFAC86',
    skinShadow: '#BA815B',
    hair: '#CFD4D8',
    hairStyle: 'bun',
    eyes: '#3D2B1F',
    expression: 'warm',
    glasses: 'reading',
    earrings: true,
    shirt: '#8C3B4A',
    collar: '#F5C542',
    blush: true,
  },
  el_margariteno: {
    bgFrom: '#173A4A',
    bgTo: '#0D212B',
    skin: '#B9784E',
    skinShadow: '#905532',
    hair: '#221C1A',
    hairStyle: 'curly_top',
    eyes: '#2D1D14',
    expression: 'confident',
    facialHair: 'goatee',
    hat: 'gorra',
    shirt: '#1E6091',
    collar: '#E0F2FE',
  },
  chamo_vidal: {
    bgFrom: '#1B3B2B',
    bgTo: '#10241A',
    skin: '#CE9168',
    skinShadow: '#A66C46',
    hair: '#241B17',
    hairStyle: 'curly_fade',
    eyes: '#3A2618',
    expression: 'cheerful',
    shirt: '#2D6A4F',
    collar: '#A7F3D0',
  },
  la_gocha: {
    bgFrom: '#2F2740',
    bgTo: '#1B1626',
    skin: '#F0C5A8',
    skinShadow: '#CE9A7A',
    hair: '#3E251A',
    hairStyle: 'braids',
    eyes: '#4A3121',
    expression: 'calm',
    earrings: true,
    shirt: '#6D4C7D',
    collar: '#F3E8FF',
    blush: true,
  },
  el_llanero: {
    bgFrom: '#362D18',
    bgTo: '#1F190C',
    skin: '#C48358',
    skinShadow: '#9B5E39',
    hair: '#2E2119',
    hairStyle: 'parted',
    eyes: '#3B281B',
    expression: 'confident',
    facialHair: 'mustache',
    hat: 'llanero',
    shirt: '#F5EFE2',
    collar: '#8B5A2B',
  },
  maracucho_pro: {
    bgFrom: '#3B2814',
    bgTo: '#22170B',
    skin: '#CC8D63',
    skinShadow: '#A26741',
    hair: '#1E1A18',
    hairStyle: 'slick',
    eyes: '#2C1D14',
    expression: 'smirk',
    facialHair: 'stubble',
    glasses: 'sunglasses',
    shirt: '#D97706',
    collar: '#FEF3C7',
  },
  tio_simon: {
    bgFrom: '#293325',
    bgTo: '#161C14',
    skin: '#BC7E58',
    skinShadow: '#925B3A',
    hair: '#D9DDE0',
    hairStyle: 'silver_classic',
    eyes: '#3B291C',
    expression: 'warm',
    facialHair: 'mustache',
    hat: 'llanero',
    shirt: '#EAE2D0',
    collar: '#5C4033',
  },
  la_catira: {
    bgFrom: '#3E2B18',
    bgTo: '#24180D',
    skin: '#F4CBB0',
    skinShadow: '#D49E7C',
    hair: '#E0B24C',
    hairStyle: 'long_wavy',
    eyes: '#2E6B5A',
    expression: 'sly',
    earrings: true,
    shirt: '#B45309',
    collar: '#FDE68A',
    blush: true,
  },
  el_turpial: {
    bgFrom: '#362E14',
    bgTo: '#1E190A',
    skin: '#D69A72',
    skinShadow: '#AE744F',
    hair: '#1E1916',
    hairStyle: 'parted',
    eyes: '#362417',
    expression: 'calm',
    glasses: 'round',
    shirt: '#CA8A04',
    collar: '#1C1917',
  },
  dona_alba: {
    bgFrom: '#1E2D3B',
    bgTo: '#101922',
    skin: '#8F583B',
    skinShadow: '#6A3D26',
    hair: '#C9CED2',
    hairStyle: 'high_bun',
    eyes: '#251710',
    expression: 'calm',
    glasses: 'reading',
    earrings: true,
    shirt: '#334155',
    collar: '#E2E8F0',
  },
  el_carupanero: {
    bgFrom: '#1C353D',
    bgTo: '#0F1F24',
    skin: '#9A5D3E',
    skinShadow: '#734128',
    hair: '#191615',
    hairStyle: 'curly_fade',
    eyes: '#291911',
    expression: 'confident',
    facialHair: 'beard',
    shirt: '#0F766E',
    collar: '#CCFBF1',
  },
  negro_primero: {
    bgFrom: '#3A1F1F',
    bgTo: '#211010',
    skin: '#6F4029',
    skinShadow: '#4F2B1A',
    hair: '#171515',
    hairStyle: 'afro',
    eyes: '#1F130D',
    expression: 'confident',
    facialHair: 'beard',
    shirt: '#991B1B',
    collar: '#FDE68A',
  },
  la_sifrina: {
    bgFrom: '#382035',
    bgTo: '#1F111E',
    skin: '#ECC0A2',
    skinShadow: '#C79271',
    hair: '#4A2C1D',
    hairStyle: 'bob',
    eyes: '#3B281B',
    expression: 'sly',
    glasses: 'sunglasses',
    earrings: true,
    shirt: '#9D174D',
    collar: '#FCE7F3',
    blush: true,
  },
  el_guaro: {
    bgFrom: '#233329',
    bgTo: '#121C16',
    skin: '#D59C76',
    skinShadow: '#AE7653',
    hair: '#2C211B',
    hairStyle: 'parted',
    eyes: '#332216',
    expression: 'calm',
    glasses: 'round',
    facialHair: 'stubble',
    shirt: '#3F6212',
    collar: '#ECFCCB',
  },
  zuliano_fijo: {
    bgFrom: '#3A2A16',
    bgTo: '#21170B',
    skin: '#BC7D56',
    skinShadow: '#935B39',
    hair: '#1C1816',
    hairStyle: 'slick',
    eyes: '#2C1B12',
    expression: 'smirk',
    facialHair: 'goatee',
    hat: 'gorra',
    shirt: '#B91C1C',
    collar: '#FDE68A',
  },
  la_orientala: {
    bgFrom: '#183736',
    bgTo: '#0D201F',
    skin: '#C98960',
    skinShadow: '#9E633E',
    hair: '#221916',
    hairStyle: 'long_wavy',
    eyes: '#2C1C12',
    expression: 'cheerful',
    hat: 'panuelo',
    earrings: true,
    shirt: '#0E7490',
    collar: '#CFFAFE',
    blush: true,
  },
  el_tuyero: {
    bgFrom: '#2D273B',
    bgTo: '#181421',
    skin: '#AE714B',
    skinShadow: '#855132',
    hair: '#1E1816',
    hairStyle: 'curly_top',
    eyes: '#2A1A11',
    expression: 'sly',
    facialHair: 'mustache',
    hat: 'boina',
    shirt: '#4338CA',
    collar: '#E0E7FF',
  },
  pana_cheo: {
    bgFrom: '#1A3A2B',
    bgTo: '#0E2118',
    skin: '#C68860',
    skinShadow: '#9E6440',
    hair: '#241B17',
    hairStyle: 'wavy_short',
    eyes: '#342216',
    expression: 'cheerful',
    shirt: '#15803D',
    collar: '#DCFCE7',
  },
  reina_oro: {
    bgFrom: '#3B2C13',
    bgTo: '#211809',
    skin: '#A56845',
    skinShadow: '#7D4A2E',
    hair: '#1D1715',
    hairStyle: 'high_bun',
    eyes: '#26170F',
    expression: 'confident',
    earrings: true,
    shirt: '#A16207',
    collar: '#FEF08A',
    blush: true,
  },
};

export const BotAvatar: React.FC<{
  personalityId?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ personalityId, size = 'md', className = '' }) => {
  const a =
    (personalityId && APPEARANCES[personalityId]) || APPEARANCES.chamo_vidal;

  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5'
      : size === 'sm'
        ? 'h-7 w-7'
        : size === 'lg'
          ? 'h-16 w-16'
          : 'h-10 w-10';

  const uid = personalityId || 'default';

  return (
    <svg
      viewBox="0 0 100 100"
      className={`${sizeClass} shrink-0 rounded-full ring-1 ring-white/20 shadow-md ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`bg_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={a.bgFrom} />
          <stop offset="100%" stopColor={a.bgTo} />
        </linearGradient>
        <radialGradient id={`skin_${uid}`} cx="42%" cy="38%" r="60%">
          <stop offset="0%" stopColor={a.skin} />
          <stop offset="100%" stopColor={a.skinShadow} />
        </radialGradient>
        <clipPath id={`clip_${uid}`}>
          <circle cx="50" cy="50" r="49" />
        </clipPath>
      </defs>

      <g clipPath={`url(#clip_${uid})`}>
        {/* Backdrop */}
        <circle cx="50" cy="50" r="50" fill={`url(#bg_${uid})`} />

        {/* Back hair for long styles */}
        {a.hairStyle === 'long_wavy' && (
          <path
            d="M23,46 C20,66 22,86 27,96 L73,96 C78,86 80,66 77,46 C75,26 64,17 50,17 C36,17 25,26 23,46 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'bob' && (
          <path
            d="M24,44 C22,60 24,72 30,76 L70,76 C76,72 78,60 76,44 C73,26 63,18 50,18 C37,18 27,26 24,44 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'braids' && (
          <g fill={a.hair}>
            <rect x="24" y="48" width="7" height="36" rx="3.5" />
            <rect x="69" y="48" width="7" height="36" rx="3.5" />
            <circle cx="27.5" cy="82" r="2.2" fill="#F5C542" />
            <circle cx="72.5" cy="82" r="2.2" fill="#F5C542" />
          </g>
        )}
        {a.hairStyle === 'afro' && (
          <circle cx="50" cy="40" r="30" fill={a.hair} />
        )}
        {a.hairStyle === 'bun' && (
          <circle cx="50" cy="17" r="11" fill={a.hair} />
        )}
        {a.hairStyle === 'high_bun' && (
          <circle cx="50" cy="14" r="10.5" fill={a.hair} />
        )}

        {/* Shoulders & Shirt */}
        <path
          d="M16,102 C18,81 31,74 50,74 C69,74 82,81 84,102 Z"
          fill={a.shirt}
        />
        <path
          d="M38,75 L50,86 L62,75"
          fill="none"
          stroke={a.collar}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Neck */}
        <path
          d="M42,64 L42,78 C42,82 58,82 58,78 L58,64 Z"
          fill={a.skinShadow}
        />

        {/* Ears */}
        <ellipse cx="27.5" cy="51" rx="4.2" ry="6.2" fill={a.skinShadow} />
        <ellipse cx="72.5" cy="51" rx="4.2" ry="6.2" fill={a.skinShadow} />
        {a.earrings && (
          <g fill="none" stroke="#F5C542" strokeWidth="2.1">
            <circle cx="27" cy="58.5" r="3.2" />
            <circle cx="73" cy="58.5" r="3.2" />
          </g>
        )}

        {/* Face */}
        <path
          d="M29,44 C29,28 38,22 50,22 C62,22 71,28 71,44 C71,61 62,71 50,71 C38,71 29,61 29,44 Z"
          fill={`url(#skin_${uid})`}
        />

        {/* Subtle Cheek Blush */}
        {a.blush && (
          <g opacity="0.24" fill="#E05D5D">
            <ellipse cx="36" cy="54" rx="4.8" ry="2.6" />
            <ellipse cx="64" cy="54" rx="4.8" ry="2.6" />
          </g>
        )}

        {/* Stubble / Beard */}
        {a.facialHair === 'stubble' && (
          <path
            d="M31,52 C32,64 40,70.5 50,70.5 C60,70.5 68,64 69,52 C66,59 60,64 50,64 C40,64 34,59 31,52 Z"
            fill={a.hair}
            opacity="0.22"
          />
        )}
        {a.facialHair === 'beard' && (
          <path
            d="M29.5,49 C29.5,64 38.5,73 50,73 C61.5,73 70.5,64 70.5,49 C67.5,56 62,60 50,60 C38,60 32.5,56 29.5,49 Z"
            fill={a.hair}
          />
        )}
        {a.facialHair === 'goatee' && (
          <path
            d="M42,61 C42,68 46,71.5 50,71.5 C54,71.5 58,68 58,61 C55,63 45,63 42,61 Z"
            fill={a.hair}
          />
        )}

        {/* Eyes & Eyebrows */}
        {a.glasses === 'sunglasses' ? (
          <g>
            <path d="M32,42 L47,42 L46,51 C44,53 35,53 33,50 Z" fill="#121619" stroke="#D4A843" strokeWidth="1.5" />
            <path d="M53,42 L68,42 L67,50 C65,53 56,53 54,51 Z" fill="#121619" stroke="#D4A843" strokeWidth="1.5" />
            <line x1="47" y1="44" x2="53" y2="44" stroke="#D4A843" strokeWidth="1.8" />
            <line x1="35" y1="44.5" x2="40" y2="44.5" stroke="#FFFFFF" strokeWidth="1" opacity="0.45" />
            <line x1="56" y1="44.5" x2="61" y2="44.5" stroke="#FFFFFF" strokeWidth="1" opacity="0.45" />
          </g>
        ) : (
          <g>
            {/* Eyebrows */}
            <path
              d={
                a.expression === 'sly' || a.expression === 'smirk'
                  ? 'M34,39 Q40,36.5 45,38.5'
                  : 'M34,39.5 Q39.5,37 45,39'
              }
              fill="none"
              stroke={a.hair === '#CFD4D8' || a.hair === '#D9DDE0' ? '#7A7E82' : a.hair}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d={
                a.expression === 'sly' || a.expression === 'smirk'
                  ? 'M55,38 Q61,35 66,38.5'
                  : 'M55,39 Q60.5,37 66,39.5'
              }
              fill="none"
              stroke={a.hair === '#CFD4D8' || a.hair === '#D9DDE0' ? '#7A7E82' : a.hair}
              strokeWidth="2.1"
              strokeLinecap="round"
            />

            {/* Whites + Iris */}
            <ellipse cx="40" cy="45.5" rx="4.4" ry="3.2" fill="#FFFDF9" />
            <ellipse cx="60" cy="45.5" rx="4.4" ry="3.2" fill="#FFFDF9" />
            <circle cx="40.3" cy="45.6" r="2.2" fill={a.eyes} />
            <circle cx="60.3" cy="45.6" r="2.2" fill={a.eyes} />
            <circle cx="41" cy="44.8" r="0.8" fill="#FFFFFF" />
            <circle cx="61" cy="44.8" r="0.8" fill="#FFFFFF" />
          </g>
        )}

        {/* Reading / Round Glasses */}
        {a.glasses === 'reading' && (
          <g fill="none" stroke="#D4A843" strokeWidth="1.4">
            <rect x="33" y="42" width="13.5" height="8" rx="3" />
            <rect x="53.5" y="42" width="13.5" height="8" rx="3" />
            <line x1="46.5" y1="45.5" x2="53.5" y2="45.5" />
          </g>
        )}
        {a.glasses === 'round' && (
          <g fill="none" stroke="#E2E8F0" strokeWidth="1.4">
            <circle cx="40" cy="45.5" r="6.3" />
            <circle cx="60" cy="45.5" r="6.3" />
            <line x1="46.3" y1="45.5" x2="53.7" y2="45.5" />
          </g>
        )}

        {/* Nose */}
        <path
          d="M50,46 L48.3,53.8 C49.4,54.8 51.3,54.8 52.2,53.8"
          fill="none"
          stroke={a.skinShadow}
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Mustache */}
        {a.facialHair === 'mustache' && (
          <path
            d="M40,58.5 Q45,55 50,57.5 Q55,55 60,58.5 Q55,60 50,59 Q45,60 40,58.5 Z"
            fill={a.hair}
          />
        )}

        {/* Mouth Expression */}
        {a.expression === 'cheerful' || a.expression === 'warm' ? (
          <path
            d="M42.5,59.5 Q50,65 57.5,59.5"
            fill="none"
            stroke={a.facialHair === 'beard' ? '#F3D2C1' : '#7C362D'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        ) : a.expression === 'smirk' || a.expression === 'sly' ? (
          <path
            d="M43.5,60.5 Q51,63 57.5,58.2"
            fill="none"
            stroke={a.facialHair === 'beard' ? '#F3D2C1' : '#7C362D'}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M44,60.5 Q50,62 56,60"
            fill="none"
            stroke={a.facialHair === 'beard' ? '#F3D2C1' : '#7C362D'}
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}

        {/* Front Hair */}
        {a.hairStyle === 'wavy_short' && (
          <path
            d="M27,43 C27,25 38,16 51,17 C63,17 73,26 73,43 C69,34 62,30 50,31 C40,32 32,35 27,43 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'parted' && (
          <path
            d="M28,43 C28,25 37,17 51,17 C64,17 72,26 72,42 C67,33 59,29 45,30 C37,31 32,35 28,43 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'curly_fade' && (
          <path
            d="M28,41 C28,24 37,16 50,16 C63,16 72,24 72,41 C68,31 60,27 50,27 C40,27 32,31 28,41 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'curly_top' && (
          <path
            d="M28,40 C27,26 35,17 50,16 C65,17 73,26 72,40 C66,31 58,28 50,28 C42,28 34,31 28,40 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'slick' && (
          <path
            d="M28,41 C28,24 38,18 50,18 C62,18 72,24 72,41 C67,31 58,27 50,27 C42,27 33,31 28,41 Z"
            fill={a.hair}
          />
        )}
        {a.hairStyle === 'silver_classic' && (
          <path
            d="M28,41 C29,25 38,19 50,19 C62,19 71,25 72,41 C67,32 58,29 50,29 C42,29 33,32 28,41 Z"
            fill={a.hair}
          />
        )}
        {(a.hairStyle === 'bun' ||
          a.hairStyle === 'high_bun' ||
          a.hairStyle === 'braids' ||
          a.hairStyle === 'long_wavy' ||
          a.hairStyle === 'bob') && (
          <path
            d="M27,44 C27,25 37,18 50,18 C63,18 73,25 73,44 C69,34 61,28 50,30 C39,28 31,34 27,44 Z"
            fill={a.hair}
          />
        )}

        {/* Hats & Headwear */}
        {a.hat === 'llanero' && (
          <g>
            <ellipse cx="50" cy="27" rx="33" ry="6.5" fill="#D6BE93" stroke="#8C6D46" strokeWidth="1.2" />
            <path d="M33,26 C34,13 41,10 50,10 C59,10 66,13 67,26 Z" fill="#E3CFA8" />
            <path d="M33.5,24 L66.5,24" stroke="#5C3D24" strokeWidth="2.8" />
          </g>
        )}
        {a.hat === 'gorra' && (
          <g>
            <path d="M27,32 C28,18 38,13 50,13 C62,13 72,18 73,32 Z" fill="#1D4ED8" />
            <path d="M26,32 Q50,26 77,34 Q52,36 26,32 Z" fill="#1E3A8A" />
          </g>
        )}
        {a.hat === 'boina' && (
          <g>
            <path d="M25,31 C24,18 40,12 56,14 C71,16 76,24 72,32 Z" fill="#1F2937" />
            <line x1="50" y1="12" x2="52" y2="9" stroke="#1F2937" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        )}
        {a.hat === 'panuelo' && (
          <path
            d="M27,37 C28,21 38,17 50,17 C62,17 72,21 73,37 C64,28 55,25 50,25 C45,25 36,28 27,37 Z"
            fill="#F59E0B"
            stroke="#FEF3C7"
            strokeWidth="1.2"
          />
        )}
      </g>
    </svg>
  );
};
