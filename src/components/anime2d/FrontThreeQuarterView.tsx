import React from 'react';
import { Anime2DViewProps } from './types';
import { BISHO_PALETTE, BishoMiniEmblem, BishoWordmark } from './BishoBrandParts';

/**
 * MASTER FRAME 2: FRONT 3/4 VIEW (45° facing right; mirrored for 315°)
 * - 100% opaque single-layer frame, zero cross-fade ghosting
 * - Sculpted asymmetric 3/4 head contour honoring all 5 headShape variants + faceWidth
 * - Perspective-accurate eyes (near eye 100%, far eye ~78% nested inside far cheek contour)
 * - Exact shared vertical landmarks: Crown Y=54, Eye Y=132, Chin Y=194,
 *   Shoulders Y=230..244, Waist Y=330..338, Knee Y=492, Ankle Y=626, Sole Y=665
 */
const FrontThreeQuarterViewInner: React.FC<Anime2DViewProps> = ({
  uid,
  config,
  microProgress,
  mirrored,
  isBlinking,
  gazeOffset,
  skinBase,
  skinShadow,
  skinLine,
  hairPal,
  clothPal,
  accentPal,
  rawIris,
  irisDark,
  irisMidDeep,
  irisBright,
  featureInk,
  lashInk,
  sockFill,
  sockLine,
  headShape,
  faceWidth,
  eyeSize,
  eyeSpacing,
  accessories,
  expr,
  hairStyle,
  eyeShape,
  eyebrowStyle,
  eyelashStyle,
  noseStyle,
  outfitStyle,
  lowerOutfit,
  shoesStyle,
  glassesStyle,
  isOpenShoulderOutfit,
}) => {
  const bodyDx = microProgress * 1.4;
  const headDx = microProgress * 2.4;
  const showFullLegs = lowerOutfit !== 'long_dress';
  const sockTopY = lowerOutfit === 'pleated_skirt' ? 508 : 576;

  const isBishoTee = outfitStyle === 'bisho_core_tee';
  const isBishoHoodie = outfitStyle === 'bisho_tech_hoodie';
  const isBishoJacket = outfitStyle === 'bisho_orbital_jacket';
  const isBishoBlazer = outfitStyle === 'bisho_royal_blazer';
  const isBishoOutfit = isBishoTee || isBishoHoodie || isBishoJacket || isBishoBlazer;
  const sleeveFill = isBishoHoodie
    ? BISHO_PALETTE.obsidianDeep
    : isBishoJacket || isBishoBlazer
      ? BISHO_PALETTE.obsidian
      : clothPal.base;
  const sleeveStroke = isBishoOutfit ? BISHO_PALETTE.lineInk : clothPal.line;

  const get3QHeadPath = () => {
    const chinY = headShape === 'anime_vline' ? 195 : headShape === 'round_sweet' ? 192 : 194;
    const cheekOut = headShape === 'round_sweet' || headShape === 'soft_cute' ? 228 : 225;
    const jawDip = headShape === 'anime_vline' || headShape === 'heart_chic' ? 216 : 220;
    return `M 136 114 C 136 75, 158 67, 182 67 C 206 67, 224 76, 224 114 C 224 128, ${cheekOut} 142, ${cheekOut} 152 C ${cheekOut} 166, ${jawDip} 178, 202 188 C 194 193, 189 ${chinY}, 184 ${chinY} C 174 ${chinY}, 160 186, 148 172 C 138 158, 136 138, 136 114 Z`;
  };

  const nearEyeX = 166 - (eyeSpacing - 1) * 14;
  const farEyeX = 207 + (eyeSpacing - 1) * 10;
  const eyeY = 132;

  const render3QEye = (isFar: boolean) => {
    const cx = isFar ? farEyeX : nearEyeX;
    const sx = (isFar ? 0.78 : 1.0) * eyeSize;
    const sy = eyeSize;
    const s = isFar ? -1 : 1;
    const clipId = `${uid}_f3qEye_${isFar ? 'far' : 'near'}`;
    const irisGradId = `${uid}_f3qIris_${isFar ? 'far' : 'near'}`;

    if (isBlinking) {
      return (
        <g key={clipId} transform={`translate(${cx}, ${eyeY}) scale(${sx}, ${sy})`}>
          <path d={`M ${-s * 13} 1.5 Q 0 6 ${s * 12} 2`} fill="none" stroke={lashInk} strokeWidth="2.1" />
        </g>
      );
    }

    const upperLash =
      eyeShape === 'cat_eyes'
        ? `M ${-s * 15.5} -5.4 C ${-s * 8} -10, ${s * 6} -10, ${s * 12.5} 0`
        : eyeShape === 'sharp_classic'
          ? `M ${-s * 15} -3.2 C ${-s * 8} -10, ${s * 6} -10, ${s * 12.5} -0.8`
          : `M ${-s * 14} -1.4 C ${-s * 9.5} -12, ${s * 6} -12.5, ${s * 12.5} -1.8`;
    const clipD = `M ${-s * 14} -1.4 C ${-s * 9.5} -12, ${s * 6} -12.5, ${s * 12.5} -1.8 C ${s * 12.5} 6.2, ${s * 6} 10.5, ${-s * 1.5} 10.5 C ${-s * 9} 10.5, ${-s * 13.5} 6, ${-s * 14} -1.4 Z`;
    const strokeW = eyelashStyle === 'anime_dramatic' ? 2.9 : eyelashStyle === 'minimal' ? 1.7 : 2.3;

    return (
      <g key={clipId} transform={`translate(${cx}, ${eyeY}) scale(${sx}, ${sy})`}>
        <defs>
          <clipPath id={clipId}>
            <path d={clipD} />
          </clipPath>
          <linearGradient id={irisGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={irisDark} />
            <stop offset="42%" stopColor={irisMidDeep} />
            <stop offset="76%" stopColor={rawIris} />
            <stop offset="100%" stopColor={irisBright} />
          </linearGradient>
        </defs>
        <path d={clipD} fill="#FFFFFF" />
        <g clipPath={`url(#${clipId})`}>
          <g transform={`translate(${(gazeOffset.x * 0.7).toFixed(2)}, ${(gazeOffset.y * 0.7).toFixed(2)})`}>
            <ellipse cx="0" cy="0.5" rx="8.5" ry="9.8" fill={`url(#${irisGradId})`} />
            <ellipse cx="0" cy="1" rx="3.9" ry="4.5" fill="#181224" />
            <circle cx="-3.4" cy="-3.8" r="2.6" fill="#FFFFFF" />
            <circle cx="3.2" cy="4.0" r="1.25" fill="#FFFFFF" opacity="0.88" />
          </g>
          <path d="M -16 -13 L 16 -13 L 16 -3 Q 0 -6 -16 -3 Z" fill="rgba(42,26,48,0.22)" />
        </g>
        <path d={upperLash} fill="none" stroke={lashInk} strokeWidth={strokeW} />
        <path d={`M ${-s * 11} 7.6 Q 0 10.5 ${s * 11} 6.2`} fill="none" stroke={lashInk} strokeWidth="1.2" opacity="0.72" />
        {(eyelashStyle === 'long_lush' || eyelashStyle === 'cat_winged' || eyelashStyle === 'anime_dramatic') && (
          <path d={`M ${-s * 13.5} -2 L ${-s * 18.5} -6.5 M ${-s * 11} -6.5 L ${-s * 15} -11.5`} fill="none" stroke={lashInk} strokeWidth="1.45" />
        )}
        {/* Eyebrow */}
        <path
          d={
            eyebrowStyle === 'confident'
              ? `M ${-s * 13} -15 Q 0 -19 ${s * 12} -14`
              : eyebrowStyle === 'cute'
                ? `M ${-s * 12} -14 Q 0 -20 ${s * 11} -15`
                : `M ${-s * 12} -15 Q 0 -19 ${s * 11} -15`
          }
          fill="none"
          stroke={hairPal.line}
          strokeWidth="1.75"
        />
      </g>
    );
  };

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* BACK HAIR BEHIND 3/4 HEAD */}
      <g transform={`translate(${(-headDx * 0.6).toFixed(2)}, 0)`}>
        {hairStyle === 'side_ponytail' && (
          <g>
            <path d="M 122 116 C 122 68, 150 54, 180 54 C 208 54, 232 68, 228 116 C 226 154, 214 190, 198 206 L 144 206 C 128 190, 120 152, 122 116 Z" fill={hairPal.deep} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 134 114 C 94 118, 82 178, 96 254 C 102 288, 116 316, 128 332 C 128 308, 124 292, 136 314 C 144 286, 138 242, 146 202 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <ellipse cx="136" cy="116" rx="7.5" ry="4.8" transform="rotate(-20 136 116)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          </g>
        )}
        {hairStyle === 'long_silky' && (
          <path
            d="M 118 118 C 114 66, 146 52, 180 52 C 212 52, 238 66, 234 118 C 240 192, 244 294, 234 386 C 222 372, 216 358, 208 384 C 198 370, 186 370, 172 370 C 158 370, 144 374, 134 388 C 126 362, 120 376, 108 390 C 98 296, 108 192, 118 118 Z"
            fill={hairPal.deep}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
        {hairStyle === 'sleek_bob' && (
          <path d="M 118 120 C 116 68, 146 54, 180 54 C 212 54, 236 68, 232 120 C 232 168, 222 210, 202 222 L 146 224 C 126 212, 116 170, 118 120 Z" fill={hairPal.deep} stroke={hairPal.line} strokeWidth="1.5" />
        )}
        {hairStyle === 'twin_tails' && (
          <g>
            <path d="M 124 118 C 122 68, 150 54, 180 54 C 210 54, 232 68, 228 118 C 226 158, 214 192, 200 206 L 148 206 C 134 192, 126 158, 124 118 Z" fill={hairPal.deep} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 126 92 C 86 96, 70 162, 80 250 C 84 284, 96 314, 108 328 C 108 304, 112 292, 118 314 C 126 280, 120 228, 126 182 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <ellipse cx="126" cy="96" rx="7" ry="4.5" transform="rotate(-24 126 96)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
            <path d="M 224 96 C 250 104, 258 168, 248 248 C 244 280, 236 304, 228 318 C 226 282, 226 228, 222 182 Z" fill={hairPal.shadow} stroke={hairPal.line} strokeWidth="1.4" />
          </g>
        )}
        {hairStyle === 'royal_bun' && (
          <g>
            <ellipse cx="174" cy="48" rx="28" ry="20" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 126 116 C 126 74, 150 56, 180 56 C 208 56, 228 74, 226 116 C 224 158, 210 190, 196 202 L 154 202 C 138 190, 126 158, 126 116 Z" fill={hairPal.deep} stroke={hairPal.line} strokeWidth="1.5" />
          </g>
        )}
        {hairStyle === 'short_layered' && (
          <path d="M 124 118 C 122 68, 150 55, 180 55 C 210 55, 232 68, 228 118 C 224 156, 212 184, 196 196 L 152 196 C 136 184, 128 156, 124 118 Z" fill={hairPal.deep} stroke={hairPal.line} strokeWidth="1.5" />
        )}
        {hairStyle === 'wavy_classic' && (
          <path
            d="M 118 116 C 106 144, 120 178, 108 214 C 98 244, 114 274, 102 308 C 98 324, 110 338, 124 346 C 132 326, 138 340, 146 350 L 204 348 C 212 338, 218 326, 226 342 C 238 334, 248 320, 244 304 C 234 272, 246 242, 238 212 C 228 178, 240 144, 230 116 C 226 66, 206 52, 180 52 C 148 52, 122 66, 118 116 Z"
            fill={hairPal.deep}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
        {hairStyle === 'wolf_cut' && (
          <path
            d="M 120 116 C 112 154, 116 190, 96 222 L 114 216 C 106 246, 102 272, 94 292 C 110 282, 120 272, 130 258 L 132 292 C 144 278, 154 264, 160 248 L 194 248 C 200 264, 208 276, 218 288 L 220 256 C 230 268, 238 278, 250 286 C 244 268, 240 244, 234 216 L 248 220 C 232 188, 236 154, 228 116 C 224 66, 204 52, 180 52 C 150 52, 124 66, 120 116 Z"
            fill={hairPal.deep}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
      </g>

      {/* ANGLED 3/4 BODY, FAR ARM, LEGS, TORSO & NEAR ARM */}
      <g transform={`translate(${bodyDx.toFixed(2)}, 0)`}>
        {/* Far Right Arm Peeking Behind Right Waist */}
        <g>
          {isOpenShoulderOutfit ? (
            <path d="M 208 250 C 218 280, 224 316, 225 380 L 213 380 C 212 334, 208 294, 201 264 Z" fill={skinShadow} stroke={skinLine} strokeWidth="1.35" />
          ) : isBishoTee ? (
            <g>
              <path d="M 218 294 C 222 324, 223 354, 222 380 L 211 380 C 210 350, 209 322, 206 298 Z" fill={skinShadow} stroke={skinLine} strokeWidth="1.35" />
              <path d="M 202 232 C 214 236, 222 246, 226 264 L 230 294 L 209 296 L 201 262 Z" fill={BISHO_PALETTE.obsidian} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.4" />
            </g>
          ) : (
            <path d="M 202 232 C 214 236, 222 248, 226 274 C 230 310, 230 348, 228 380 L 211 380 C 210 342, 208 306, 201 264 Z" fill={isBishoOutfit ? BISHO_PALETTE.obsidian : clothPal.shadow} stroke={sleeveStroke} strokeWidth="1.45" />
          )}
          <path d="M 214 380 C 214 394, 217 408, 222 410 C 226 410, 228 398, 226 380 Z" fill={skinShadow} stroke={skinLine} strokeWidth="1.25" />
        </g>

        {/* Staggered 3/4 Standing Legs */}
        {showFullLegs && (
          <g>
            <path d="M 184 374 C 187 420, 190 458, 193 492 C 191 528, 193 568, 196 624 L 208 624 C 212 562, 214 524, 210 490 C 214 456, 215 416, 209 374 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.4" />
            <path d="M 152 374 C 149 422, 153 460, 159 494 C 155 528, 157 566, 163 626 L 176 626 C 179 568, 181 528, 179 494 C 181 456, 182 416, 181 374 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.45" />
            <g opacity="0.5" fill="none" stroke={skinShadow}>
              <path d="M 162 492 Q 168 498 174 492" strokeWidth="1.7" />
              <path d="M 195 490 Q 201 496 207 490" strokeWidth="1.6" />
            </g>
            {lowerOutfit !== 'classic_pants' && shoesStyle !== 'heels' && (
              <g fill={sockFill} stroke={sockLine} strokeWidth="1.25">
                <path d={`M 191 ${sockTopY} Q 201 ${sockTopY + 3} 211 ${sockTopY} L 207 624 L 195 624 Z`} />
                <path d={`M 157 ${sockTopY} Q 168 ${sockTopY + 3} 179 ${sockTopY} L 176 626 L 163 626 Z`} />
                <path d={`M 158 ${sockTopY + 7} Q 168 ${sockTopY + 9} 178 ${sockTopY + 7} M 192 ${sockTopY + 7} Q 201 ${sockTopY + 9} 210 ${sockTopY + 7}`} fill="none" stroke={accentPal.base} strokeWidth="1.8" />
              </g>
            )}
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <g fill={skinBase} stroke={skinLine} strokeWidth="1.35">
            <path d="M 194 594 L 206 594 L 205 624 L 195 624 Z" />
            <path d="M 163 596 L 176 596 L 175 626 L 164 626 Z" />
          </g>
        )}

        {/* 3/4 LOWER OUTFIT */}
        {lowerOutfit === 'pleated_skirt' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 150 332 L 208 332 C 218 368, 226 410, 232 446 Q 182 458 128 448 C 134 412, 142 368, 150 332 Z" fill={clothPal.base} />
            <g stroke={clothPal.shadow} strokeWidth="1.5">
              <line x1="158" y1="342" x2="144" y2="448" />
              <line x1="170" y1="342" x2="164" y2="451" />
              <line x1="184" y1="342" x2="188" y2="452" />
              <line x1="196" y1="342" x2="210" y2="449" />
            </g>
            <path d="M 131 438 Q 182 448 229 437" fill="none" stroke={accentPal.base} strokeWidth="2.8" />
            <rect x="149" y="328" width="60" height="10" rx="2" fill={clothPal.shadow} />
          </g>
        )}
        {lowerOutfit === 'classic_pants' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 150 330 L 208 330 C 214 374, 214 492, 208 616 L 188 616 C 186 526, 185 436, 183 398 C 180 436, 179 526, 178 618 L 157 618 C 149 492, 146 374, 150 330 Z" fill={clothPal.base} />
            <path d="M 168 388 L 168 606 M 199 388 L 199 604" fill="none" stroke={clothPal.shadow} strokeWidth="1.4" opacity="0.6" />
            <rect x="149" y="328" width="60" height="10" rx="2" fill={clothPal.deep} />
            <rect x="180" y="329" width="11" height="8" rx="1.5" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.1" />
          </g>
        )}
        {lowerOutfit === 'long_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 150 332 L 208 332 C 222 416, 234 510, 240 604 Q 182 622 120 606 C 127 512, 138 416, 150 332 Z" fill={clothPal.base} />
            <path d="M 158 352 C 149 446, 142 530, 138 604 M 184 352 L 186 612 M 202 352 C 212 446, 218 530, 222 602" fill="none" stroke={clothPal.shadow} strokeWidth="1.8" opacity="0.7" />
            <path d="M 123 594 Q 182 610 237 593" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <path d="M 150 332 Q 180 340 208 332" fill="none" stroke={accentPal.base} strokeWidth="4.0" />
          </g>
        )}
        {lowerOutfit === 'chic_shorts' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 150 330 L 208 330 L 216 406 L 186 406 L 182 384 L 178 408 L 144 408 Z" fill={clothPal.base} />
            <rect x="144" y="401" width="34" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="186" y="399" width="30" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="149" y="328" width="60" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {/* 3/4 ANGLED SHOES (Toes angled right, Sole Y=665) */}
        {[
          { x: 194, yOff: -2 },
          { x: 162, yOff: 0 },
        ].map((foot, idx) => (
          <g key={`f3qshoe_${idx}`} transform={`translate(${foot.x - 162}, ${foot.yOff})`}>
            {shoesStyle === 'sneakers' && (
              <g stroke="#262230" strokeWidth="1.4">
                <path d="M 161 624 L 176 624 L 183 646 L 195 650 C 200 653, 198 665, 187 665 L 162 665 C 158 665, 158 656, 160 646 Z" fill="#F5F5F7" />
                <path d="M 159 657 L 196 657 L 195 665 L 160 665 Z" fill="#FFFFFF" />
                <path d="M 166 645 L 188 652" stroke={accentPal.base} strokeWidth="2.6" />
              </g>
            )}
            {shoesStyle === 'boots' && (
              <g stroke="#1C1824" strokeWidth="1.4">
                <path d="M 159 562 Q 169 566 178 562 L 180 644 L 195 650 C 200 653, 198 665, 186 665 L 159 665 Z" fill="#292534" />
                <path d="M 159 658 L 195 658 L 194 665 L 159 665 Z" fill="#181520" />
                <path d="M 160 614 L 179 614" stroke={accentPal.base} strokeWidth="2.4" />
              </g>
            )}
            {shoesStyle === 'loafers' && (
              <g stroke="#241918" strokeWidth="1.4">
                <path d="M 161 626 Q 169 631 177 626 L 184 646 L 196 651 C 200 654, 197 665, 185 665 L 160 665 Z" fill="#3A2322" />
                <path d="M 160 658 L 195 658 L 194 665 L 160 665 Z" fill="#211414" />
                <rect x="172" y="640" width="12" height="4.5" rx="1.8" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
              </g>
            )}
            {shoesStyle === 'heels' && (
              <g stroke="#241922" strokeWidth="1.35">
                <path d="M 161 624 L 175 624 L 185 650 L 196 654 C 199 657, 196 665, 187 665 L 174 665 L 167 650 L 165 665 L 160 665 L 160 646 Z" fill={clothPal.base} />
                <line x1="160" y1="626" x2="176" y2="626" stroke={accentPal.base} strokeWidth="2.2" />
              </g>
            )}
          </g>
        ))}

        {/* NECK & UPPER COLLARBONE SKIN */}
        <path
          d={
            isOpenShoulderOutfit
              ? 'M 166 180 L 166 224 C 152 229, 139 236, 132 248 L 138 286 L 218 286 L 224 248 C 218 236, 206 229, 193 224 L 193 180 Z'
              : 'M 166 180 L 166 224 C 156 229, 145 235, 138 244 L 146 288 L 212 288 L 220 244 C 214 235, 204 229, 193 224 L 193 180 Z'
          }
          fill={skinBase}
          stroke={skinLine}
          strokeWidth="1.45"
        />
        <path d="M 166 182 Q 180 206 193 182 L 193 212 Q 180 226 166 212 Z" fill={`url(#${uid}_neckShadow)`} />

        {/* ANGLED 3/4 UPPER OUTFITS (Centerline Shifted Right to X=188 for True 3D Depth) */}
        {outfitStyle === 'hoodie' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 152 228 L 130 244 C 132 276, 138 306, 146 338 L 212 338 C 220 306, 224 276, 224 244 L 204 228 C 194 244, 166 244, 152 228 Z" fill={clothPal.base} />
            <path d="M 148 232 C 146 216, 166 210, 184 210 C 200 210, 214 216, 212 232 C 214 250, 200 264, 184 264 C 164 264, 146 250, 148 232 Z" fill={clothPal.base} />
            <path d="M 176 254 Q 174 282 176 302 M 198 254 Q 200 282 198 302" fill="none" stroke={accentPal.base} strokeWidth="3.0" />
          </g>
        )}
        {outfitStyle === 'school_blazer' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 154 228 L 148 336 L 210 336 L 204 228 C 194 238, 168 238, 154 228 Z" fill="#F8F7FA" stroke="#A6A0B8" />
            <path d="M 154 228 L 130 244 L 146 338 L 212 338 L 224 244 L 204 228 L 188 304 Z" fill={clothPal.base} />
            <path d="M 154 228 L 144 272 L 162 278 L 188 304 Z" fill={clothPal.shadow} />
            <path d="M 204 228 L 214 272 L 202 278 L 188 304 Z" fill={clothPal.shadow} />
            <circle cx="188" cy="316" r="3.2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
            <g transform="translate(188, 258) scale(0.72)" stroke={accentPal.line} strokeWidth="1.5">
              <path d="M -4 4 L -14 36 L -4 33 Z M 4 4 L 14 36 L 4 33 Z" fill={accentPal.shadow} />
              <path d="M 0 0 C -15 -14, -28 -8, -23 7 C -18 16, -4 8, 0 3 Z M 0 0 C 14 -14, 24 -8, 20 7 C 16 16, 4 8, 0 3 Z" fill={accentPal.base} />
              <rect x="-4.5" y="-4" width="9" height="9" rx="2.5" fill={accentPal.highlight} />
            </g>
          </g>
        )}
        {outfitStyle === 'evening_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 146 236 L 152 276 L 158 276 L 154 234 Z M 212 236 L 207 276 L 201 276 L 205 234 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
            <path d="M 136 268 C 152 262, 174 270, 188 274 C 198 270, 212 262, 222 268 L 212 338 L 146 338 Z" fill={clothPal.base} />
            <path d="M 144 276 Q 168 290 188 282 Q 204 290 216 276" fill="none" stroke={accentPal.base} strokeWidth="3.0" />
            <circle cx="188" cy="286" r="3.8" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.2" />
          </g>
        )}
        {outfitStyle === 'street_jacket' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 154 228 L 148 338 L 210 338 L 204 228 C 192 246, 170 246, 154 228 Z" fill={accentPal.base} stroke={accentPal.line} />
            <path d="M 155 228 L 130 244 L 144 338 L 174 338 L 176 258 Z" fill={clothPal.base} />
            <path d="M 204 228 L 224 244 L 214 338 L 198 338 L 196 258 Z" fill={clothPal.base} />
          </g>
        )}
        {outfitStyle === 'knit_sweater' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 154 228 L 130 244 C 132 278, 138 308, 146 338 L 212 338 C 220 308, 224 278, 224 244 L 204 228 Z" fill={clothPal.base} />
            <path d="M 158 210 C 166 216, 192 216, 200 210 L 203 238 C 190 246, 168 246, 155 238 Z" fill={clothPal.shadow} />
            <circle cx="204" cy="268" r="4.2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
          </g>
        )}
        {outfitStyle === 'classic_coat' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 158 224 L 202 224 L 196 302 L 168 302 Z" fill={accentPal.highlight} stroke={accentPal.line} />
            <path d="M 154 228 L 129 244 L 145 340 L 213 340 L 225 244 L 204 228 L 188 306 Z" fill={clothPal.base} />
            <path d="M 154 228 L 142 260 L 154 270 L 146 282 L 188 306 Z M 204 228 L 216 258 L 206 268 L 212 280 L 188 306 Z" fill={clothPal.shadow} />
            <circle cx="176" cy="322" r="3.2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
            <circle cx="198" cy="322" r="3.2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
          </g>
        )}

        {/* OFFICIAL BISHσ FRONT 3/4 UPPER OUTFITS */}
        {outfitStyle === 'bisho_tech_hoodie' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 152 228 L 129 244 C 131 278, 138 308, 146 340 L 212 340 C 220 308, 225 278, 225 244 L 204 228 C 194 244, 166 244, 152 228 Z" fill={BISHO_PALETTE.obsidianDeep} />
            <path d="M 152 228 L 129 244 L 142 264 L 164 250 Z" fill={BISHO_PALETTE.slateShoulder} />
            <path d="M 204 228 L 225 244 L 214 264 L 198 250 Z" fill={BISHO_PALETTE.slateShoulder} />
            <path d="M 142 264 L 164 250 M 214 264 L 198 250 M 148 334 L 211 334" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            {/* Hood Collar */}
            <path d="M 148 230 C 146 214, 166 208, 184 208 C 200 208, 214 214, 212 230 C 214 248, 200 262, 184 262 C 164 262, 146 248, 148 230 Z" fill={BISHO_PALETTE.obsidianAlt} />
            {/* Silver-Tipped Drawstrings */}
            <path d="M 176 254 Q 174 282 175 300 M 198 254 Q 200 282 199 300" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.1" />
            <rect x="172.5" y="298" width="4.4" height="8" rx="1.6" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
            <rect x="196.5" y="298" width="4.4" height="8" rx="1.6" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
            {/* Centered Chest BISHσ Wordmark */}
            <BishoWordmark x={187} y={282} scale={0.78} mirrored={mirrored} />
          </g>
        )}

        {outfitStyle === 'bisho_orbital_jacket' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 152 228 L 129 244 C 132 276, 138 306, 145 334 L 213 334 C 220 306, 225 276, 224 244 L 204 228 Z" fill={BISHO_PALETTE.obsidian} />
            {/* Geometric V-Chevron Panels */}
            <path d="M 134 252 L 188 286 L 222 252 L 220 272 L 188 302 L 138 272 Z" fill={BISHO_PALETTE.slatePanel} />
            <path d="M 134 252 L 188 286 L 222 252" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
            {/* Collar & Cropped Hem Piping */}
            <path d="M 155 228 Q 184 242 204 228" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.1" />
            <rect x="145" y="328" width="68" height="7" rx="1.5" fill={BISHO_PALETTE.obsidianAlt} />
            <line x1="146" y1="328" x2="212" y2="328" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
            {/* Metallic Silver Center Zipper */}
            <line x1="188" y1="238" x2="188" y2="334" stroke={BISHO_PALETTE.silverTrim} strokeWidth="2.1" />
            {/* Mini BISHσ Crest on Left Chest */}
            <BishoMiniEmblem uid={uid} x={202} y={264} scale={0.58} />
          </g>
        )}

        {outfitStyle === 'bisho_royal_blazer' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            {/* Crisp White Mock-Neck Inner Shirt */}
            <path d="M 158 220 L 200 220 L 204 328 L 154 328 Z" fill={BISHO_PALETTE.white} stroke={BISHO_PALETTE.slatePanel} strokeWidth="1.1" />
            {/* Architectural Obsidian Blazer */}
            <path d="M 154 228 L 129 244 L 145 340 L 213 340 L 225 244 L 204 228 L 188 302 Z" fill={BISHO_PALETTE.obsidian} />
            {/* Geometric Satin Purple-Magenta Notched Lapels */}
            <path d="M 154 228 L 142 262 L 156 268 L 148 280 L 188 302 Z" fill={`url(#${uid}_bishoPipingGrad)`} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.1" />
            <path d="M 204 228 L 214 260 L 204 266 L 210 278 L 188 302 Z" fill={`url(#${uid}_bishoPipingGrad)`} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.1" />
            {/* Glowing Planet Lapel Pin */}
            <BishoMiniEmblem uid={uid} x={156} y={266} scale={0.44} />
            {/* Metallic Silver Double Buttons */}
            <circle cx="176" cy="316" r="2.7" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
            <circle cx="198" cy="316" r="2.7" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
            <circle cx="176" cy="330" r="2.7" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
            <circle cx="198" cy="330" r="2.7" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
          </g>
        )}

        {outfitStyle === 'bisho_core_tee' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 152 228 L 130 244 L 142 338 L 216 338 L 224 244 L 204 228 C 194 240, 166 240, 152 228 Z" fill={BISHO_PALETTE.teeBase} />
            <path d="M 155 229 Q 184 244 203 229" fill="none" stroke={BISHO_PALETTE.slatePanel} strokeWidth="3.2" />
            <line x1="143" y1="331" x2="215" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.5" />
            <line x1="144" y1="335" x2="214" y2="335" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="0.9" />
            <BishoWordmark x={186} y={282} scale={0.95} mirrored={mirrored} />
          </g>
        )}

        {/* 3/4 Neck & Crossbody Accessories */}
        {accessories.has('choker') && (
          <g>
            <path d="M 165 209 Q 182 216 194 209 L 194 216 Q 182 223 165 216 Z" fill="#221C2A" stroke="#17121E" strokeWidth="1.2" />
            <circle cx="184" cy="219" r="3.2" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.1" />
          </g>
        )}
        {accessories.has('silver_necklace') && (
          <g>
            <path d="M 164 224 Q 184 248 196 224" fill="none" stroke="#DCE3EF" strokeWidth="1.4" />
            <path d="M 184 236 L 187.5 241 L 184 246 L 180.5 241 Z" fill="#E0F2FE" stroke="#64748B" strokeWidth="1.0" />
          </g>
        )}
        {accessories.has('bisho_planet_pendant') && (
          <g>
            <path d="M 164 223 Q 185 249 197 223" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.45" />
            <BishoMiniEmblem uid={uid} x={185} y={244} scale={0.54} />
          </g>
        )}
        {accessories.has('scarf') && (
          <g stroke={accentPal.line} strokeWidth="1.35">
            <path d="M 166 212 L 182 220 L 176 280 L 158 276 Z" fill={accentPal.shadow} />
            <path d="M 182 220 L 200 214 L 206 272 L 188 276 Z" fill={accentPal.base} />
            <path d="M 156 214 C 157 200, 202 200, 204 214 C 206 232, 194 242, 180 242 C 164 242, 154 232, 156 214 Z" fill={accentPal.base} />
          </g>
        )}
        {accessories.has('bisho_crossbody_sling') && (
          <g>
            {/* Diagonal Obsidian Sling Strap Wrapping Across 3/4 Chest */}
            <path d="M 148 230 L 160 230 L 216 330 L 204 334 Z" fill={BISHO_PALETTE.obsidianDeep} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.3" />
            <line x1="154" y1="231" x2="210" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            {/* Metallic BISHσ Buckle / Chest Tech Pouch */}
            <g transform="translate(184, 286) rotate(28)">
              <rect x="-12" y="-7" width="24" height="14" rx="2.5" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.0" />
              <line x1="-10" y1="-3" x2="10" y2="-3" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.2" />
              <BishoWordmark x={0} y={2.5} scale={0.34} mirrored={mirrored} />
            </g>
          </g>
        )}

        {/* NEAR LEFT ARM (Slightly Overlapping Left Hip) */}
        <g>
          {isOpenShoulderOutfit ? (
            <path d="M 142 252 C 130 282, 124 314, 123 342 C 122 360, 123 374, 124 385 L 136 386 C 138 360, 139 334, 142 308 C 145 286, 149 270, 153 258 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.45" />
          ) : isBishoTee ? (
            <g>
              <path d="M 129 294 C 125 324, 124 356, 125 385 L 137 386 C 138 358, 140 328, 144 298 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.4" />
              <path d="M 152 232 C 138 236, 128 246, 122 264 L 117 296 L 143 300 L 152 266 Z" fill={BISHO_PALETTE.teeBase} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.45" />
              <path d="M 118 292 L 143 296" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" />
            </g>
          ) : (
            <g>
              <path d="M 150 232 C 138 236, 130 246, 126 264 C 120 290, 116 318, 116 346 C 115 362, 116 374, 118 383 L 139 384 C 140 356, 142 328, 146 302 C 148 284, 152 270, 156 262 Z" fill={sleeveFill} stroke={sleeveStroke} strokeWidth="1.5" />
              {isBishoJacket && (
                <>
                  <path d="M 129 252 L 122 372" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="3.6" />
                  <path d="M 118 374 L 139 375 L 139 384 L 118 383 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                </>
              )}
              {isBishoHoodie && (
                <>
                  <path d="M 130 254 L 123 374" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.35" />
                  <path d="M 118 374 L 139 375 L 139 384 L 118 383 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                </>
              )}
              {isBishoBlazer && (
                <>
                  <path d="M 118 373 L 139 374 L 139 384 L 118 383 Z" fill={BISHO_PALETTE.obsidianAlt} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                  <circle cx="124" cy="378" r="1.4" fill={BISHO_PALETTE.silverTrim} />
                  <circle cx="129" cy="378.5" r="1.4" fill={BISHO_PALETTE.silverTrim} />
                </>
              )}
              {outfitStyle === 'street_jacket' && (
                <path d="M 129 258 L 122 366" fill="none" stroke={accentPal.base} strokeWidth="3.2" opacity="0.88" />
              )}
              {!isBishoOutfit && (
                <path d="M 129 308 Q 125 340 126 376" fill="none" stroke={clothPal.shadow} strokeWidth="1.9" />
              )}
            </g>
          )}
          <path d="M 121 384 C 118 394, 119 407, 124 413 C 127 416, 131 414, 133 410 C 136 412, 138 408, 137 400 C 137 393, 136 388, 134 384 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.3" />
        </g>
      </g>

      {/* SCULPTED 3/4 HEAD, NEAR EAR, PERSPECTIVE FACE & FRONT HAIR */}
      <g transform={`translate(${headDx.toFixed(2)}, 0)`}>
        {/* Single Visible Near Left Ear */}
        <path d="M 137 128 C 128 126, 127 146, 135 154 C 139 156, 141 150, 141 144 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.35" />
        <path d="M 133 135 Q 132 142 136 146" fill="none" stroke={skinShadow} strokeWidth="1.3" />
        {accessories.has('pearl_earrings') && (
          <g>
            <line x1="135" y1="150" x2="135" y2="158" stroke="#D9B166" strokeWidth="1.4" />
            <circle cx="135" cy="161" r="3.4" fill="#FAF8F5" stroke="#8C6E63" strokeWidth="1.0" />
          </g>
        )}
        {accessories.has('gold_hoops') && (
          <circle cx="135" cy="159" r="5.2" fill="none" stroke="#D4A64A" strokeWidth="1.75" />
        )}

        {/* Asymmetric 3/4 Head Contour */}
        <g transform={`translate(180, 0) scale(${(0.95 + (faceWidth - 1) * 0.5).toFixed(3)}, 1) translate(-180, 0)`}>
          <path d={get3QHeadPath()} fill={skinBase} stroke={skinLine} strokeWidth="1.45" />
          <path d="M 138 106 C 142 75, 162 70, 184 70 C 206 70, 221 76, 223 106 L 220 116 Q 202 104 182 112 Q 160 104 140 116 Z" fill="rgba(40,20,30,0.12)" />
        </g>

        {/* Blush */}
        {config.blushEnabled && (
          <g opacity={expr === 'shy' ? 0.72 : expr === 'happy' ? 0.56 : 0.36}>
            <ellipse cx={nearEyeX - 5} cy={151} rx="12" ry="6.5" fill={`url(#${uid}_blushGrad)`} />
            <ellipse cx={farEyeX + 3} cy={151} rx="9" ry="5.5" fill={`url(#${uid}_blushGrad)`} />
          </g>
        )}

        {/* Perspective-Accurate Eyes */}
        {render3QEye(false)}
        {render3QEye(true)}

        {/* 3/4 Nose Shifted Right */}
        {noseStyle === 'dot' ? (
          <circle cx="194" cy="153" r="1.4" fill={skinLine} opacity="0.72" />
        ) : noseStyle === 'line' ? (
          <path d="M 193 145 Q 196 151 193 155" fill="none" stroke={skinLine} strokeWidth="1.35" opacity="0.72" />
        ) : (
          <path d="M 193 147 L 196.5 153 L 192.5 155.5" fill="none" stroke={skinLine} strokeWidth="1.4" opacity="0.78" />
        )}

        {/* 3/4 Mouth Shifted Right */}
        {expr === 'happy' ? (
          <path d="M 183 168 Q 192 178 202 168 Q 192 172 183 168 Z" fill="#F08A9B" stroke={featureInk} strokeWidth="1.4" />
        ) : expr === 'surprised' ? (
          <ellipse cx="192" cy="171" rx="4.2" ry="5.0" fill="#F08A9B" stroke={featureInk} strokeWidth="1.4" />
        ) : expr === 'shy' ? (
          <path d="M 187 170 Q 192 173 197 170" fill="none" stroke={featureInk} strokeWidth="1.5" />
        ) : expr === 'mysterious' ? (
          <path d="M 185 171 Q 193 171 200 168" fill="none" stroke={featureInk} strokeWidth="1.55" />
        ) : (
          <path d="M 184 169 Q 192 175 200 169" fill="none" stroke={featureInk} strokeWidth="1.6" />
        )}

        {/* 3/4 Glasses (Including Official BISHσ Prism Glasses) */}
        {glassesStyle !== 'none' && (
          <g>
            {glassesStyle === 'bisho_prism_glasses' ? (
              <g>
                {/* Near Geometric Polygon Lens */}
                <polygon
                  points={`${nearEyeX - 15},${eyeY - 9} ${nearEyeX + 13},${eyeY - 11} ${nearEyeX + 15},${eyeY + 8} ${nearEyeX + 3},${eyeY + 12} ${nearEyeX - 14},${eyeY + 7}`}
                  fill={`url(#${uid}_bishoLensGrad)`}
                  stroke={BISHO_PALETTE.obsidian}
                  strokeWidth="1.9"
                />
                {/* Far Perspective Polygon Lens */}
                <polygon
                  points={`${farEyeX - 11},${eyeY - 11} ${farEyeX + 12},${eyeY - 9} ${farEyeX + 11},${eyeY + 7} ${farEyeX - 2},${eyeY + 11} ${farEyeX - 12},${eyeY + 8}`}
                  fill={`url(#${uid}_bishoLensGrad)`}
                  stroke={BISHO_PALETTE.obsidian}
                  strokeWidth="1.8"
                />
                {/* Diagonal Violet-Magenta Specular Glint */}
                <line x1={nearEyeX - 9} y1={eyeY - 6} x2={nearEyeX + 5} y2={eyeY + 7} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" opacity="0.82" />
                <line x1={farEyeX - 6} y1={eyeY - 6} x2={farEyeX + 4} y2={eyeY + 6} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" opacity="0.8" />
                {/* Bridge & Near Temple Arm with σ Hinge */}
                <path d={`M ${nearEyeX + 14} ${eyeY - 6} Q 189 ${eyeY - 9} ${farEyeX - 11} ${eyeY - 6}`} fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="1.8" />
                <line x1={nearEyeX - 15} y1={eyeY - 5} x2="136" y2={eyeY - 3} stroke={BISHO_PALETTE.obsidian} strokeWidth="2.0" />
                <rect x={nearEyeX - 21} y={eyeY - 7.5} width="7" height="4.2" rx="1.2" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="0.9" />
              </g>
            ) : (
              <g
                fill={glassesStyle === 'sunglasses' ? 'rgba(20,18,32,0.8)' : 'rgba(220,238,255,0.22)'}
                stroke={glassesStyle === 'round_gold' ? '#C99E52' : glassesStyle === 'half_rim' ? '#94A3B8' : '#231E2E'}
                strokeWidth="1.8"
              >
                <ellipse cx={nearEyeX} cy={eyeY + 1} rx={15 * eyeSize} ry={11.5 * eyeSize} />
                <ellipse cx={farEyeX} cy={eyeY + 1} rx={12 * eyeSize} ry={11 * eyeSize} />
                <path d={`M ${nearEyeX + 14 * eyeSize} ${eyeY - 2} Q 189 ${eyeY - 6} ${farEyeX - 11 * eyeSize} ${eyeY - 2}`} fill="none" />
                <line x1={nearEyeX - 15 * eyeSize} y1={eyeY - 2} x2="136" y2={eyeY - 3} />
              </g>
            )}
          </g>
        )}

        {/* 3/4 FRONT HAIR, SWEPT BANGS & SIDE LOCKS */}
        <path d="M 134 94 C 122 128, 124 172, 138 210 C 142 184, 141 148, 142 110 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.4" />
        <path d="M 220 96 C 228 128, 228 168, 218 202 C 216 178, 216 146, 214 112 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />
        <path
          d="M 124 114 C 124 64, 152 54, 182 54 C 210 54, 228 66, 226 112 C 218 98, 210 94, 202 112 C 196 96, 188 94, 180 114 C 174 96, 166 94, 160 112 C 152 96, 144 94, 138 112 C 132 98, 128 100, 124 114 Z"
          fill={hairPal.base}
          stroke={hairPal.line}
          strokeWidth="1.45"
        />
        <path d="M 140 84 Q 178 72 214 84" fill="none" stroke={hairPal.highlight} strokeWidth="4.6" opacity="0.68" />
        <path d="M 180 54 C 175 40, 189 34, 198 40 C 187 41, 183 47, 182 54" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />

        {/* 3/4 Head Accessories */}
        {accessories.has('hair_clips') && (
          <g transform="translate(144, 102) rotate(-18)">
            <rect x="-8.5" y="-2.5" width="17" height="4.2" rx="2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.15" />
            <rect x="-7" y="3" width="15" height="3.8" rx="1.8" transform="rotate(14)" fill="#F5D782" stroke="#8B6B2E" strokeWidth="1.05" />
          </g>
        )}
        {accessories.has('side_ribbon') && (
          <g transform="translate(142, 84) rotate(-22) scale(0.76)" stroke={accentPal.line} strokeWidth="1.5">
            <path d="M -2 3 L -11 25 L -3 21 Z M 2 3 L 11 25 L 3 21 Z" fill={accentPal.shadow} />
            <path d="M 0 0 C -11 -13, -24 -9, -19 4 C -15 11, -5 6, 0 2 Z M 0 0 C 11 -13, 24 -9, 19 4 C 15 11, 5 6, 0 2 Z" fill={accentPal.base} />
            <circle cx="0" cy="1" r="4.5" fill={accentPal.highlight} />
          </g>
        )}
        {accessories.has('headphones') && (
          <g>
            <path d="M 134 118 C 132 50, 228 50, 228 114" fill="none" stroke="#2A2638" strokeWidth="7.2" />
            <path d="M 134 118 C 132 50, 228 50, 228 114" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <rect x="124" y="114" width="16" height="31" rx="8" fill="#2B2638" stroke="#241E2E" strokeWidth="1.3" />
            <rect x="128" y="119" width="8" height="21" rx="4" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
            <rect x="223" y="116" width="9" height="27" rx="4.5" fill="#2B2638" stroke="#241E2E" strokeWidth="1.2" />
          </g>
        )}
        {accessories.has('beret') && (
          <g transform="translate(-2, -3)" stroke={accentPal.line} strokeWidth="1.4">
            <path d="M 184 46 L 188 38" fill="none" strokeWidth="2.1" />
            <path d="M 122 82 C 114 60, 146 42, 184 45 C 218 48, 238 62, 230 84 C 206 74, 148 74, 122 82 Z" fill={accentPal.base} />
          </g>
        )}

        {/* OFFICIAL BISHσ ORBITAL HEADPHONES (3/4 View) */}
        {accessories.has('bisho_orbital_headphones') && (
          <g>
            <path d="M 134 118 C 132 48, 228 48, 228 114" fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="7.6" />
            <path d="M 134 118 C 132 48, 228 48, 228 114" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.5" opacity="0.7" />
            <path d="M 152 60 Q 182 49 210 60" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.3" />
            <g transform="translate(133, 130)">
              <polygon points="-9,-16 9,-16 14,0 9,16 -9,16 -14,0" fill={BISHO_PALETTE.obsidian} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.35" />
              <polygon points="-6,-11.5 6,-11.5 9.5,0 6,11.5 -6,11.5 -9.5,0" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.65" />
              <text x="0" y="1" textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="900" fill="#E9D5FF" transform={mirrored ? 'scale(-1,1)' : undefined}>
                σ
              </text>
            </g>
            <rect x="223" y="116" width="9" height="27" rx="4" fill={BISHO_PALETTE.obsidian} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.2" />
          </g>
        )}

        {/* OFFICIAL BISHσ GEOMETRIC CAP (3/4 View with Angled Visor & Centered Planet Emblem) */}
        {accessories.has('bisho_geo_cap') && (
          <g>
            {/* Structured Obsidian Crown */}
            <path
              d="M 126 94 C 126 58, 150 46, 180 46 C 210 46, 228 60, 228 94 L 222 100 L 130 100 Z"
              fill={BISHO_PALETTE.obsidian}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.45"
            />
            {/* Angular Front Crown Panel */}
            <path d="M 164 49 L 208 54 L 222 95 L 154 96 Z" fill={BISHO_PALETTE.slatePanel} />
            <path d="M 164 49 L 154 96 M 208 54 L 222 95" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="0.95" />
            {/* Angled 3/4 Geometric Visor */}
            <path
              d="M 148 93 Q 196 86 248 94 C 252 98, 246 105, 232 106 Q 186 98 144 100 Z"
              fill={BISHO_PALETTE.obsidianDeep}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.4"
            />
            <path d="M 146 98 Q 192 94 244 102" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.7" />
            <circle cx="180" cy="47.5" r="2.6" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.violet} strokeWidth="0.9" />
            {/* Glowing Planet Emblem on Front 3/4 Crown */}
            <BishoMiniEmblem uid={uid} x={191} y={74} scale={0.76} />
          </g>
        )}
      </g>
    </g>
  );
};

export const FrontThreeQuarterView = React.memo(FrontThreeQuarterViewInner);
