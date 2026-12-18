// Code-drawn diagrams for the long reading sections. Each figure shows what
// the section's copy explains — the tool's own pipeline, the median filter,
// two pulses at different tempos, guess-versus-tap and the genre bands — so
// every screen of prose gives the eye something to land on. All colour comes
// from the page's CSS variables, so the diagrams follow the theme.

const dim = "var(--text-dim)";
const text = "var(--text)";
const line = "var(--line)";
const accent = "var(--accent)";
const accentBright = "var(--accent-bright)";

function Arrow({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return (
    <g stroke={line} strokeWidth="1.6" fill="none">
      <line x1={x1} y1={y} x2={x2 - 7} y2={y} />
      <path d={`M ${x2 - 8} ${y - 4} L ${x2} ${y} L ${x2 - 8} ${y + 4}`} fill={line} stroke="none" />
    </g>
  );
}

function Box({
  x,
  w,
  y = 0,
  h,
  title,
  sub,
  highlight = false,
  cy,
}: {
  x: number;
  w: number;
  y?: number;
  h: number;
  title: string;
  sub?: string;
  highlight?: boolean;
  cy: number;
}) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="10"
        fill="none"
        stroke={highlight ? accent : line}
        strokeWidth={highlight ? 2 : 1.4}
      />
      <text
        x={x + w / 2}
        y={sub ? cy - 4 : cy + 5}
        textAnchor="middle"
        fontSize="15"
        fontWeight="600"
        fill={highlight ? accentBright : text}
      >
        {title}
      </text>
      {sub ? (
        <text x={x + w / 2} y={cy + 16} textAnchor="middle" fontSize="12.5" fill={dim}>
          {sub}
        </text>
      ) : null}
    </g>
  );
}

/** /: how-it-works — the four steps as one pipeline. */
export function FlowDiagram() {
  const w = 200;
  const xs = [10, 247.5, 485, 722.5];
  const y = 46;
  const h = 62;
  const cy = y + h / 2 + 4;
  return (
    <svg viewBox="0 0 920 156" role="img" aria-label="How it works: play the song, tap along, read the BPM, verify with the metronome">
      <title>How it works</title>
      <Box x={xs[0]} w={w} y={y} h={h} title="Play the song" sub="most tracks: 70–180 BPM" cy={cy} />
      <Arrow x1={xs[0] + w + 6} x2={xs[1] - 6} y={cy - 5} />
      <Box x={xs[1]} w={w} y={y} h={h} title="Tap along" sub="pad, key, mouse or touch" cy={cy} />
      <Arrow x1={xs[1] + w + 6} x2={xs[2] - 6} y={cy - 5} />
      <Box x={xs[2]} w={w} y={y} h={h} title="Read the BPM" sub="locks in by the fourth tap" cy={cy} />
      <Arrow x1={xs[2] + w + 6} x2={xs[3] - 6} y={cy - 5} />
      <Box x={xs[3]} w={w} y={y} h={h} title="Verify with the metronome" sub="the click plays at that speed" cy={cy} highlight />
    </svg>
  );
}

/** /: accuracy — sixteen recent intervals, one outlier dropped by the median. */
export function MedianDiagram() {
  const xs = Array.from({ length: 16 }, (_, i) => 60 + i * 52);
  const ys = [118, 121, 116, 120, 119, 122, 117, 120, 118, 121, 119, 120, 118, 122, 119, 120];
  return (
    <svg viewBox="0 0 920 168" role="img" aria-label="Sixteen recent tap intervals as dots on a line; one late tap sits above the line, kept out of the median, and the median line barely moves">
      <title>The median filter</title>
      <text x="60" y="34" fontSize="14" fill={text} fontWeight="600">
        Your last 16 tap intervals
      </text>
      <line x1="52" y1="120" x2="880" y2="120" stroke={line} strokeWidth="1.4" />
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy={ys[i]} r="5.5" fill={dim} />
      ))}
      {/* the stray tap: sits high off the line, excluded from the median */}
      <line x1="340" y1="72" x2="340" y2="112" stroke={line} strokeWidth="1.2" strokeDasharray="3 4" />
      <circle cx="340" cy="66" r="6.5" fill="none" stroke={accent} strokeWidth="2.4" />
      <text x="358" y="62" fontSize="12.5" fill={dim}>
        one late tap — kept out of the median
      </text>
      <line x1="60" y1="148" x2="880" y2="148" stroke={accent} strokeWidth="2" />
      <text x="60" y="166" fontSize="12.5" fill={accentBright}>
        the median line barely moves
      </text>
    </svg>
  );
}

/** /: reading-bpm — the same 60 seconds at two tempos. */
export function PulseDiagram() {
  const slow = Array.from({ length: 13 }, (_, i) => 46 + i * 64);
  const fast = Array.from({ length: 31 }, (_, i) => 46 + i * 27);
  return (
    <svg viewBox="0 0 920 150" role="img" aria-label="Two rows of beat dots over the same 60 seconds: a ballad row with about 70 beats, a drum and bass row with about 174 beats">
      <title>The same minute at two tempos</title>
      <text x="46" y="30" fontSize="13.5" fill={text} fontWeight="600">
        Ballad · about 70 beats in the same 60 seconds
      </text>
      {slow.map((x, i) => (
        <circle key={i} cx={x} cy="52" r="5" fill={dim} />
      ))}
      <text x="46" y="100" fontSize="13.5" fill={text} fontWeight="600">
        Drum &amp; bass · about 174 beats in the same 60 seconds
      </text>
      {fast.map((x, i) => (
        <circle key={i} cx={x} cy="122" r="5" fill={accent} />
      ))}
      <line x1="888" y1="46" x2="888" y2="128" stroke={line} strokeWidth="1.2" strokeDasharray="3 4" />
      <text x="880" y="142" fontSize="12" fill={dim} textAnchor="end">
        60 s
      </text>
    </svg>
  );
}

/** /metronome/: why-tap-first — guessing a preset versus starting from taps. */
export function GuessVsTapDiagram() {
  return (
    <svg viewBox="0 0 920 168" role="img" aria-label="A preset metronome: guess a number, hear how wrong it was, guess again. Setting it from taps: tap the beat, and the click matches from the first bar">
      <title>Guess first, or tap first</title>
      <text x="10" y="26" fontSize="13.5" fill={dim} fontWeight="600">
        A preset metronome
      </text>
      <Box x={10} w={250} y={36} h={50} title="Guess a number" cy={66} />
      <Arrow x1={266} x2={326} y={61} />
      <Box x={330} w={280} y={36} h={50} title="Hear how wrong it was" cy={66} />
      <Arrow x1={616} x2={676} y={61} />
      <Box x={680} w={230} y={36} h={50} title="Guess again" cy={66} />
      <text x="10" y="122" fontSize="13.5" fill={text} fontWeight="600">
        Setting it from taps
      </text>
      <Box x={10} w={250} y={110} h={50} title="Tap the beat" cy={140} highlight />
      <Arrow x1={266} x2={326} y={135} />
      <Box x={330} w={420} y={110} h={50} title="The click matches from the first bar" cy={140} highlight />
    </svg>
  );
}

/** /metronome/: bpm-reference-handoff — two typical genre bands on one ruler. */
export function GenreBandDiagram() {
  const x = (bpm: number) => 60 + ((bpm - 60) / 120) * 780;
  const ticks = [60, 90, 120, 150, 180];
  return (
    <svg viewBox="0 0 920 128" role="img" aria-label="A BPM ruler from 60 to 180 with two typical genre bands marked: house at 120 to 128, drum and bass at 160 to 180">
      <title>Where tempos usually sit</title>
      <line x1={x(60)} y1="92" x2={x(180)} y2="92" stroke={line} strokeWidth="1.4" />
      {ticks.map((bpm) => (
        <g key={bpm}>
          <line x1={x(bpm)} y1="86" x2={x(bpm)} y2="98" stroke={line} strokeWidth="1.4" />
          <text x={x(bpm)} y="116" fontSize="12.5" fill={dim} textAnchor="middle">
            {bpm}
          </text>
        </g>
      ))}
      <text x="60" y="30" fontSize="13.5" fill={text} fontWeight="600">
        BPM
      </text>
      <rect x={x(120)} y="60" width={x(128) - x(120)} height="18" rx="4" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.4" />
      <text x={x(124)} y="50" fontSize="12.5" fill={accentBright} textAnchor="middle">
        house · 120–128
      </text>
      <rect x={x(160)} y="60" width={x(180) - x(160)} height="18" rx="4" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.4" />
      <text x={x(170)} y="50" fontSize="12.5" fill={accentBright} textAnchor="middle">
        drum &amp; bass · 160–180
      </text>
    </svg>
  );
}
