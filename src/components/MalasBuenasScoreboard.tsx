import React from 'react';
import { Users } from 'lucide-react';
import { formatScoreMalasBuenas } from '../shared/trucoEngine';

interface MalasBuenasScoreboardProps {
  scores: [number, number];
  myTeam?: number;
}

/**
 * Traditional Venezuelan Truco matchstick (fósforos) square clusters of 5.
 */
function MatchstickCluster({ count, activeColor }: { count: number; activeColor: string }) {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      {/* Base faint guide */}
      <rect
        x="3"
        y="3"
        width="14"
        height="14"
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="1.2"
      />
      {count >= 1 && (
        <line x1="3" y1="17" x2="3" y2="3" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
      )}
      {count >= 2 && (
        <line x1="3" y1="3" x2="17" y2="3" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
      )}
      {count >= 3 && (
        <line x1="17" y1="3" x2="17" y2="17" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
      )}
      {count >= 4 && (
        <line x1="17" y1="17" x2="3" y2="17" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
      )}
      {count >= 5 && (
        <line x1="4" y1="16" x2="16" y2="4" stroke={activeColor} strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

function MiniFosforos({ score, accent }: { score: number; accent: string }) {
  const { malas, buenas } = formatScoreMalasBuenas(score);
  const renderFiveGroups = (pts: number, keyPrefix: string) => {
    const groups: number[] = [];
    let rem = pts;
    while (rem > 0) {
      const take = Math.min(5, rem);
      groups.push(take);
      rem -= take;
    }
    return groups.map((g, i) => (
      <MatchstickCluster key={`${keyPrefix}_${i}`} count={g} activeColor={accent} />
    ));
  };

  return (
    <div className="flex items-center gap-0.5">
      {malas === 0 && buenas === 0 ? null : (
        <>
          {renderFiveGroups(malas, 'm')}
          {buenas > 0 && (
            <>
              <span className="mx-0.5 text-[10px] text-white/20">|</span>
              {renderFiveGroups(buenas, 'b')}
            </>
          )}
        </>
      )}
    </div>
  );
}

export const MalasBuenasScoreboard: React.FC<MalasBuenasScoreboardProps> = ({
  scores,
  myTeam = 0,
}) => {
  const myScore = myTeam === 1 ? scores[1] : scores[0];
  const rivalScore = myTeam === 1 ? scores[0] : scores[1];

  return (
    <div className="flex items-center gap-2 sm:gap-3 rounded-lg border border-white/10 bg-[#0E281B]/95 px-2.5 py-1 sm:px-3 sm:py-1.5 shadow-md">
      {/* My Team: User Icon in Green + Points + Fósforos */}
      <div className="flex items-center gap-1.5" title="Tu equipo">
        <Users className="h-4 w-4 text-[#10B981] shrink-0" />
        <span className="font-mono-tabular text-sm font-black text-[#10B981]">
          {myScore}
        </span>
        <div className="hidden sm:flex items-center">
          <MiniFosforos score={myScore} accent="#10B981" />
        </div>
      </div>

      <span className="text-white/20 text-xs font-bold" aria-hidden="true">
        :
      </span>

      {/* Rival Team: User Icon in Orange + Points + Fósforos */}
      <div className="flex items-center gap-1.5" title="Equipo rival">
        <Users className="h-4 w-4 text-[#F97316] shrink-0" />
        <span className="font-mono-tabular text-sm font-black text-[#F97316]">
          {rivalScore}
        </span>
        <div className="hidden sm:flex items-center">
          <MiniFosforos score={rivalScore} accent="#F97316" />
        </div>
      </div>

      <span className="text-[10px] font-mono-tabular text-[#9FB2A7]/75">
        /24
      </span>
    </div>
  );
};

