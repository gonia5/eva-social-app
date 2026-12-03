import React from 'react';
import { Anime2DViewProps } from './types';
import { BISHO_PALETTE, BishoMiniEmblem, BishoWordmark } from './BishoBrandParts';

/**
 * MASTER FRAME 5: FULL BACK VIEW (180°)
 * - 100% opaque single-layer frame, zero facial features
 * - Exact shared vertical landmarks: Crown Y=54, Chin Y=194, Shoulders Y=230..244,
 *   Waist Y=330..338, Knee Y=492, Ankle Y=626, Sole Y=665
 */
const BackViewInner: React.FC<Anime2DViewProps> = ({
  uid,
  microProgress,
  mirrored,
  skinBase,
  skinShadow,
  skinLine,
  hairPal,
  clothPal,
  accentPal,
  sockFill,
  sockLine,
  accessories,
  hairStyle,
  outfitStyle,
  lowerOutfit,
  shoesStyle,
  isOpenShoulderOutfit,
}) => {
  const bodyDx = microProgress * 1.4;
  const hairDx = microProgress * 2.6;
  const isBishoTee = outfitStyle === 'bisho_core_tee';
  const isBishoHoodie = outfitStyle === 'bisho_tech_hoodie';
  const isBishoJacket = outfitStyle === 'bisho_orbital_jacket';
  const isBishoBlazer = outfitStyle === 'bisho_royal_blazer';
  const isBishoOutfit = isBishoTee || isBishoHoodie || isBishoJacket || isBishoBlazer;
  const showFullLegs = lowerOutfit !== 'long_dress';
  const sockTopY = lowerOutfit === 'pleated_skirt' ? 508 : 576;

  const renderBackRibbon = () => {
    if (hairStyle === 'twin_tails') {
      return (
        <g>
          {[
            { x: 130, y: 90, r: -28 },
            { x: 230, y: 90, r: 28 },
          ].map((pos, idx) => (
            <g
              key={idx}
              transform={`translate(${pos.x}, ${pos.y}) rotate(${pos.r}) scale(0.68)`}
              stroke={accentPal.line}
              strokeWidth="1.5"
              strokeLinejoin="round"
            >
              <path d="M -2 3 L -10 22 L -3 19 Z" fill={accentPal.shadow} />
              <path d="M 2 3 L 10 22 L 3 19 Z" fill={accentPal.shadow} />
              <path d="M 0 0 C -10 -12, -22 -8, -18 4 C -14 10, -4 6, 0 2 Z" fill={accentPal.base} />
              <path d="M 0 0 C 10 -12, 22 -8, 18 4 C 14 10, 4 6, 0 2 Z" fill={accentPal.base} />
              <circle cx="0" cy="1" r="4.2" fill={accentPal.highlight} />
            </g>
          ))}
        </g>
      );
    }

    const rx = hairStyle === 'side_ponytail' ? 140 : hairStyle === 'royal_bun' ? 180 : 180;
    const ry = hairStyle === 'side_ponytail' ? 114 : hairStyle === 'royal_bun' ? 68 : 112;
    const rot = hairStyle === 'side_ponytail' ? -18 : 0;

    return (
      <g
        transform={`translate(${rx}, ${ry}) rotate(${rot}) scale(0.76)`}
        stroke={accentPal.line}
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <path d="M -2 3 L -11 26 L -3 21 Z" fill={accentPal.shadow} />
        <path d="M 2 3 L 11 26 L 3 21 Z" fill={accentPal.shadow} />
        <path d="M 0 0 C -11 -13, -24 -9, -19 4 C -15 11, -5 6, 0 2 Z" fill={accentPal.base} />
        <path d="M 0 0 C 11 -13, 24 -9, 19 4 C 15 11, 5 6, 0 2 Z" fill={accentPal.base} />
        <circle cx="0" cy="1" r="4.5" fill={accentPal.highlight} />
      </g>
    );
  };

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* LOWER BODY, ARMS, TORSO */}
      <g transform={`translate(${bodyDx.toFixed(2)}, 0)`}>
        {/* Contoured Back Legs */}
        {showFullLegs && (
          <g>
            {/* Left Leg */}
            <path
              d="M 150 374 C 145 420, 148 462, 154 494 C 150 526, 152 560, 158 626 L 171 626 C 173 570, 176 530, 174 494 C 176 456, 178 416, 179 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
            {/* Right Leg */}
            <path
              d="M 181 374 C 182 416, 184 456, 186 494 C 184 530, 187 570, 189 626 L 202 626 C 208 560, 210 526, 206 494 C 212 462, 215 420, 210 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
            {/* Subtle Back-of-Knee Creases & Calf Shading */}
            <g opacity="0.45" fill="none" stroke={skinShadow}>
              <path d="M 157 494 Q 164 490 171 494" strokeWidth="1.6" />
              <path d="M 189 494 Q 196 490 203 494" strokeWidth="1.6" />
              <path d="M 154 534 Q 159 552 162 572 M 206 534 Q 201 552 198 572" strokeWidth="1.5" opacity="0.55" />
            </g>

            {/* Socks */}
            {lowerOutfit !== 'classic_pants' && shoesStyle !== 'heels' && (
              <g fill={sockFill} stroke={sockLine} strokeWidth="1.25">
                <path d={`M 152 ${sockTopY} Q 163 ${sockTopY + 3} 175 ${sockTopY} L 172 626 L 158 626 Z`} />
                <path d={`M 185 ${sockTopY} Q 197 ${sockTopY + 3} 208 ${sockTopY} L 202 626 L 188 626 Z`} />
                <path
                  d={`M 153 ${sockTopY + 7} Q 163 ${sockTopY + 9} 174 ${sockTopY + 7} M 186 ${sockTopY + 7} Q 197 ${sockTopY + 9} 207 ${sockTopY + 7}`}
                  fill="none"
                  stroke={accentPal.base}
                  strokeWidth="1.8"
                />
              </g>
            )}
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <g fill={skinBase} stroke={skinLine} strokeWidth="1.35">
            <path d="M 158 596 L 171 596 L 170 626 L 159 626 Z" />
            <path d="M 189 596 L 202 596 L 201 626 L 190 626 Z" />
          </g>
        )}

        {/* BACK LOWER OUTFIT */}
        {lowerOutfit === 'pleated_skirt' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 332 L 210 332 C 219 368, 229 412, 236 448 Q 180 458 124 448 C 131 412, 141 368, 150 332 Z"
              fill={clothPal.base}
            />
            <g stroke={clothPal.shadow} strokeWidth="1.5">
              <line x1="158" y1="342" x2="142" y2="447" />
              <line x1="168" y1="342" x2="160" y2="450" />
              <line x1="180" y1="342" x2="180" y2="452" />
              <line x1="192" y1="342" x2="200" y2="450" />
              <line x1="202" y1="342" x2="218" y2="447" />
            </g>
            <path d="M 127 438 Q 180 448 233 438" fill="none" stroke={accentPal.base} strokeWidth="2.8" />
            <rect x="149" y="328" width="62" height="10" rx="2" fill={clothPal.shadow} />
          </g>
        )}

        {lowerOutfit === 'classic_pants' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 330 L 210 330 C 216 374, 214 492, 206 618 L 185 618 C 183 526, 182 436, 180 398 C 178 436, 177 526, 175 618 L 154 618 C 146 492, 144 374, 150 330 Z"
              fill={clothPal.base}
            />
            <line x1="180" y1="336" x2="180" y2="396" stroke={clothPal.shadow} strokeWidth="1.4" />
            {/* Rear Pockets */}
            <path d="M 156 356 L 173 356 L 171 372 L 158 372 Z M 187 356 L 204 356 L 202 372 L 189 372 Z" fill={clothPal.shadow} opacity="0.4" />
            <rect x="149" y="328" width="62" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 332 L 210 332 C 224 416, 236 512, 244 606 Q 180 622 116 606 C 124 512, 136 416, 150 332 Z"
              fill={clothPal.base}
            />
            <path
              d="M 158 352 C 148 446, 140 530, 136 604 M 180 352 L 180 612 M 202 352 C 212 446, 220 530, 224 604"
              fill="none"
              stroke={clothPal.shadow}
              strokeWidth="1.8"
              opacity="0.7"
            />
            <path d="M 119 594 Q 180 610 241 594" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <path d="M 150 332 Q 180 340 210 332" fill="none" stroke={accentPal.base} strokeWidth="4.0" />
          </g>
        )}

        {lowerOutfit === 'chic_shorts' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 330 L 210 330 L 218 408 L 184 408 L 180 384 L 176 408 L 142 408 Z"
              fill={clothPal.base}
            />
            <line x1="180" y1="336" x2="180" y2="384" stroke={clothPal.shadow} strokeWidth="1.4" />
            <rect x="142" y="401" width="34" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="184" y="401" width="34" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="149" y="328" width="62" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {/* BACK OF SHOES (Sole rests cleanly at Y=665) */}
        {[1, -1].map((dir) => (
          <g key={`bshoe_${dir}`} transform={dir === -1 ? 'translate(360, 0) scale(-1, 1)' : undefined}>
            {shoesStyle === 'sneakers' && (
              <g stroke="#262230" strokeWidth="1.4">
                <path d="M 157 624 L 172 624 L 174 652 C 174 660, 171 665, 163 665 C 155 665, 152 660, 154 652 Z" fill="#F5F5F7" />
                <path d="M 153 657 L 174 657 L 173 665 L 154 665 Z" fill="#FFFFFF" />
                <rect x="160" y="627" width="8" height="24" rx="3" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
              </g>
            )}
            {shoesStyle === 'boots' && (
              <g stroke="#1C1824" strokeWidth="1.4">
                <path d="M 154 562 Q 164 566 174 562 L 174 652 C 174 660, 171 665, 163 665 C 155 665, 151 660, 152 652 Z" fill="#292534" />
                <path d="M 152 658 L 174 658 L 173 665 L 153 665 Z" fill="#181520" />
                <line x1="164" y1="566" x2="164" y2="656" stroke="#64748B" strokeWidth="1.3" strokeDasharray="3 2" />
                <path d="M 154 614 L 174 614" stroke={accentPal.base} strokeWidth="2.4" />
              </g>
            )}
            {shoesStyle === 'loafers' && (
              <g stroke="#241918" strokeWidth="1.4">
                <path d="M 156 626 Q 165 631 173 626 L 174 652 C 174 660, 170 665, 163 665 C 155 665, 152 660, 153 652 Z" fill="#3A2322" />
                <path d="M 153 658 L 174 658 L 173 665 L 154 665 Z" fill="#211414" />
                <line x1="164" y1="630" x2="164" y2="657" stroke="#241918" strokeWidth="1.2" opacity="0.6" />
              </g>
            )}
            {shoesStyle === 'heels' && (
              <g stroke="#241922" strokeWidth="1.35">
                <path d="M 157 624 L 172 624 L 172 648 C 172 655, 169 658, 164 658 C 159 658, 156 655, 156 648 Z" fill={clothPal.base} />
                <rect x="161.5" y="651" width="5" height="14" rx="1.5" fill={clothPal.deep} />
                <line x1="156" y1="626" x2="173" y2="626" stroke={accentPal.base} strokeWidth="2.2" />
              </g>
            )}
          </g>
        ))}

        {/* BACK ARMS & HANDS (Natural Sloped Shoulder + Elbow Curve) */}
        {[1, -1].map((dir) => (
          <g key={`barm_${dir}`} transform={dir === -1 ? 'translate(360, 0) scale(-1, 1)' : undefined}>
            {isOpenShoulderOutfit ? (
              <path
                d="M 136 250 C 123 280, 117 312, 115 338 C 113 358, 113 372, 114 384 L 126 385 C 128 360, 130 332, 133 308 C 136 286, 141 268, 147 258 Z"
                fill={skinBase}
                stroke={skinLine}
                strokeWidth="1.45"
              />
            ) : isBishoTee ? (
              <g>
                {/* Bare Forearm below boxy tee sleeve */}
                <path
                  d="M 121 294 C 116 324, 114 356, 114 384 L 126 385 C 128 358, 130 328, 135 298 Z"
                  fill={skinBase}
                  stroke={skinLine}
                  strokeWidth="1.4"
                />
                {/* Boxy Obsidian Short Sleeve */}
                <path
                  d="M 148 230 C 134 234, 124 242, 118 260 L 111 296 L 136 300 L 146 264 Z"
                  fill={BISHO_PALETTE.teeBase}
                  stroke={BISHO_PALETTE.lineInk}
                  strokeWidth="1.45"
                />
                <path d="M 112 292 L 136 296" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" />
              </g>
            ) : (
              <g>
                <path
                  d="M 146 232 C 134 236, 126 244, 121 262 C 115 288, 111 314, 109 342 C 107 358, 107 372, 108 382 L 129 384 C 131 356, 134 328, 138 302 C 141 284, 145 270, 150 262 Z"
                  fill={
                    isBishoHoodie
                      ? BISHO_PALETTE.obsidianDeep
                      : isBishoJacket || isBishoBlazer
                        ? BISHO_PALETTE.obsidian
                        : clothPal.base
                  }
                  stroke={isBishoOutfit ? BISHO_PALETTE.lineInk : clothPal.line}
                  strokeWidth="1.5"
                />
                {isBishoHoodie && (
                  <>
                    <path d="M 144 234 L 122 252 L 134 274 L 148 262 Z" fill={BISHO_PALETTE.slateShoulder} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.1" />
                    <path d="M 122 254 L 112 374" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
                    <path d="M 108 374 L 129 376 L 129 384 L 108 382 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                  </>
                )}
                {isBishoJacket && (
                  <>
                    <path d="M 121 252 L 111 372" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="3.2" />
                    <path d="M 125 256 L 116 370" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="0.9" />
                    <path d="M 108 374 L 129 376 L 129 384 L 108 382 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                  </>
                )}
                {isBishoBlazer && (
                  <>
                    <path d="M 108 372 L 129 374 L 129 384 L 108 382 Z" fill={BISHO_PALETTE.obsidianAlt} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                    <circle cx="114" cy="378" r="1.4" fill={BISHO_PALETTE.silverTrim} />
                    <circle cx="119" cy="378.5" r="1.4" fill={BISHO_PALETTE.silverTrim} />
                  </>
                )}
                {!isBishoOutfit && (
                  <path d="M 121 306 Q 116 338 117 376" fill="none" stroke={clothPal.shadow} strokeWidth="1.9" />
                )}
                {(outfitStyle === 'school_blazer' || outfitStyle === 'classic_coat') && (
                  <path d="M 108 374 L 129 376 L 129 384 L 108 382 Z" fill={clothPal.shadow} stroke={clothPal.line} strokeWidth="1.3" />
                )}
                {outfitStyle === 'street_jacket' && (
                  <path d="M 119 258 L 113 366" fill="none" stroke={accentPal.base} strokeWidth="3.0" opacity="0.88" />
                )}
              </g>
            )}
            {/* Back of Hand */}
            <path
              d="M 112 384 C 109 394, 110 407, 114 413 C 117 416, 120 414, 122 410 C 125 412, 128 408, 127 400 C 127 393, 127 388, 125 384 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.3"
            />
          </g>
        ))}

        {/* BACK OF NECK */}
        <path d="M 168 178 L 167 228 L 193 228 L 192 178 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.4" />
        <path d="M 168 180 Q 180 202 192 180 L 192 200 Q 180 214 168 200 Z" fill={skinShadow} opacity="0.45" />

        {/* BACK OF UPPER OUTFIT (Gently Tapered Waist) */}
        {outfitStyle === 'hoodie' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 152 228 C 138 232, 128 240, 126 248 C 128 278, 137 308, 146 338 L 214 338 C 223 308, 232 278, 234 248 C 232 240, 222 232, 208 228 Z"
              fill={clothPal.base}
            />
            {/* Draped Back Hood */}
            <path
              d="M 144 226 C 142 206, 162 200, 180 200 C 198 200, 218 206, 216 226 C 218 258, 200 282, 180 282 C 160 282, 142 258, 144 226 Z"
              fill={clothPal.shadow}
            />
            <path d="M 158 230 Q 180 248 202 230" fill="none" stroke={clothPal.deep} strokeWidth="2.0" />
          </g>
        )}
        {outfitStyle === 'school_blazer' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 154 228 C 139 232, 129 240, 127 248 C 132 278, 139 308, 146 338 L 214 338 C 221 308, 228 278, 233 248 C 231 240, 221 232, 206 228 Z"
              fill={clothPal.base}
            />
            <path d="M 156 226 Q 180 238 204 226" fill="none" stroke={clothPal.shadow} strokeWidth="4.2" />
            <line x1="180" y1="242" x2="180" y2="338" stroke={clothPal.shadow} strokeWidth="1.4" />
            <path d="M 156 266 Q 154 302 158 336 M 204 266 Q 206 302 202 336" fill="none" stroke={clothPal.shadow} strokeWidth="1.2" opacity="0.65" />
          </g>
        )}
        {outfitStyle === 'evening_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 154 226 C 143 233, 137 248, 135 274 L 225 274 C 223 248, 217 233, 206 226 Z" fill={skinBase} stroke={skinLine} />
            <path d="M 146 234 L 152 274 M 214 234 L 208 274" stroke={accentPal.base} strokeWidth="3.2" />
            <path d="M 135 268 Q 180 286 225 268 L 213 338 L 147 338 Z" fill={clothPal.base} />
            <path d="M 180 282 L 180 334" stroke={clothPal.shadow} strokeWidth="1.3" opacity="0.6" />
            <path d="M 180 330 L 166 346 M 180 330 L 194 346" stroke={accentPal.base} strokeWidth="3.0" />
          </g>
        )}
        {outfitStyle === 'street_jacket' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 154 228 C 139 232, 129 240, 127 248 C 132 278, 138 308, 144 338 L 216 338 C 222 308, 228 278, 233 248 C 231 240, 221 232, 206 228 Z"
              fill={clothPal.base}
            />
            <path d="M 164 264 L 196 264 L 192 292 L 168 292 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" opacity="0.88" />
          </g>
        )}
        {outfitStyle === 'knit_sweater' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 154 228 C 139 232, 129 240, 127 248 C 131 278, 138 308, 146 338 L 214 338 C 222 308, 229 278, 233 248 C 231 240, 221 232, 206 228 Z"
              fill={clothPal.base}
            />
            <path d="M 158 210 Q 180 216 202 210 L 205 234 Q 180 242 155 234 Z" fill={clothPal.shadow} />
            <path d="M 162 252 L 160 334 M 180 248 L 180 334 M 198 252 L 200 334" stroke={clothPal.shadow} strokeWidth="1.3" opacity="0.5" />
          </g>
        )}
        {outfitStyle === 'classic_coat' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 154 228 C 138 232, 128 240, 126 248 C 131 278, 138 308, 145 340 L 215 340 C 222 308, 229 278, 234 248 C 232 240, 222 232, 206 228 Z"
              fill={clothPal.base}
            />
            <line x1="180" y1="240" x2="180" y2="340" stroke={clothPal.shadow} strokeWidth="1.5" />
            <rect x="150" y="314" width="60" height="8" rx="2" fill={clothPal.shadow} />
          </g>
        )}

        {/* OFFICIAL BISHσ BACK UPPER OUTFITS */}
        {outfitStyle === 'bisho_tech_hoodie' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path
              d="M 150 228 C 136 232, 126 240, 124 248 C 127 278, 136 308, 145 340 L 215 340 C 224 308, 233 278, 236 248 C 234 240, 224 232, 210 228 Z"
              fill={BISHO_PALETTE.obsidianDeep}
            />
            {/* Angular Geometric Shoulder Panels */}
            <path d="M 150 228 L 124 248 L 136 266 L 160 250 Z" fill={BISHO_PALETTE.slateShoulder} />
            <path d="M 210 228 L 236 248 L 224 266 L 200 250 Z" fill={BISHO_PALETTE.slateShoulder} />
            {/* Neon Violet-Magenta Geometric Seam Piping */}
            <path d="M 136 266 L 160 250 M 224 266 L 200 250 M 146 334 L 214 334" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.35" />
            {/* Draped Architectural Back Hood */}
            <path
              d="M 146 226 C 144 206, 162 200, 180 200 C 198 200, 216 206, 214 226 C 216 254, 198 272, 180 272 C 162 272, 144 254, 146 226 Z"
              fill={BISHO_PALETTE.obsidianAlt}
            />
            <path d="M 150 256 Q 180 272 210 256" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.2" />
            {/* Oversized Geometric BISHσ Planet-with-Ring Emblem on Back */}
            <BishoMiniEmblem uid={uid} x={180} y={296} scale={1.75} />
            <BishoWordmark x={180} y={322} scale={0.78} mirrored={mirrored} />
          </g>
        )}

        {outfitStyle === 'bisho_orbital_jacket' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path
              d="M 152 228 C 138 232, 128 240, 126 248 C 131 278, 138 308, 144 334 L 216 334 C 222 308, 229 278, 234 248 C 232 240, 222 232, 208 228 Z"
              fill={BISHO_PALETTE.obsidian}
            />
            {/* Geometric V-Yoke Back Panel */}
            <path d="M 130 248 L 154 228 L 206 228 L 230 248 L 180 274 Z" fill={BISHO_PALETTE.slatePanel} />
            <path d="M 130 248 L 180 274 L 230 248" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
            {/* Luminous Collar & Cropped Hem Piping */}
            <path d="M 156 226 Q 180 234 204 226" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.0" />
            <rect x="144" y="328" width="72" height="7" rx="1.5" fill={BISHO_PALETTE.obsidianAlt} />
            <line x1="145" y1="328" x2="215" y2="328" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            {/* Rear BISHσ Planet Emblem */}
            <BishoMiniEmblem uid={uid} x={180} y={298} scale={1.35} />
          </g>
        )}

        {outfitStyle === 'bisho_royal_blazer' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path
              d="M 154 228 C 138 232, 128 240, 126 248 C 132 278, 139 308, 145 340 L 215 340 C 221 308, 228 278, 234 248 C 232 240, 222 232, 206 228 Z"
              fill={BISHO_PALETTE.obsidian}
            />
            {/* Satin Purple-Magenta Rear Collar */}
            <path d="M 154 226 Q 180 238 206 226 L 203 234 Q 180 244 157 234 Z" fill={`url(#${uid}_bishoPipingGrad)`} stroke="none" />
            {/* Architectural Tailored Back Seams */}
            <line x1="180" y1="242" x2="180" y2="338" stroke={BISHO_PALETTE.slatePanel} strokeWidth="1.6" />
            <path d="M 156 262 Q 153 300 158 338 M 204 262 Q 207 300 202 338" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.0" />
            <line x1="146" y1="336" x2="214" y2="336" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.1" />
          </g>
        )}

        {outfitStyle === 'bisho_core_tee' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path
              d="M 152 228 C 138 232, 128 240, 126 248 L 138 338 L 222 338 L 234 248 C 232 240, 222 232, 208 228 Z"
              fill={BISHO_PALETTE.teeBase}
            />
            <path d="M 156 228 Q 180 236 204 228" fill="none" stroke={BISHO_PALETTE.slatePanel} strokeWidth="3.2" />
            {/* Geometric Hem Trim */}
            <line x1="139" y1="331" x2="221" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.5" />
            <line x1="141" y1="335" x2="219" y2="335" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="0.9" />
            {/* Miniature Planet Emblem Centered Below Back Collar */}
            <BishoMiniEmblem uid={uid} x={180} y={258} scale={0.92} />
          </g>
        )}

        {/* Back Neck & Torso Accessories */}
        {accessories.has('choker') && (
          <rect x="166" y="206" width="28" height="6" rx="2" fill="#221C2A" stroke="#17121E" strokeWidth="1.1" />
        )}
        {accessories.has('bisho_planet_pendant') && (
          <g>
            <path d="M 166 220 Q 180 227 194 220" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.35" />
            <circle cx="180" cy="224" r="2.1" fill={BISHO_PALETTE.violet} stroke={BISHO_PALETTE.silverTrim} strokeWidth="0.8" />
          </g>
        )}
        {accessories.has('scarf') && (
          <path d="M 155 212 C 156 198, 204 198, 205 212 C 208 230, 196 240, 180 240 C 164 240, 152 230, 155 212 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.35" />
        )}
        {accessories.has('bisho_crossbody_sling') && (
          <g>
            {/* Diagonal Obsidian Sling Strap across Back */}
            <path
              d="M 148 230 L 160 230 L 218 332 L 204 334 Z"
              fill={BISHO_PALETTE.obsidianDeep}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.3"
            />
            <line x1="154" y1="231" x2="211" y2="332" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.25" />
            {/* Rear Geometric Tech-Sling Pouch */}
            <path
              d="M 176 286 L 214 294 L 220 330 L 182 326 Z"
              fill={BISHO_PALETTE.slatePanel}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.35"
            />
            <path d="M 180 296 L 214 303" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            <rect x="193" y="308" width="12" height="6" rx="1.5" fill={BISHO_PALETTE.obsidian} stroke={BISHO_PALETTE.silverTrim} strokeWidth="0.9" />
          </g>
        )}
      </g>

      {/* BACK OF HEAD & COMPLETE BACK HAIRSTYLE (ZERO FACE FEATURES) */}
      <g transform={`translate(${hairDx.toFixed(2)}, 0)`}>
        {/* Subtle Ear Edges */}
        <path d="M 134 126 C 127 125, 127 145, 134 150 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.25" />
        <path d="M 226 126 C 233 125, 233 145, 226 150 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.25" />

        {accessories.has('pearl_earrings') &&
          [131, 229].map((ex, i) => (
            <g key={i}>
              <line x1={ex} y1="149" x2={ex} y2="157" stroke="#D9B166" strokeWidth="1.4" />
              <circle cx={ex} cy="160" r="3.4" fill="#FAF8F5" stroke="#8C6E63" strokeWidth="1.0" />
            </g>
          ))}
        {accessories.has('gold_hoops') &&
          [131, 229].map((ex, i) => (
            <circle key={i} cx={ex} cy="158" r="5" fill="none" stroke="#D4A64A" strokeWidth="1.7" />
          ))}

        {/* Back Hair Styles */}
        {hairStyle === 'side_ponytail' && (
          <g>
            <path d="M 126 116 C 126 68, 152 54, 180 54 C 208 54, 234 68, 234 116 C 232 158, 214 192, 180 194 C 146 192, 128 158, 126 116 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 142 112 C 98 114, 84 172, 96 252 C 102 286, 116 316, 128 334 C 128 308, 122 292, 136 316 C 144 290, 136 244, 146 202 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 126 136 C 108 168, 110 226, 124 276" fill="none" stroke={hairPal.shadow} strokeWidth="2.8" opacity="0.65" />
            <ellipse cx="142" cy="116" rx="8" ry="5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          </g>
        )}
        {hairStyle === 'long_silky' && (
          <g>
            <path
              d="M 122 118 C 120 66, 148 52, 180 52 C 212 52, 240 66, 238 118 C 248 192, 256 298, 246 392 C 234 376, 228 360, 220 388 C 210 372, 198 372, 180 372 C 162 372, 150 372, 140 388 C 132 360, 126 376, 114 392 C 104 298, 112 192, 122 118 Z"
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
            <path d="M 142 180 C 138 250, 140 318, 146 372 M 180 156 L 180 370 M 218 180 C 222 250, 220 318, 214 372" fill="none" stroke={hairPal.shadow} strokeWidth="2.0" opacity="0.65" />
          </g>
        )}
        {hairStyle === 'sleek_bob' && (
          <g>
            <path d="M 122 120 C 120 68, 148 54, 180 54 C 212 54, 240 68, 238 120 C 240 168, 230 212, 208 224 L 152 224 C 130 212, 120 168, 122 120 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 142 216 Q 180 228 218 216" fill="none" stroke={hairPal.shadow} strokeWidth="4" opacity="0.6" />
          </g>
        )}
        {hairStyle === 'twin_tails' && (
          <g>
            <path d="M 128 118 C 126 68, 152 54, 180 54 C 208 54, 234 68, 232 118 C 230 158, 214 190, 180 192 C 146 190, 130 158, 128 118 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <line x1="180" y1="62" x2="180" y2="188" stroke={hairPal.shadow} strokeWidth="1.8" opacity="0.7" />
            {[1, -1].map((dir) => (
              <g key={dir} transform={dir === -1 ? 'translate(360, 0) scale(-1, 1)' : undefined}>
                <path
                  d="M 128 92 C 88 96, 70 162, 80 250 C 84 284, 96 314, 108 328 C 108 304, 112 292, 118 314 C 126 280, 120 228, 126 182 Z"
                  fill={hairPal.base}
                  stroke={hairPal.line}
                  strokeWidth="1.5"
                />
                <ellipse cx="127" cy="96" rx="7" ry="4.5" transform="rotate(-24 127 96)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
              </g>
            ))}
          </g>
        )}
        {hairStyle === 'royal_bun' && (
          <g>
            <ellipse cx="180" cy="48" rx="29" ry="21" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 157 48 Q 180 35 203 48" fill="none" stroke={hairPal.shadow} strokeWidth="2.4" />
            <path d="M 128 116 C 128 74, 152 56, 180 56 C 208 56, 232 74, 232 116 C 230 156, 212 188, 180 190 C 148 188, 130 156, 128 116 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 146 176 L 180 82 L 214 176" fill="none" stroke={hairPal.shadow} strokeWidth="2.0" opacity="0.55" />
          </g>
        )}
        {hairStyle === 'short_layered' && (
          <path
            d="M 126 118 C 124 68, 152 55, 180 55 C 208 55, 236 68, 234 118 C 230 156, 216 184, 198 194 L 188 184 L 180 196 L 172 184 L 162 194 C 144 184, 130 156, 126 118 Z"
            fill={hairPal.base}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
        {hairStyle === 'wavy_classic' && (
          <g>
            <path
              d="M 122 116 C 110 144, 124 178, 112 214 C 102 244, 118 274, 106 308 C 102 324, 114 338, 128 346 C 136 326, 142 340, 150 350 L 210 350 C 218 340, 224 326, 232 346 C 246 338, 258 324, 254 308 C 242 274, 258 244, 248 214 C 236 178, 250 144, 238 116 C 234 66, 210 52, 180 52 C 150 52, 126 66, 122 116 Z"
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
            <path d="M 148 164 Q 138 220 148 280 M 212 164 Q 222 220 212 280" fill="none" stroke={hairPal.shadow} strokeWidth="3.5" opacity="0.65" />
          </g>
        )}
        {hairStyle === 'wolf_cut' && (
          <g>
            <path
              d="M 122 116 C 114 154, 118 190, 98 222 L 116 216 C 108 246, 104 272, 96 292 C 112 282, 122 272, 132 258 L 134 292 C 146 278, 156 264, 162 248 L 198 248 C 204 264, 214 278, 226 292 L 228 258 C 238 272, 248 282, 264 292 C 256 272, 252 246, 244 216 L 262 222 C 242 190, 246 154, 238 116 C 234 66, 210 52, 180 52 C 150 52, 126 66, 122 116 Z"
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
            <path d="M 134 188 L 154 206 L 180 198 L 206 206 L 226 188" fill="none" stroke={hairPal.shadow} strokeWidth="2.4" />
          </g>
        )}

        {/* Back Crown Highlight Halo & Ahoge */}
        <path d="M 142 90 Q 180 78 218 90" fill="none" stroke={hairPal.highlight} strokeWidth="5.0" opacity="0.65" />
        <path d="M 180 54 C 175 40, 189 34, 198 40 C 187 41, 183 47, 182 54" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />

        {/* Back Head Accessories */}
        {accessories.has('side_ribbon') && renderBackRibbon()}
        {accessories.has('headphones') && (
          <g>
            <path d="M 124 116 C 120 50, 240 50, 236 116" fill="none" stroke="#2A2638" strokeWidth="7.2" />
            <path d="M 124 116 C 120 50, 240 50, 236 116" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <rect x="116" y="113" width="14" height="31" rx="7" fill="#2B2638" stroke="#241E2E" strokeWidth="1.3" />
            <rect x="119" y="118" width="7" height="21" rx="3.5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
            <rect x="230" y="113" width="14" height="31" rx="7" fill="#2B2638" stroke="#241E2E" strokeWidth="1.3" />
            <rect x="234" y="118" width="7" height="21" rx="3.5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
          </g>
        )}
        {accessories.has('beret') && (
          <g transform="translate(0, -3)" stroke={accentPal.line} strokeWidth="1.4">
            <path d="M 176 46 L 172 38" fill="none" strokeWidth="2.1" />
            <path d="M 123 82 C 114 60, 145 42, 180 45 C 215 42, 246 60, 236 82 C 210 92, 150 92, 123 82 Z" fill={accentPal.base} />
            <path d="M 129 82 Q 180 94 231 82" fill="none" stroke={accentPal.shadow} strokeWidth="3.2" opacity="0.6" />
          </g>
        )}
        {accessories.has('bisho_orbital_headphones') && (
          <g>
            {/* Sleek Metallic-Obsidian Headband */}
            <path d="M 123 116 C 119 48, 241 48, 237 116" fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="7.8" />
            <path d="M 123 116 C 119 48, 241 48, 237 116" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.5" opacity="0.7" />
            <path d="M 146 60 Q 180 49 214 60" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.4" />
            {/* Hexagonal Obsidian Earcups with Glowing Violet-Magenta LED Ring */}
            {[122, 238].map((ex, i) => (
              <g key={i} transform={`translate(${ex}, 128)`}>
                <polygon
                  points="-7,-15 7,-15 10,0 7,15 -7,15 -10,0"
                  fill={BISHO_PALETTE.obsidian}
                  stroke={BISHO_PALETTE.lineInk}
                  strokeWidth="1.3"
                />
                <polygon
                  points="-4,-11 4,-11 6.5,0 4,11 -4,11 -6.5,0"
                  fill={BISHO_PALETTE.slatePanel}
                  stroke={`url(#${uid}_bishoPipingGrad)`}
                  strokeWidth="1.5"
                />
              </g>
            ))}
          </g>
        )}
        {accessories.has('bisho_geo_cap') && (
          <g>
            {/* Structured Obsidian Back Crown */}
            <path
              d="M 127 94 C 127 60, 150 47, 180 47 C 210 47, 233 60, 233 94 L 228 100 L 132 100 Z"
              fill={BISHO_PALETTE.obsidian}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.45"
            />
            <path d="M 155 51 L 148 98 M 205 51 L 212 98" fill="none" stroke={BISHO_PALETTE.slatePanel} strokeWidth="1.4" />
            <path d="M 131 95 L 229 95" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.35" />
            {/* Rear Snapback Cutout & Architectural Strap */}
            <path d="M 164 100 A 16 12 0 0 1 196 100 Z" fill={hairPal.base} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.1" />
            <rect x="163" y="94" width="34" height="5.5" rx="2" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.silverTrim} strokeWidth="0.8" />
            <circle cx="174" cy="96.8" r="1.1" fill={BISHO_PALETTE.violet} />
            <circle cx="180" cy="96.8" r="1.1" fill={BISHO_PALETTE.violet} />
            <circle cx="186" cy="96.8" r="1.1" fill={BISHO_PALETTE.magenta} />
            <circle cx="180" cy="48.5" r="2.6" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.violet} strokeWidth="0.9" />
          </g>
        )}
      </g>
    </g>
  );
};

export const BackView = React.memo(BackViewInner);
