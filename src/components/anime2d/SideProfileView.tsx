import React from 'react';
import { Anime2DViewProps } from './types';
import { BISHO_PALETTE, BishoMiniEmblem } from './BishoBrandParts';

/**
 * MASTER FRAME 3: SCULPTED ANIME SIDE PROFILE (90° facing right; mirrored for 270°)
 * - 100% opaque single-layer frame, zero cross-fade ghosting
 * - Graceful S-curve posture, rounded cranium, delicate nose/lip/chin contour,
 *   angled slender neck, curved elbow-bent arm, contoured legs with far-leg depth peek
 * - Exact shared vertical landmarks: Crown Y=54, Eye Y=132, Chin Y=194,
 *   Shoulders Y=230..244, Waist Y=330..338, Knee Y=492, Ankle Y=626, Sole Y=665
 */
const SideProfileViewInner: React.FC<Anime2DViewProps> = ({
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
  irisBright,
  featureInk,
  lashInk,
  sockFill,
  sockLine,
  eyeSize,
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

  const noseTipX = noseStyle === 'dot' ? 221 : noseStyle === 'line' ? 224 : 226;
  const sideMouthPath =
    expr === 'happy'
      ? 'M 216 167 Q 210 173 204 170 Q 210 177 216 172'
      : expr === 'surprised'
        ? 'M 216 168 C 211 168, 210 175, 215 175'
        : expr === 'shy'
          ? 'M 216 169 Q 212 172 208 170'
          : expr === 'mysterious'
            ? 'M 216 170 Q 211 169 206 168'
            : 'M 216 169 Q 210 172 205 169';

  const irisGradId = `${uid}_sideIris`;
  const sideEyeScale = Math.max(0.85, Math.min(1.18, eyeSize));

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* BACK HAIR FLOWING BEHIND CRANIUM & UPPER BACK */}
      <g transform={`translate(${(headDx * 0.9).toFixed(2)}, 0)`}>
        {hairStyle === 'side_ponytail' && (
          <g>
            <path d="M 136 108 C 94 114, 82 176, 98 256 C 106 292, 120 322, 134 338 C 134 312, 128 296, 140 318 C 148 288, 140 242, 148 198 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 122 136 C 104 172, 108 232, 124 282" fill="none" stroke={hairPal.shadow} strokeWidth="2.8" opacity="0.65" />
            <ellipse cx="136" cy="112" rx="7.5" ry="5" transform="rotate(-18 136 112)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          </g>
        )}
        {hairStyle === 'long_silky' && (
          <g>
            <path
              d="M 132 104 C 110 178, 106 286, 114 392 C 128 378, 134 364, 142 388 C 154 366, 160 322, 166 254 L 166 110 Z"
              fill={hairPal.deep}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
            <path d="M 126 182 C 122 252, 124 318, 130 370" fill="none" stroke={hairPal.shadow} strokeWidth="2.2" opacity="0.7" />
          </g>
        )}
        {hairStyle === 'sleek_bob' && (
          <path d="M 126 114 C 118 164, 128 208, 152 222 L 178 214 L 174 112 Z" fill={hairPal.deep} stroke={hairPal.line} strokeWidth="1.5" />
        )}
        {hairStyle === 'twin_tails' && (
          <g>
            <path d="M 138 92 C 96 98, 78 166, 90 254 C 96 288, 108 318, 120 330 C 120 304, 124 292, 130 314 C 138 278, 132 226, 138 180 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <ellipse cx="138" cy="96" rx="7" ry="4.5" transform="rotate(-24 138 96)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          </g>
        )}
        {hairStyle === 'royal_bun' && (
          <g>
            <ellipse cx="144" cy="60" rx="24" ry="20" transform="rotate(-24 144 60)" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 128 60 Q 146 46 162 60" fill="none" stroke={hairPal.shadow} strokeWidth="2.3" />
          </g>
        )}
        {hairStyle === 'wavy_classic' && (
          <path
            d="M 130 112 C 114 144, 128 178, 114 214 C 104 244, 120 274, 110 308 C 108 326, 120 340, 136 346 C 146 326, 154 336, 162 344 L 168 112 Z"
            fill={hairPal.deep}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
        {hairStyle === 'wolf_cut' && (
          <path
            d="M 128 112 C 116 154, 120 190, 102 222 L 120 216 C 112 246, 110 272, 102 292 C 122 282, 134 268, 146 250 L 154 282 C 162 264, 168 232, 172 194 L 168 112 Z"
            fill={hairPal.deep}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
      </g>

      {/* BODY, S-CURVE TORSO, LEGS, LOWER OUTFIT, SIDE SHOES & SCULPTED ARM */}
      <g transform={`translate(${bodyDx.toFixed(2)}, 0)`}>
        {/* Contoured Standing Side Legs (Far Leg Silhouette Peek + Near Sculpted Leg) */}
        {showFullLegs && (
          <g>
            {/* Subtle Far Leg Peek for 3D Depth */}
            <path
              d="M 176 376 C 178 422, 184 460, 188 492 C 186 530, 188 570, 189 624 L 200 624 C 204 568, 206 528, 201 490 C 205 454, 204 416, 198 376 Z"
              fill={skinShadow}
              stroke={skinLine}
              strokeWidth="1.3"
            />
            {/* Near Sculpted Anime Leg (Thigh Curve -> Knee Y=492 -> Calf -> Ankle Y=626) */}
            <path
              d="M 162 374 C 156 420, 160 460, 167 492 C 160 526, 160 564, 168 626 L 182 626 C 186 572, 192 532, 188 494 C 194 456, 194 416, 188 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
            <path d="M 186 488 Q 190 494 186 500" fill="none" stroke={skinShadow} strokeWidth="1.5" opacity="0.55" />

            {lowerOutfit !== 'classic_pants' && shoesStyle !== 'heels' && (
              <g fill={sockFill} stroke={sockLine} strokeWidth="1.25">
                <path d={`M 186 ${sockTopY} L 203 ${sockTopY} L 200 624 L 188 624 Z`} opacity="0.88" />
                <path d={`M 163 ${sockTopY} Q 176 ${sockTopY + 3} 189 ${sockTopY} L 183 626 L 168 626 Z`} />
                <path d={`M 164 ${sockTopY + 7} Q 176 ${sockTopY + 9} 188 ${sockTopY + 7}`} fill="none" stroke={accentPal.base} strokeWidth="1.8" />
              </g>
            )}
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <path d="M 168 596 L 183 596 L 182 626 L 169 626 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.35" />
        )}

        {/* SIDE-PROFILE LOWER OUTFIT */}
        {lowerOutfit === 'pleated_skirt' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 160 332 L 194 332 C 204 368, 212 410, 218 446 Q 178 456 138 446 C 144 410, 152 368, 160 332 Z"
              fill={clothPal.base}
            />
            <g stroke={clothPal.shadow} strokeWidth="1.5">
              <line x1="166" y1="342" x2="152" y2="447" />
              <line x1="177" y1="342" x2="177" y2="450" />
              <line x1="188" y1="342" x2="200" y2="447" />
            </g>
            <path d="M 141 437 Q 178 447 215 437" fill="none" stroke={accentPal.base} strokeWidth="2.8" />
            <rect x="159" y="328" width="36" height="10" rx="2" fill={clothPal.shadow} />
          </g>
        )}

        {lowerOutfit === 'classic_pants' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 160 330 L 195 330 C 204 380, 206 492, 198 616 L 186 616 L 184 618 L 164 618 C 156 496, 154 380, 160 330 Z"
              fill={clothPal.base}
            />
            <path d="M 178 340 L 178 614" fill="none" stroke={clothPal.shadow} strokeWidth="1.5" opacity="0.65" />
            <rect x="159" y="328" width="36" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 160 332 L 194 332 C 210 416, 220 510, 226 604 Q 178 620 132 606 C 138 512, 148 416, 160 332 Z"
              fill={clothPal.base}
            />
            <path d="M 168 354 C 162 446, 156 530, 152 604 M 186 354 C 194 446, 200 530, 204 602" fill="none" stroke={clothPal.shadow} strokeWidth="1.8" opacity="0.68" />
            <path d="M 135 594 Q 178 608 223 593" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <path d="M 160 332 Q 178 340 194 332" fill="none" stroke={accentPal.base} strokeWidth="4.0" />
          </g>
        )}

        {lowerOutfit === 'chic_shorts' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 160 330 L 195 330 L 204 406 L 154 408 Z" fill={clothPal.base} />
            <rect x="154" y="400" width="50" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="159" y="328" width="36" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {/* SIDE-PROFILE SHOES (Proper Facing-Right Toe Box, Sole Resting at Y=665) */}
        {[
          { dx: 14, dy: -2, isFar: true },
          { dx: 0, dy: 0, isFar: false },
        ].map((sh, i) => (
          <g key={`sshoe_${i}`} transform={`translate(${sh.dx}, ${sh.dy})`} opacity={sh.isFar ? 0.9 : 1}>
            {shoesStyle === 'sneakers' && (
              <g stroke="#262230" strokeWidth="1.4">
                <path d="M 167 624 L 182 624 L 189 644 L 209 648 C 216 650, 217 663, 209 665 L 166 665 C 163 665, 163 656, 165 646 Z" fill={sh.isFar ? '#DFDFE6' : '#F5F5F7'} />
                <path d="M 165 657 L 214 657 L 213 665 L 165 665 Z" fill="#FFFFFF" />
                <path d="M 173 644 L 198 652" stroke={accentPal.base} strokeWidth="2.8" />
              </g>
            )}
            {shoesStyle === 'boots' && (
              <g stroke="#1C1824" strokeWidth="1.4">
                <path d="M 164 562 Q 174 566 185 562 L 187 642 L 209 648 C 216 650, 216 664, 208 665 L 164 665 Z" fill="#292534" />
                <path d="M 164 658 L 213 658 L 212 665 L 164 665 Z" fill="#181520" />
                <path d="M 165 614 L 186 614" stroke={accentPal.base} strokeWidth="2.4" />
              </g>
            )}
            {shoesStyle === 'loafers' && (
              <g stroke="#241918" strokeWidth="1.4">
                <path d="M 167 626 Q 175 632 183 626 L 190 645 L 210 649 C 216 651, 216 664, 207 665 L 165 665 Z" fill="#3A2322" />
                <path d="M 165 658 L 213 658 L 212 665 L 165 665 Z" fill="#211414" />
                <rect x="184" y="641" width="11" height="4.5" rx="1.5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
              </g>
            )}
            {shoesStyle === 'heels' && (
              <g stroke="#241922" strokeWidth="1.35">
                <path d="M 166 624 L 179 624 L 192 650 L 211 653 C 216 655, 215 665, 207 665 L 189 665 L 175 648 L 173 665 L 167 665 L 167 644 Z" fill={clothPal.base} />
                <line x1="166" y1="626" x2="181" y2="626" stroke={accentPal.base} strokeWidth="2.2" />
              </g>
            )}
          </g>
        ))}

        {/* GRACEFULLY ANGLED SLENDER SIDE NECK (Tilted slightly forward) */}
        <path
          d="M 165 182 C 166 198, 165 214, 162 228 L 191 228 C 190 212, 191 196, 193 182 Z"
          fill={skinBase}
          stroke={skinLine}
          strokeWidth="1.4"
        />
        <path d="M 166 184 Q 182 204 193 184 L 192 206 Q 180 214 166 204 Z" fill={`url(#${uid}_neckShadow)`} />

        {/* S-CURVE SIDE-PROFILE UPPER TORSO OUTFITS (All 10 Outfits) */}
        {outfitStyle === 'hoodie' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 160 228 C 154 244, 152 276, 156 306 C 158 320, 160 330, 160 338 L 196 338 C 202 316, 206 292, 204 274 C 202 254, 196 238, 192 228 Z" fill={clothPal.base} />
            <path d="M 146 226 C 142 208, 164 202, 184 212 C 194 218, 196 236, 182 246 C 162 256, 146 244, 146 226 Z" fill={clothPal.shadow} />
            <path d="M 192 246 Q 198 274 196 298" fill="none" stroke={accentPal.base} strokeWidth="2.8" />
          </g>
        )}
        {outfitStyle === 'school_blazer' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 162 228 C 155 246, 153 278, 157 308 C 159 322, 160 330, 160 338 L 196 338 C 202 314, 205 292, 203 272 C 200 254, 195 238, 191 228 Z" fill={clothPal.base} />
            <path d="M 186 228 L 201 268 L 192 276 L 180 232 Z" fill="#FFFFFF" stroke="#B6B0C6" strokeWidth="1.2" />
            <path d="M 196 254 C 204 248, 212 254, 206 264 L 195 262 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
          </g>
        )}
        {outfitStyle === 'evening_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 162 226 C 157 242, 156 256, 156 272 L 200 272 C 198 254, 194 238, 191 226 Z" fill={skinBase} stroke={skinLine} />
            <path d="M 174 230 L 178 272" stroke={accentPal.base} strokeWidth="3.0" />
            <path d="M 156 270 Q 178 282 202 270 C 205 294, 201 316, 195 338 L 160 338 C 158 314, 155 292, 156 270 Z" fill={clothPal.base} />
            <path d="M 156 276 Q 178 288 202 276" fill="none" stroke={accentPal.base} strokeWidth="2.8" />
          </g>
        )}
        {outfitStyle === 'street_jacket' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 160 228 C 154 246, 152 278, 156 308 L 160 338 L 196 338 C 203 314, 206 292, 204 272 C 201 254, 196 238, 191 228 Z" fill={clothPal.base} />
            <path d="M 191 232 L 204 274 L 196 338 L 188 338 L 194 276 L 185 232 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
          </g>
        )}
        {outfitStyle === 'knit_sweater' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 160 228 C 154 246, 152 278, 156 308 L 160 338 L 196 338 C 203 314, 206 292, 204 272 C 201 254, 196 238, 191 228 Z" fill={clothPal.base} />
            <path d="M 161 210 Q 178 216 193 210 L 195 234 Q 178 242 159 234 Z" fill={clothPal.shadow} />
          </g>
        )}
        {outfitStyle === 'classic_coat' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 160 228 C 153 246, 151 278, 155 308 L 159 340 L 197 340 C 204 316, 207 292, 204 272 C 201 254, 196 238, 191 228 Z" fill={clothPal.base} />
            <path d="M 184 228 L 202 268 L 192 276 L 178 232 Z" fill={clothPal.shadow} />
            <circle cx="195" cy="316" r="2.8" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.1" />
          </g>
        )}

        {/* OFFICIAL BISHσ SIDE-PROFILE UPPER OUTFITS */}
        {outfitStyle === 'bisho_tech_hoodie' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 159 228 C 153 244, 151 276, 155 308 L 160 340 L 196 340 C 203 316, 207 292, 205 272 C 202 254, 196 238, 191 228 Z" fill={BISHO_PALETTE.obsidianDeep} />
            {/* Angular Shoulder Panel & Neon Piping */}
            <path d="M 158 232 L 191 232 L 195 256 L 155 256 Z" fill={BISHO_PALETTE.slateShoulder} />
            <path d="M 155 256 L 198 256 M 160 334 L 196 334" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            {/* Structured Draped Side Hood */}
            <path d="M 144 224 C 140 206, 162 200, 184 210 C 194 216, 196 234, 180 244 C 158 256, 144 242, 144 224 Z" fill={BISHO_PALETTE.obsidianAlt} />
            <path d="M 146 238 Q 168 250 186 240" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.2" />
            {/* Silver-Tipped Drawstring */}
            <path d="M 193 246 Q 200 274 198 296" fill="none" stroke={BISHO_PALETTE.violet} strokeWidth="2.0" />
            <rect x="196" y="294" width="3.8" height="7" rx="1.5" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="0.8" />
          </g>
        )}

        {outfitStyle === 'bisho_orbital_jacket' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 160 228 C 154 246, 152 276, 156 306 L 160 334 L 196 334 C 203 312, 206 290, 204 272 C 201 254, 196 238, 191 228 Z" fill={BISHO_PALETTE.obsidian} />
            <path d="M 156 248 L 198 248 L 202 272 L 154 268 Z" fill={BISHO_PALETTE.slatePanel} />
            {/* Luminous Collar, Front Zip & Cropped Hem Piping */}
            <path d="M 161 226 Q 178 234 193 226" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.0" />
            <line x1="196" y1="242" x2="195" y2="332" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.6" />
            <line x1="160" y1="329" x2="196" y2="329" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
            <BishoMiniEmblem uid={uid} x={193} y={260} scale={0.45} />
          </g>
        )}

        {outfitStyle === 'bisho_royal_blazer' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 161 228 C 154 246, 152 278, 156 308 L 160 340 L 196 340 C 203 314, 206 292, 204 272 C 201 254, 196 238, 191 228 Z" fill={BISHO_PALETTE.obsidian} />
            {/* White Mock-Neck Inner Collar */}
            <path d="M 176 218 L 193 218 L 196 238 L 178 238 Z" fill={BISHO_PALETTE.white} stroke={BISHO_PALETTE.slatePanel} strokeWidth="1.0" />
            {/* Satin Purple-Magenta Notched Lapel */}
            <path d="M 184 228 L 203 272 L 194 282 L 176 236 Z" fill={`url(#${uid}_bishoPipingGrad)`} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.0" />
            <BishoMiniEmblem uid={uid} x={191} y={258} scale={0.42} />
            <circle cx="195" cy="306" r="2.3" fill={BISHO_PALETTE.silverTrim} />
            <circle cx="194" cy="320" r="2.3" fill={BISHO_PALETTE.silverTrim} />
          </g>
        )}

        {outfitStyle === 'bisho_core_tee' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 159 228 C 154 246, 152 278, 155 308 L 158 338 L 198 338 C 203 314, 206 292, 204 272 C 201 254, 196 238, 191 228 Z" fill={BISHO_PALETTE.teeBase} />
            <line x1="158" y1="331" x2="198" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.5" />
            <line x1="158" y1="335" x2="197" y2="335" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="0.9" />
          </g>
        )}

        {/* Side Neck & Shoulder-Wrapping Sling Accessories */}
        {accessories.has('choker') && (
          <path d="M 164 208 Q 178 214 192 208 L 192 214 Q 178 220 164 214 Z" fill="#221C2A" stroke="#17121E" strokeWidth="1.15" />
        )}
        {accessories.has('silver_necklace') && (
          <path d="M 164 222 Q 184 242 195 232" fill="none" stroke="#DCE3EF" strokeWidth="1.4" />
        )}
        {accessories.has('bisho_planet_pendant') && (
          <g>
            <path d="M 164 220 Q 186 244 197 238" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.4" />
            <BishoMiniEmblem uid={uid} x={198} y={244} scale={0.48} />
          </g>
        )}
        {accessories.has('scarf') && (
          <g stroke={accentPal.line} strokeWidth="1.35">
            <path d="M 184 224 L 200 222 L 204 276 L 188 278 Z" fill={accentPal.base} />
            <path d="M 157 212 C 158 198, 198 198, 200 214 C 202 232, 190 240, 178 240 C 164 240, 155 230, 157 212 Z" fill={accentPal.base} />
          </g>
        )}
        {accessories.has('bisho_crossbody_sling') && (
          <g>
            {/* Structured Obsidian Sling Wrapping Over Shoulder & Across Side Torso */}
            <path d="M 170 228 L 184 228 L 198 296 L 186 300 Z" fill={BISHO_PALETTE.obsidianDeep} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.3" />
            <path d="M 176 229 L 192 296" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            <path d="M 154 294 L 198 302 L 196 334 L 154 328 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.35" />
            <line x1="156" y1="306" x2="196" y2="312" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
          </g>
        )}

        {/* SCULPTED HANGING SIDE ARM WITH GENTLE ELBOW BEND & CURVED HAND */}
        <g>
          {isOpenShoulderOutfit ? (
            <path
              d="M 168 248 C 162 276, 160 304, 164 326 C 168 348, 173 368, 176 385 L 188 384 C 186 362, 183 340, 180 318 C 178 294, 180 272, 183 252 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
          ) : isBishoTee ? (
            <g>
              <path
                d="M 166 294 C 165 320, 168 352, 174 385 L 187 384 C 184 352, 182 322, 182 296 Z"
                fill={skinBase}
                stroke={skinLine}
                strokeWidth="1.4"
              />
              <path
                d="M 164 234 C 156 244, 155 266, 158 296 L 188 298 C 190 270, 188 246, 181 234 Z"
                fill={BISHO_PALETTE.teeBase}
                stroke={BISHO_PALETTE.lineInk}
                strokeWidth="1.45"
              />
              <path d="M 158 292 L 188 294" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.7" />
            </g>
          ) : (
            <g>
              <path
                d="M 165 234 C 158 246, 156 280, 160 314 C 164 342, 168 366, 171 384 L 192 383 C 190 358, 187 334, 184 310 C 183 280, 185 250, 180 234 Z"
                fill={sleeveFill}
                stroke={sleeveStroke}
                strokeWidth="1.5"
              />
              {/* Razor-Sharp Geometric Violet Stripe Running Down Outer Sleeve for BISHσ Orbital Jacket */}
              {isBishoJacket && (
                <>
                  <path d="M 171 242 C 168 278, 171 312, 178 376" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="4.2" />
                  <path d="M 176 246 C 173 280, 176 314, 182 374" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.0" />
                  <path d="M 171 374 L 192 373 L 192 383 L 171 384 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                </>
              )}
              {isBishoHoodie && (
                <>
                  <path d="M 165 234 L 180 234 L 184 260 L 160 262 Z" fill={BISHO_PALETTE.slateShoulder} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.1" />
                  <path d="M 171 262 C 170 296, 173 332, 179 376" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.5" />
                  <path d="M 171 374 L 192 373 L 192 383 L 171 384 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                </>
              )}
              {isBishoBlazer && (
                <>
                  <path d="M 171 373 L 192 372 L 192 383 L 171 384 Z" fill={BISHO_PALETTE.obsidianAlt} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                  <circle cx="177" cy="378" r="1.5" fill={BISHO_PALETTE.silverTrim} />
                  <circle cx="183" cy="377.5" r="1.5" fill={BISHO_PALETTE.silverTrim} />
                </>
              )}
              {outfitStyle === 'street_jacket' && (
                <path d="M 171 248 C 169 286, 172 326, 179 372" fill="none" stroke={accentPal.base} strokeWidth="3.6" opacity="0.9" />
              )}
              {!isBishoOutfit && (
                <path d="M 167 310 Q 173 314 181 312" fill="none" stroke={clothPal.shadow} strokeWidth="1.8" opacity="0.7" />
              )}
            </g>
          )}

          {/* Sculpted Side Hand Resting Gracefully Near Hip */}
          <path
            d="M 175 384 C 174 396, 177 408, 182 414 C 185 416, 188 413, 189 408 C 192 409, 194 402, 192 394 C 191 389, 189 385, 187 383 Z"
            fill={skinBase}
            stroke={skinLine}
            strokeWidth="1.3"
          />
          <path d="M 182 400 L 184 412" fill="none" stroke={skinLine} strokeWidth="1.0" opacity="0.55" />
        </g>
      </g>

      {/* SCULPTED ANIME SIDE PROFILE HEAD (Rounded Cranium + Delicate Nose/Lips/Chin) */}
      <g transform={`translate(${headDx.toFixed(2)}, 0)`}>
        {/* Head Silhouette Facing Right */}
        <path
          d={`M 160 66 C 194 64, 214 84, 218 112 C 219 124, 218 134, 219 140 L ${noseTipX} 152 C 226 155, 221 157, 217 159 C 220 163, 220 166, 216 168 C 220 172, 218 176, 214 178 C 214 186, 208 194, 196 194 C 180 194, 165 186, 155 174 C 134 156, 126 130, 128 104 C 130 78, 144 68, 160 66 Z`}
          fill={skinBase}
          stroke={skinLine}
          strokeWidth="1.45"
        />

        {/* Soft Cheek Blush */}
        {config.blushEnabled && (
          <ellipse
            cx="204"
            cy="152"
            rx="11"
            ry="6.5"
            fill={`url(#${uid}_blushGrad)`}
            opacity={expr === 'shy' ? 0.72 : expr === 'happy' ? 0.56 : 0.36}
          />
        )}

        {/* Side Profile Mouth */}
        <path d={sideMouthPath} fill="none" stroke={featureInk} strokeWidth="1.65" />

        {/* Layered Side-Profile Anime Eye */}
        <g transform={`translate(206, 132) scale(${sideEyeScale})`}>
          {isBlinking ? (
            <path d="M -8 2 Q 2 5 11 1" fill="none" stroke={lashInk} strokeWidth="2.2" />
          ) : (
            <g>
              <defs>
                <linearGradient id={irisGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor={irisDark} />
                  <stop offset="55%" stopColor={rawIris} />
                  <stop offset="100%" stopColor={irisBright} />
                </linearGradient>
              </defs>
              {/* Sclera Wedge */}
              <path d="M -7 -5 C 1 -10, 9 -8, 11 -1 C 10 6, 4 10, -5 8 C -8 4, -9 -1, -7 -5 Z" fill="#FFFFFF" />
              {/* Side Iris & Pupil */}
              <g transform={`translate(${(gazeOffset.x * 0.45).toFixed(2)}, ${(gazeOffset.y * 0.45).toFixed(2)})`}>
                <ellipse cx="4.5" cy="1" rx="4.8" ry="8.4" fill={`url(#${irisGradId})`} />
                <ellipse cx="5.2" cy="1.2" rx="2.2" ry="4.2" fill="#181224" />
                <circle cx="3.2" cy="-3.2" r="2.1" fill="#FFFFFF" />
                <circle cx="6.2" cy="4.2" r="1.0" fill="#FFFFFF" opacity="0.88" />
              </g>
              {/* Upper & Lower Eyelashes */}
              <path
                d={
                  eyeShape === 'cat_eyes'
                    ? 'M -10 -2 C -2 -11, 7 -11, 13 -5'
                    : 'M -9 -3 C -1 -11, 7 -10, 12 -2'
                }
                fill="none"
                stroke={lashInk}
                strokeWidth={eyelashStyle === 'anime_dramatic' ? 3.0 : eyelashStyle === 'minimal' ? 1.8 : 2.4}
              />
              <path d="M -6 8 Q 3 10 10 6" fill="none" stroke={lashInk} strokeWidth="1.2" opacity="0.7" />
              {(eyelashStyle === 'long_lush' || eyelashStyle === 'cat_winged' || eyelashStyle === 'anime_dramatic') && (
                <path d="M 10 -4 L 16 -8 M 11 -1 L 16 -3" fill="none" stroke={lashInk} strokeWidth="1.5" />
              )}
              {/* Side Eyebrow */}
              <path
                d={
                  eyebrowStyle === 'confident'
                    ? 'M -8 -15 Q 3 -18 12 -14'
                    : eyebrowStyle === 'cute'
                      ? 'M -8 -14 Q 3 -19 11 -15'
                      : 'M -8 -15 Q 2 -18 11 -15'
                }
                fill="none"
                stroke={hairPal.line}
                strokeWidth="1.8"
              />
            </g>
          )}
        </g>

        {/* Detailed Side Ear & Earrings */}
        <path d="M 161 128 C 151 126, 150 148, 160 155 C 166 157, 169 149, 168 142 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.35" />
        <path d="M 157 135 Q 155 143 161 146" fill="none" stroke={skinShadow} strokeWidth="1.3" />
        {accessories.has('pearl_earrings') && (
          <g>
            <line x1="160" y1="154" x2="160" y2="162" stroke="#D9B166" strokeWidth="1.4" />
            <circle cx="160" cy="165" r="3.4" fill="#FAF8F5" stroke="#8C6E63" strokeWidth="1.0" />
          </g>
        )}
        {accessories.has('gold_hoops') && (
          <circle cx="160" cy="163" r="5.2" fill="none" stroke="#D4A64A" strokeWidth="1.75" />
        )}

        {/* Side-Profile Glasses (Including Official BISHσ Prism Glasses) */}
        {glassesStyle !== 'none' && (
          <g>
            {glassesStyle === 'bisho_prism_glasses' ? (
              <g>
                {/* Sharp Geometric Dark-Tinted Side Polygon Lens */}
                <polygon
                  points="206,121 221,123 220,141 210,143 204,136"
                  fill={`url(#${uid}_bishoLensGrad)`}
                  stroke={BISHO_PALETTE.obsidian}
                  strokeWidth="1.9"
                />
                {/* Diagonal Violet-Magenta Glass Specular Highlight */}
                <line x1="209" y1="125" x2="217" y2="136" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" opacity="0.85" />
                {/* Sleek Temple Arm with Crisp Silver-Purple σ Hinge Detail */}
                <path d="M 205 129 L 160 130 C 155 130, 152 135, 152 140" fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="2.3" />
                <line x1="204" y1="129" x2="162" y2="130" stroke={BISHO_PALETTE.silverTrim} strokeWidth="0.7" opacity="0.7" />
                <rect x="193" y="126.5" width="9" height="5" rx="1.5" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.0" />
                <text x="197.5" y="129.2" textAnchor="middle" dominantBaseline="central" fontSize="4.6" fontWeight="900" fill="#E9D5FF" transform={mirrored ? 'translate(395,0) scale(-1,1)' : undefined}>
                  σ
                </text>
              </g>
            ) : (
              <g>
                <path
                  d="M 212 121 L 219 121 L 219 143 L 211 143 Z"
                  fill={glassesStyle === 'sunglasses' ? 'rgba(20,18,32,0.82)' : 'rgba(220,238,255,0.22)'}
                  stroke={glassesStyle === 'round_gold' ? '#C99E52' : glassesStyle === 'half_rim' ? '#94A3B8' : '#231E2E'}
                  strokeWidth="2.0"
                />
                <path
                  d="M 211 129 L 160 130 C 156 130, 153 135, 153 140"
                  fill="none"
                  stroke={glassesStyle === 'round_gold' ? '#C99E52' : glassesStyle === 'half_rim' ? '#94A3B8' : '#231E2E'}
                  strokeWidth="1.9"
                />
              </g>
            )}
          </g>
        )}

        {/* ROUNDED CRANIUM HAIR CROWN + SWEPT SIDE BANGS + SIDE LOCK */}
        <path
          d="M 124 114 C 122 64, 150 52, 182 52 C 210 52, 224 68, 224 106 C 216 94, 206 96, 198 112 C 194 94, 186 92, 178 112 C 174 128, 172 152, 174 176 L 166 178 C 164 152, 162 132, 156 124 C 148 134, 148 158, 156 176 L 146 196 C 128 176, 124 146, 124 114 Z"
          fill={hairPal.base}
          stroke={hairPal.line}
          strokeWidth="1.5"
        />
        {/* Sweeping Front Side Lock Framing Cheek */}
        <path d="M 178 102 C 174 134, 178 176, 190 210 C 186 184, 186 150, 188 116 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />
        {/* Crown Highlight & Ahoge */}
        <path d="M 142 84 Q 178 72 212 86" fill="none" stroke={hairPal.highlight} strokeWidth="4.6" opacity="0.65" />
        <path d="M 180 54 C 176 40, 190 34, 200 40 C 188 41, 184 47, 183 54" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />

        {/* Side Head Accessories */}
        {accessories.has('hair_clips') && (
          <g transform="translate(182, 102) rotate(-14)">
            <rect x="-8" y="-2.5" width="16" height="4" rx="2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.1" />
            <rect x="-6.5" y="3" width="14" height="3.6" rx="1.8" transform="rotate(12)" fill="#F5D782" stroke="#8B6B2E" strokeWidth="1.0" />
          </g>
        )}
        {accessories.has('side_ribbon') && (
          <g transform="translate(152, 100) rotate(-18) scale(0.74)" stroke={accentPal.line} strokeWidth="1.5">
            <path d="M -2 3 L -11 26 L -3 21 Z" fill={accentPal.shadow} />
            <path d="M 2 3 L 11 26 L 3 21 Z" fill={accentPal.shadow} />
            <path d="M 0 0 C -11 -13, -24 -9, -19 4 C -15 11, -5 6, 0 2 Z" fill={accentPal.base} />
            <path d="M 0 0 C 11 -13, 24 -9, 19 4 C 15 11, 5 6, 0 2 Z" fill={accentPal.base} />
            <circle cx="0" cy="1" r="4.5" fill={accentPal.highlight} />
          </g>
        )}
        {accessories.has('headphones') && (
          <g>
            <path d="M 162 120 C 160 54, 174 48, 178 52" fill="none" stroke="#2A2638" strokeWidth="7.5" />
            <path d="M 162 120 C 160 54, 174 48, 178 52" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <ellipse cx="162" cy="134" rx="15" ry="18" fill="#2B2638" stroke="#241E2E" strokeWidth="1.4" />
            <ellipse cx="162" cy="134" rx="9" ry="11.5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.1" />
          </g>
        )}
        {accessories.has('beret') && (
          <g transform="translate(-4, -3)" stroke={accentPal.line} strokeWidth="1.4">
            <path d="M 176 46 L 172 38" fill="none" strokeWidth="2.1" />
            <path d="M 120 82 C 114 60, 146 42, 184 46 C 214 50, 232 66, 224 84 C 198 78, 146 82, 120 82 Z" fill={accentPal.base} />
          </g>
        )}

        {/* OFFICIAL BISHσ ORBITAL HEADPHONES (Hexagonal LED Earcup + Crisp σ Mark) */}
        {accessories.has('bisho_orbital_headphones') && (
          <g>
            <path d="M 162 120 C 158 52, 174 46, 180 50" fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="8.2" />
            <path d="M 162 120 C 158 52, 174 46, 180 50" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.6" opacity="0.72" />
            <path d="M 161 90 C 161 66, 168 54, 178 51" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.4" />
            <g transform="translate(162, 134)">
              {/* Outer Architectural Hexagonal Obsidian Shell */}
              <polygon points="-12,-18 12,-18 19,0 12,18 -12,18 -19,0" fill={BISHO_PALETTE.obsidian} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5" />
              {/* Glowing Violet-Magenta LED Ring */}
              <polygon points="-8,-13 8,-13 13,0 8,13 -8,13 -13,0" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.0" />
              {/* Crisp σ Mark on Outer Earcup */}
              <text
                x="0"
                y="1"
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily="'Outfit', system-ui, sans-serif"
                fontSize="13.5"
                fontWeight="900"
                fill="#E9D5FF"
                transform={mirrored ? 'scale(-1,1)' : undefined}
              >
                σ
              </text>
            </g>
          </g>
        )}

        {/* OFFICIAL BISHσ GEOMETRIC CAP (Crisp Side Visor Profile + Violet Edge Trim) */}
        {accessories.has('bisho_geo_cap') && (
          <g>
            {/* Structured Obsidian Crown */}
            <path
              d="M 124 94 C 124 60, 148 47, 178 47 C 206 47, 224 60, 224 94 L 220 100 L 128 100 Z"
              fill={BISHO_PALETTE.obsidian}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.45"
            />
            {/* Angular Side Crown Panel */}
            <path d="M 178 47 L 194 98 L 222 96 C 223 62, 204 48, 178 47 Z" fill={BISHO_PALETTE.slatePanel} />
            <line x1="178" y1="48" x2="194" y2="98" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.0" />
            {/* Side Visor Bill Extending Cleanly Right */}
            <path
              d="M 192 94 L 254 96 C 258 98, 255 104, 246 105 L 188 102 Z"
              fill={BISHO_PALETTE.obsidianDeep}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.4"
            />
            <path d="M 190 101 L 252 103" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.7" />
            <path d="M 128 96 L 194 96" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.25" />
            <circle cx="178" cy="48.5" r="2.6" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.violet} strokeWidth="0.9" />
            <BishoMiniEmblem uid={uid} x={208} y={76} scale={0.55} />
          </g>
        )}
      </g>
    </g>
  );
};

export const SideProfileView = React.memo(SideProfileViewInner);
