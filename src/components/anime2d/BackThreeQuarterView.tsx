import React from 'react';
import { Anime2DViewProps } from './types';
import { BISHO_PALETTE, BishoMiniEmblem, BishoWordmark } from './BishoBrandParts';

/**
 * MASTER FRAME 4: REAR 3/4 VIEW (135° facing back-right; mirrored for 225°)
 * - 100% opaque single-layer frame, ZERO front eyes/mouth (only subtle cheek/jaw/ear edge)
 * - Exact shared vertical landmarks: Crown Y=54, Chin Y=194, Shoulders Y=230..244,
 *   Waist Y=330..338, Knee Y=492, Ankle Y=626, Sole Y=665
 */
const BackThreeQuarterViewInner: React.FC<Anime2DViewProps> = ({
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

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* BODY, LEGS, ARMS, REAR-3/4 TORSO */}
      <g transform={`translate(${bodyDx.toFixed(2)}, 0)`}>
        {/* Far Right Arm Peeking Slightly Behind Right Torso Edge */}
        <g>
          {isOpenShoulderOutfit ? (
            <path
              d="M 208 248 C 218 278, 224 316, 224 378 L 212 378 C 211 334, 207 294, 200 264 Z"
              fill={skinShadow}
              stroke={skinLine}
              strokeWidth="1.35"
            />
          ) : isBishoTee ? (
            <g>
              <path
                d="M 218 292 C 222 322, 223 352, 222 378 L 211 378 C 210 348, 209 320, 206 296 Z"
                fill={skinShadow}
                stroke={skinLine}
                strokeWidth="1.35"
              />
              <path
                d="M 200 232 C 212 236, 220 246, 224 264 L 228 294 L 208 296 L 200 262 Z"
                fill={BISHO_PALETTE.obsidian}
                stroke={BISHO_PALETTE.lineInk}
                strokeWidth="1.4"
              />
            </g>
          ) : (
            <path
              d="M 200 232 C 213 236, 220 248, 224 274 C 228 310, 228 348, 227 378 L 210 378 C 209 342, 207 306, 200 264 Z"
              fill={isBishoOutfit ? BISHO_PALETTE.obsidian : clothPal.shadow}
              stroke={sleeveStroke}
              strokeWidth="1.45"
            />
          )}
          <path
            d="M 214 378 C 214 392, 217 406, 221 408 C 225 408, 227 396, 225 378 Z"
            fill={skinShadow}
            stroke={skinLine}
            strokeWidth="1.25"
          />
        </g>

        {/* Staggered Rear-3/4 Legs (Far Right Leg slightly forward, Near Left Leg in front) */}
        {showFullLegs && (
          <g>
            {/* Far Right Leg */}
            <path
              d="M 182 374 C 185 420, 189 458, 191 492 C 189 528, 192 568, 194 624 L 206 624 C 210 562, 212 524, 208 490 C 213 456, 214 416, 208 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.4"
            />
            {/* Near Left Leg */}
            <path
              d="M 152 374 C 149 422, 152 460, 158 494 C 154 528, 156 566, 162 626 L 175 626 C 178 568, 180 528, 178 494 C 180 456, 181 416, 180 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
            <g opacity="0.45" fill="none" stroke={skinShadow}>
              <path d="M 160 494 Q 167 490 174 494" strokeWidth="1.6" />
              <path d="M 193 491 Q 200 487 206 491" strokeWidth="1.5" />
            </g>
            {lowerOutfit !== 'classic_pants' && shoesStyle !== 'heels' && (
              <g fill={sockFill} stroke={sockLine} strokeWidth="1.25">
                <path d={`M 189 ${sockTopY} Q 199 ${sockTopY + 3} 209 ${sockTopY} L 205 624 L 193 624 Z`} />
                <path d={`M 156 ${sockTopY} Q 167 ${sockTopY + 3} 178 ${sockTopY} L 175 626 L 162 626 Z`} />
                <path
                  d={`M 157 ${sockTopY + 7} Q 167 ${sockTopY + 9} 177 ${sockTopY + 7} M 190 ${sockTopY + 7} Q 199 ${sockTopY + 9} 208 ${sockTopY + 7}`}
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
            <path d="M 192 594 L 204 594 L 203 624 L 193 624 Z" />
            <path d="M 162 596 L 175 596 L 174 626 L 163 626 Z" />
          </g>
        )}

        {/* REAR-3/4 LOWER OUTFIT */}
        {lowerOutfit === 'pleated_skirt' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 332 L 208 332 C 218 368, 226 410, 232 446 Q 182 458 128 448 C 134 412, 142 368, 150 332 Z"
              fill={clothPal.base}
            />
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
            <path
              d="M 150 330 L 208 330 C 214 374, 214 492, 208 616 L 188 616 C 186 526, 185 436, 183 398 C 180 436, 179 526, 178 618 L 157 618 C 149 492, 146 374, 150 330 Z"
              fill={clothPal.base}
            />
            <line x1="176" y1="336" x2="181" y2="396" stroke={clothPal.shadow} strokeWidth="1.4" />
            <path d="M 156 356 L 171 356 L 169 372 L 158 372 Z M 186 356 L 202 356 L 200 372 L 188 372 Z" fill={clothPal.shadow} opacity="0.38" />
            <rect x="149" y="328" width="60" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 332 L 208 332 C 222 416, 234 510, 240 604 Q 182 622 120 606 C 127 512, 138 416, 150 332 Z"
              fill={clothPal.base}
            />
            <path
              d="M 158 352 C 149 446, 142 530, 138 604 M 182 352 L 184 612 M 202 352 C 212 446, 218 530, 222 602"
              fill="none"
              stroke={clothPal.shadow}
              strokeWidth="1.8"
              opacity="0.7"
            />
            <path d="M 123 594 Q 182 610 237 593" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <path d="M 150 332 Q 180 340 208 332" fill="none" stroke={accentPal.base} strokeWidth="4.0" />
          </g>
        )}

        {lowerOutfit === 'chic_shorts' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 150 330 L 208 330 L 216 406 L 186 406 L 182 384 L 178 408 L 144 408 Z"
              fill={clothPal.base}
            />
            <rect x="144" y="401" width="34" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="186" y="399" width="30" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="149" y="328" width="60" height="10" rx="2" fill={clothPal.deep} />
          </g>
        )}

        {/* REAR-3/4 SHOES (Angled slightly right, Sole Y=665) */}
        {[
          { x: 193, yOff: -2 },
          { x: 162, yOff: 0 },
        ].map((foot, idx) => (
          <g key={`b3qshoe_${idx}`} transform={`translate(${foot.x - 162}, ${foot.yOff})`}>
            {shoesStyle === 'sneakers' && (
              <g stroke="#262230" strokeWidth="1.4">
                <path d="M 160 624 L 175 624 L 183 650 C 187 659, 184 665, 173 665 L 159 665 C 156 665, 156 658, 158 650 Z" fill="#F5F5F7" />
                <path d="M 157 657 L 185 657 L 184 665 L 158 665 Z" fill="#FFFFFF" />
                <path d="M 162 634 L 170 652" stroke={accentPal.base} strokeWidth="3.2" />
              </g>
            )}
            {shoesStyle === 'boots' && (
              <g stroke="#1C1824" strokeWidth="1.4">
                <path d="M 158 562 Q 168 566 177 562 L 178 648 C 186 652, 187 665, 174 665 L 158 665 Z" fill="#292534" />
                <path d="M 157 658 L 184 658 L 183 665 L 158 665 Z" fill="#181520" />
                <path d="M 158 614 L 178 614" stroke={accentPal.base} strokeWidth="2.4" />
              </g>
            )}
            {shoesStyle === 'loafers' && (
              <g stroke="#241918" strokeWidth="1.4">
                <path d="M 160 626 Q 168 631 176 626 L 184 652 C 186 660, 182 665, 172 665 L 158 665 Z" fill="#3A2322" />
                <path d="M 157 658 L 184 658 L 183 665 L 158 665 Z" fill="#211414" />
              </g>
            )}
            {shoesStyle === 'heels' && (
              <g stroke="#241922" strokeWidth="1.35">
                <path d="M 160 624 L 174 624 L 182 652 C 184 660, 180 665, 171 665 L 166 665 L 164 652 L 163 665 L 158 665 L 159 648 Z" fill={clothPal.base} />
                <line x1="159" y1="626" x2="175" y2="626" stroke={accentPal.base} strokeWidth="2.2" />
              </g>
            )}
          </g>
        ))}

        {/* NECK */}
        <path d="M 168 178 L 167 228 L 193 228 L 192 178 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.4" />
        <path d="M 168 180 Q 180 202 192 180 L 192 200 Q 180 214 168 200 Z" fill={skinShadow} opacity="0.45" />

        {/* REAR-3/4 UPPER OUTFIT (Shifted slightly left to expose rear back & right angle) */}
        {outfitStyle === 'hoodie' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 130 240, 128 248 C 130 278, 138 308, 146 338 L 210 338 C 218 308, 224 278, 224 248 C 222 240, 214 232, 202 228 Z" fill={clothPal.base} />
            <path d="M 142 226 C 140 206, 158 200, 174 200 C 194 200, 212 206, 208 226 C 206 258, 190 280, 172 280 C 154 280, 140 258, 142 226 Z" fill={clothPal.shadow} />
          </g>
        )}
        {outfitStyle === 'school_blazer' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 130 240, 128 248 C 133 278, 140 308, 146 338 L 210 338 C 217 308, 222 278, 224 248 C 222 240, 214 232, 202 228 Z" fill={clothPal.base} />
            <path d="M 154 226 Q 176 238 202 226" fill="none" stroke={clothPal.shadow} strokeWidth="4.0" />
            <line x1="173" y1="242" x2="174" y2="338" stroke={clothPal.shadow} strokeWidth="1.4" />
          </g>
        )}
        {outfitStyle === 'evening_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 154 226 C 143 233, 137 248, 135 274 L 218 274 C 216 248, 210 233, 202 226 Z" fill={skinBase} stroke={skinLine} />
            <path d="M 146 234 L 152 274 M 208 234 L 204 274" stroke={accentPal.base} strokeWidth="3.0" />
            <path d="M 135 268 Q 176 286 218 268 L 209 338 L 147 338 Z" fill={clothPal.base} />
            <path d="M 172 330 L 160 346 M 172 330 L 185 346" stroke={accentPal.base} strokeWidth="3.0" />
          </g>
        )}
        {outfitStyle === 'street_jacket' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 130 240, 128 248 C 133 278, 139 308, 145 338 L 212 338 C 218 308, 223 278, 224 248 C 222 240, 214 232, 202 228 Z" fill={clothPal.base} />
            <path d="M 156 264 L 188 264 L 185 292 L 160 292 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" opacity="0.88" />
          </g>
        )}
        {outfitStyle === 'knit_sweater' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 130 240, 128 248 C 132 278, 139 308, 146 338 L 210 338 C 218 308, 223 278, 224 248 C 222 240, 214 232, 202 228 Z" fill={clothPal.base} />
            <path d="M 158 210 Q 178 216 198 210 L 201 234 Q 178 242 155 234 Z" fill={clothPal.shadow} />
            <path d="M 158 252 L 156 334 M 175 248 L 175 334 M 192 252 L 194 334" stroke={clothPal.shadow} strokeWidth="1.3" opacity="0.5" />
          </g>
        )}
        {outfitStyle === 'classic_coat' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 129 240, 127 248 C 132 278, 139 308, 145 340 L 211 340 C 218 308, 223 278, 225 248 C 223 240, 214 232, 202 228 Z" fill={clothPal.base} />
            <line x1="173" y1="240" x2="174" y2="340" stroke={clothPal.shadow} strokeWidth="1.5" />
            <rect x="148" y="314" width="58" height="8" rx="2" fill={clothPal.shadow} />
          </g>
        )}

        {/* OFFICIAL BISHσ REAR-3/4 UPPER OUTFITS */}
        {outfitStyle === 'bisho_tech_hoodie' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 150 228 C 136 232, 128 240, 126 248 C 129 278, 137 308, 145 340 L 211 340 C 219 308, 224 278, 225 248 C 223 240, 214 232, 202 228 Z" fill={BISHO_PALETTE.obsidianDeep} />
            <path d="M 150 228 L 126 248 L 138 266 L 158 250 Z" fill={BISHO_PALETTE.slateShoulder} />
            <path d="M 202 228 L 225 248 L 214 264 L 194 250 Z" fill={BISHO_PALETTE.slateShoulder} />
            <path d="M 138 266 L 158 250 M 214 264 L 194 250 M 146 334 L 210 334" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            <path d="M 142 226 C 140 206, 158 200, 174 200 C 192 200, 208 206, 206 226 C 204 252, 188 268, 172 268 C 156 268, 140 252, 142 226 Z" fill={BISHO_PALETTE.obsidianAlt} />
            <path d="M 146 254 Q 172 268 200 254" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.2" />
            {/* Oversized Geometric BISHσ Planet Emblem on Rear-3/4 Back */}
            <BishoMiniEmblem uid={uid} x={173} y={295} scale={1.6} />
            <BishoWordmark x={173} y={321} scale={0.72} mirrored={mirrored} />
          </g>
        )}

        {outfitStyle === 'bisho_orbital_jacket' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 129 240, 127 248 C 132 278, 138 308, 144 334 L 212 334 C 218 308, 223 278, 224 248 C 222 240, 214 232, 202 228 Z" fill={BISHO_PALETTE.obsidian} />
            <path d="M 130 248 L 152 228 L 202 228 L 222 248 L 174 274 Z" fill={BISHO_PALETTE.slatePanel} />
            <path d="M 130 248 L 174 274 L 222 248" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.35" />
            <path d="M 154 226 Q 176 234 202 226" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.0" />
            <rect x="144" y="328" width="68" height="7" rx="1.5" fill={BISHO_PALETTE.obsidianAlt} />
            <line x1="145" y1="328" x2="211" y2="328" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            <BishoMiniEmblem uid={uid} x={174} y={297} scale={1.25} />
          </g>
        )}

        {outfitStyle === 'bisho_royal_blazer' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 129 240, 127 248 C 133 278, 140 308, 145 340 L 211 340 C 217 308, 222 278, 224 248 C 222 240, 214 232, 202 228 Z" fill={BISHO_PALETTE.obsidian} />
            <path d="M 153 226 Q 176 237 202 226 L 200 234 Q 176 243 156 234 Z" fill={`url(#${uid}_bishoPipingGrad)`} stroke="none" />
            <line x1="173" y1="242" x2="174" y2="338" stroke={BISHO_PALETTE.slatePanel} strokeWidth="1.5" />
            <path d="M 153 262 Q 150 300 155 338 M 196 262 Q 199 300 194 338" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.0" />
          </g>
        )}

        {outfitStyle === 'bisho_core_tee' && (
          <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
            <path d="M 152 228 C 138 232, 129 240, 127 248 L 140 338 L 216 338 L 224 248 C 222 240, 214 232, 202 228 Z" fill={BISHO_PALETTE.teeBase} />
            <path d="M 155 228 Q 176 236 200 228" fill="none" stroke={BISHO_PALETTE.slatePanel} strokeWidth="3.0" />
            <line x1="141" y1="331" x2="215" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.5" />
            <BishoMiniEmblem uid={uid} x={174} y={258} scale={0.86} />
          </g>
        )}

        {/* Rear-3/4 Neck & Sling Accessories */}
        {accessories.has('choker') && (
          <rect x="166" y="206" width="27" height="6" rx="2" fill="#221C2A" stroke="#17121E" strokeWidth="1.1" />
        )}
        {accessories.has('bisho_planet_pendant') && (
          <path d="M 166 220 Q 178 227 193 220" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.3" />
        )}
        {accessories.has('scarf') && (
          <path d="M 154 212 C 155 198, 200 198, 202 212 C 204 230, 192 240, 178 240 C 162 240, 152 230, 154 212 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.35" />
        )}
        {accessories.has('bisho_crossbody_sling') && (
          <g>
            <path d="M 148 230 L 160 230 L 212 330 L 198 332 Z" fill={BISHO_PALETTE.obsidianDeep} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.3" />
            <line x1="154" y1="231" x2="205" y2="330" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.25" />
            <path d="M 170 284 L 206 292 L 212 328 L 176 324 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.35" />
            <path d="M 174 294 L 206 301" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.25" />
            <rect x="186" y="306" width="11" height="6" rx="1.5" fill={BISHO_PALETTE.obsidian} stroke={BISHO_PALETTE.silverTrim} strokeWidth="0.85" />
          </g>
        )}

        {/* NEAR LEFT ARM (In Front of Left Torso Edge) */}
        <g>
          {isOpenShoulderOutfit ? (
            <path
              d="M 144 252 C 132 282, 126 314, 125 342 C 124 360, 125 374, 126 385 L 138 386 C 140 360, 141 334, 144 308 C 146 286, 150 270, 154 258 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
          ) : isBishoTee ? (
            <g>
              <path
                d="M 130 294 C 126 324, 125 356, 126 385 L 138 386 C 139 358, 141 328, 145 298 Z"
                fill={skinBase}
                stroke={skinLine}
                strokeWidth="1.4"
              />
              <path
                d="M 154 232 C 140 236, 130 246, 124 264 L 119 296 L 145 300 L 154 266 Z"
                fill={BISHO_PALETTE.teeBase}
                stroke={BISHO_PALETTE.lineInk}
                strokeWidth="1.45"
              />
              <path d="M 120 292 L 145 296" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" />
            </g>
          ) : (
            <g>
              <path
                d="M 152 232 C 140 236, 132 246, 128 264 C 122 290, 118 318, 118 346 C 117 362, 118 374, 120 383 L 141 384 C 142 356, 144 328, 148 302 C 150 284, 154 270, 158 262 Z"
                fill={sleeveFill}
                stroke={sleeveStroke}
                strokeWidth="1.5"
              />
              {isBishoJacket && (
                <path d="M 131 254 L 124 372" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="3.4" />
              )}
              {isBishoHoodie && (
                <path d="M 132 254 L 125 374" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.35" />
              )}
              {outfitStyle === 'street_jacket' && (
                <path d="M 131 258 L 124 366" fill="none" stroke={accentPal.base} strokeWidth="3.0" opacity="0.88" />
              )}
              {!isBishoOutfit && (
                <path d="M 131 308 Q 127 340 128 376" fill="none" stroke={clothPal.shadow} strokeWidth="1.9" />
              )}
            </g>
          )}
          <path
            d="M 123 384 C 120 394, 121 407, 126 413 C 129 416, 133 414, 135 410 C 138 412, 140 408, 139 400 C 139 393, 138 388, 136 384 Z"
            fill={skinBase}
            stroke={skinLine}
            strokeWidth="1.3"
          />
        </g>
      </g>

      {/* REAR-3/4 HEAD: SUBTLE FAR CHEEK/JAW/EAR EDGE ON RIGHT + DOMINANT BACK HAIR */}
      <g transform={`translate(${headDx.toFixed(2)}, 0)`}>
        {/* Subtle Cheek/Jaw Profile Peek on Right (ZERO eyes/mouth!) */}
        <path
          d="M 192 92 C 216 94, 224 114, 224 134 C 224 156, 214 176, 198 188 C 191 193, 184 194, 178 193 L 174 110 Z"
          fill={skinBase}
          stroke={skinLine}
          strokeWidth="1.4"
        />
        {/* Near Left Ear */}
        <path d="M 140 128 C 132 126, 132 146, 140 152 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.25" />
        {/* Subtle Far Right Ear Peek */}
        <path d="M 220 130 C 226 129, 226 146, 220 151 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.2" />

        {accessories.has('pearl_earrings') && (
          <g>
            <line x1="138" y1="150" x2="138" y2="158" stroke="#D9B166" strokeWidth="1.4" />
            <circle cx="138" cy="161" r="3.4" fill="#FAF8F5" stroke="#8C6E63" strokeWidth="1.0" />
            <circle cx="222" cy="159" r="2.6" fill="#FAF8F5" stroke="#8C6E63" strokeWidth="0.9" />
          </g>
        )}
        {accessories.has('gold_hoops') && (
          <g fill="none" stroke="#D4A64A" strokeWidth="1.7">
            <circle cx="138" cy="159" r="5" />
            <ellipse cx="222" cy="158" rx="3.2" ry="4.6" />
          </g>
        )}

        {/* Rear-3/4 Hair Volume (All 8 Styles) */}
        {hairStyle === 'side_ponytail' && (
          <g>
            <path d="M 124 116 C 124 68, 150 54, 180 54 C 208 54, 228 68, 226 116 C 222 152, 206 186, 176 192 C 144 190, 126 158, 124 116 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 138 112 C 96 116, 84 176, 98 254 C 104 286, 118 316, 130 332 C 128 306, 124 290, 136 312 C 144 286, 136 242, 144 200 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <ellipse cx="140" cy="116" rx="8" ry="5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          </g>
        )}
        {hairStyle === 'long_silky' && (
          <g>
            <path
              d="M 120 118 C 118 66, 148 52, 180 52 C 210 52, 232 66, 228 118 C 234 192, 238 294, 228 386 C 216 372, 210 358, 202 384 C 192 370, 182 370, 168 370 C 154 370, 142 374, 132 388 C 124 362, 118 376, 108 390 C 100 296, 110 192, 120 118 Z"
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
            <path d="M 138 178 C 134 248, 136 316, 142 370 M 172 156 L 172 368 M 204 178 C 208 248, 206 314, 200 368" fill="none" stroke={hairPal.shadow} strokeWidth="2.0" opacity="0.65" />
          </g>
        )}
        {hairStyle === 'sleek_bob' && (
          <g>
            <path d="M 120 120 C 118 68, 148 54, 180 54 C 210 54, 232 68, 228 120 C 230 166, 220 208, 200 220 L 146 222 C 126 210, 118 168, 120 120 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 138 214 Q 174 226 208 214" fill="none" stroke={hairPal.shadow} strokeWidth="3.8" opacity="0.6" />
          </g>
        )}
        {hairStyle === 'twin_tails' && (
          <g>
            <path d="M 126 118 C 124 68, 150 54, 180 54 C 208 54, 228 68, 226 118 C 222 156, 206 186, 176 190 C 144 188, 128 158, 126 118 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            {/* Near Left Tail */}
            <path d="M 128 94 C 88 98, 72 164, 82 252 C 86 286, 98 314, 110 328 C 110 304, 114 292, 120 314 C 128 280, 122 228, 128 182 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <ellipse cx="128" cy="98" rx="7" ry="4.5" transform="rotate(-24 128 98)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
            {/* Far Right Tail */}
            <path d="M 222 96 C 248 104, 256 168, 246 248 C 242 280, 234 304, 226 318 C 224 282, 224 228, 220 182 Z" fill={hairPal.shadow} stroke={hairPal.line} strokeWidth="1.4" />
          </g>
        )}
        {hairStyle === 'royal_bun' && (
          <g>
            <ellipse cx="174" cy="48" rx="28" ry="20" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
            <path d="M 152 48 Q 174 35 196 48" fill="none" stroke={hairPal.shadow} strokeWidth="2.4" />
            <path d="M 126 116 C 126 74, 150 56, 180 56 C 208 56, 226 74, 224 116 C 220 156, 204 186, 174 188 C 144 186, 128 156, 126 116 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
          </g>
        )}
        {hairStyle === 'short_layered' && (
          <path
            d="M 124 118 C 122 68, 150 55, 180 55 C 208 55, 228 68, 226 118 C 222 156, 208 182, 192 192 L 182 182 L 174 194 L 164 182 L 154 192 C 138 182, 128 156, 124 118 Z"
            fill={hairPal.base}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}
        {hairStyle === 'wavy_classic' && (
          <g>
            <path
              d="M 120 116 C 108 144, 122 178, 110 214 C 100 244, 116 274, 104 308 C 100 324, 112 338, 126 346 C 134 326, 140 340, 148 350 L 204 348 C 212 338, 218 326, 226 342 C 238 334, 246 320, 242 304 C 232 272, 244 242, 236 212 C 226 178, 238 144, 228 116 C 224 66, 204 52, 180 52 C 150 52, 124 66, 120 116 Z"
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
            <path d="M 144 164 Q 134 220 144 280 M 198 164 Q 208 220 198 280" fill="none" stroke={hairPal.shadow} strokeWidth="3.2" opacity="0.62" />
          </g>
        )}
        {hairStyle === 'wolf_cut' && (
          <path
            d="M 120 116 C 112 154, 116 190, 96 222 L 114 216 C 106 246, 102 272, 94 292 C 110 282, 120 272, 130 258 L 132 292 C 144 278, 154 264, 160 248 L 194 248 C 200 264, 208 276, 218 288 L 220 256 C 230 268, 238 278, 250 286 C 244 268, 240 244, 234 216 L 248 220 C 232 188, 236 154, 228 116 C 224 66, 204 52, 180 52 C 150 52, 124 66, 120 116 Z"
            fill={hairPal.base}
            stroke={hairPal.line}
            strokeWidth="1.5"
          />
        )}

        {/* Back-3/4 Crown Highlight & Ahoge */}
        <path d="M 138 90 Q 174 78 210 90" fill="none" stroke={hairPal.highlight} strokeWidth="4.8" opacity="0.64" />
        <path d="M 178 54 C 173 40, 187 34, 196 40 C 185 41, 181 47, 180 54" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />

        {/* Rear-3/4 Head Accessories */}
        {accessories.has('side_ribbon') && (
          <g transform="translate(142, 106) rotate(-18) scale(0.74)" stroke={accentPal.line} strokeWidth="1.5">
            <path d="M -2 3 L -11 26 L -3 21 Z" fill={accentPal.shadow} />
            <path d="M 2 3 L 11 26 L 3 21 Z" fill={accentPal.shadow} />
            <path d="M 0 0 C -11 -13, -24 -9, -19 4 C -15 11, -5 6, 0 2 Z" fill={accentPal.base} />
            <path d="M 0 0 C 11 -13, 24 -9, 19 4 C 15 11, 5 6, 0 2 Z" fill={accentPal.base} />
            <circle cx="0" cy="1" r="4.5" fill={accentPal.highlight} />
          </g>
        )}
        {accessories.has('headphones') && (
          <g>
            <path d="M 140 118 C 136 52, 226 52, 226 116" fill="none" stroke="#2A2638" strokeWidth="7.0" />
            <path d="M 140 118 C 136 52, 226 52, 226 116" fill="none" stroke={accentPal.base} strokeWidth="3.0" />
            <rect x="132" y="114" width="16" height="31" rx="8" fill="#2B2638" stroke="#241E2E" strokeWidth="1.3" />
            <rect x="136" y="119" width="8" height="21" rx="4" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
            <rect x="220" y="116" width="10" height="28" rx="5" fill="#2B2638" stroke="#241E2E" strokeWidth="1.2" />
          </g>
        )}
        {accessories.has('beret') && (
          <g transform="translate(-4, -3)" stroke={accentPal.line} strokeWidth="1.4">
            <path d="M 176 46 L 172 38" fill="none" strokeWidth="2.1" />
            <path d="M 122 82 C 114 60, 146 42, 180 45 C 214 44, 240 60, 232 82 C 206 92, 148 92, 122 82 Z" fill={accentPal.base} />
          </g>
        )}
        {accessories.has('bisho_orbital_headphones') && (
          <g>
            <path d="M 140 118 C 136 50, 226 50, 226 116" fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="7.4" />
            <path d="M 140 118 C 136 50, 226 50, 226 116" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.4" opacity="0.7" />
            <path d="M 154 62 Q 182 50 208 62" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.3" />
            {/* Prominent Hexagonal Earcup on Near Side */}
            <g transform="translate(140, 130)">
              <polygon points="-9,-16 9,-16 13,0 9,16 -9,16 -13,0" fill={BISHO_PALETTE.obsidian} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.35" />
              <polygon points="-5.5,-11.5 5.5,-11.5 8.5,0 5.5,11.5 -5.5,11.5 -8.5,0" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" />
              <text x="0" y="1" textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="900" fill="#C084FC" transform={mirrored ? 'scale(-1,1)' : undefined}>
                σ
              </text>
            </g>
            {/* Far Earcup Edge */}
            <rect x="221" y="117" width="9" height="27" rx="4" fill={BISHO_PALETTE.obsidian} stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.2" />
          </g>
        )}
        {accessories.has('bisho_geo_cap') && (
          <g>
            {/* Rear-3/4 Structured Obsidian Cap + Visor Peeking Right */}
            <path d="M 218 88 L 248 92 C 252 96, 246 101, 222 100 Z" fill={BISHO_PALETTE.obsidianDeep} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.35" />
            <path d="M 222 98 L 246 95" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
            <path
              d="M 126 94 C 126 60, 148 47, 178 47 C 208 47, 228 60, 228 94 L 222 100 L 130 100 Z"
              fill={BISHO_PALETTE.obsidian}
              stroke={BISHO_PALETTE.lineInk}
              strokeWidth="1.45"
            />
            <path d="M 152 51 L 146 98 M 198 51 L 204 98" fill="none" stroke={BISHO_PALETTE.slatePanel} strokeWidth="1.35" />
            <path d="M 129 95 L 224 95" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
            {/* Rear Snapback Cutout */}
            <path d="M 148 100 A 14 11 0 0 1 176 100 Z" fill={hairPal.base} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.1" />
            <rect x="148" y="94" width="28" height="5.2" rx="2" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.silverTrim} strokeWidth="0.75" />
            <circle cx="178" cy="48.5" r="2.5" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.violet} strokeWidth="0.9" />
          </g>
        )}
      </g>
    </g>
  );
};

export const BackThreeQuarterView = React.memo(BackThreeQuarterViewInner);
