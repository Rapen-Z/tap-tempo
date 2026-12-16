// The site's own words. Every visitor-facing string the site's code writes —
// tool labels, states, errors, aria-labels, the chrome's words — lives here,
// keyed, never as a literal in a component. Pages pass uiStringsFor(config.language)
// into client components as props.

export const en = {
  // Chrome
  skipToContent: "Skip to the tool",
  navAriaMain: "Main navigation",
  menuOpen: "Menu",
  menuClose: "Close menu",
  contactLink: "Contact",
  footerRights: "All rights reserved.",

  // Tap pad — the approved comp's words
  toolRegionLabel: "Tap tempo tool",
  tapPadAria: "Tap here, or press Space, once per beat",
  tapPadWord: "Tap here",
  tapPadKey: "or press Space",
  bpmUnit: "BPM",
  stabilityListening: "Tap the pad four times to lock a reading",
  stabilityOneTap: "Keep tapping — the first reading lands on the third tap",
  stabilitySettling: "Settling — keep the beat going",
  stabilitySteady: "Steady — that is your tempo",
  markingLargo: "Largo",
  markingAdagio: "Adagio",
  markingAndante: "Andante",
  markingModerato: "Moderato",
  markingAllegro: "Allegro",
  markingVivace: "Vivace",
  markingPresto: "Presto",
  resetTaps: "Reset taps",
  playNeedTaps: "Tap the beat first",
  playClick: "Play the click",
  playAriaStart: "Start",
  playAriaStop: "Stop",
  metronomeOptions: "Metronome options",
  sigLabel: "Time signature",
  subLabel: "Subdivision",
  dbpmLabel: "Click tempo (BPM)",
  dbpmHelp: "20–300. Set it before you tap, or follow your reading.",
  useTapped: "Use tapped BPM",
  saveTempo: "Save tempo",
  saveTempoAria: "Save this tempo to your library",
  savedTempo: "Saved",
  liveReading: "{bpm} beats per minute, {marking}",

  // Metronome page
  metroHint: "Space sets the speed. Work a few bars, adjust, and the click follows.",
  metroInvalid: "Enter a tempo between 20 and 300 BPM.",

  // Delay calculator
  delayTitle: "Delay & reverb times for this tempo",
  delayHint: "Type a BPM — the table gives the delay time for every note value from a whole note to a 1/64, in normal, dotted and triplet form, plus the matching modulation Hz. Click any value to copy it.",
  delayHeadNote: "Note",
  delayHeadNormal: "Normal",
  delayHeadDotted: "Dotted",
  delayHeadTriplet: "Triplet",
  delayHeadHz: "Hz",
  delayWhole: "Whole note",
  delayHalf: "Half note",
  delayQuarter: "Quarter note",
  delayEighth: "Eighth note",
  delaySixteenth: "16th note",
  delayThirtySecond: "32nd note",
  delaySixtyFourth: "64th note",
  msUnit: "ms",
  delayInvalid: "Enter a BPM above 0 — the table needs a tempo.",
  copied: "Copied",
  copiedBpm: "BPM copied",
  copyFail: "Copy failed — select the value and copy it manually.",

  // Tempo library
  libraryTitle: "Your tempo library",
  libraryCount: "{count} of {limit} saved",
  libraryEmpty: "Nothing saved yet. Tap a tempo above and press “Save tempo”.",
  lastUpdated: "Last updated",
  libraryExportColumns:
    "The CSV export keeps each tempo's name, BPM, time signature, subdivision and the date you saved it.",
  libraryStorageNote: "Saved tempos live in this browser only — clearing the site's data wipes them. Sign in with the Pro Pass to keep them permanently.",
  libraryNameAria: "Name for {bpm} BPM",
  removeTempoAria: "Remove {name}",
  exportCsv: "Export CSV",
  limitTitle: "Library full — five tempos is the free save",
  limitUnit: "saved tempos",
  limitWorkaround: "Delete one saved tempo to make room — your reading stays on screen.",
  exportTitle: "Take every tempo with you",
  exportBullet1: "Keep 200 named tempos instead of 5",
  exportBullet2: "Group them into practice setlists",
  exportBullet3: "Export the library and setlists as CSV",
  exportWorkaround: "Your five saved tempos stay in this browser either way.",
  pwButton: "Get Pro Pass — $2.99 once",
  pwTerms: "One-time $2.99 payment · No subscription — nothing to cancel.",
  pwRefundNote: "Refund on request — just ask via the contact page.",
  pwSoon: "Pro Pass — and with it the 200-tempo library and CSV export — is coming soon. Your tempos stay saved in this browser meanwhile.",
  planFreeLabel: "Free",
  planPassLabel: "Pro Pass",
  planRefundLink: "Refund policy",
  planRefundNote: "Refund on request via the contact page",

  // Pricing page
  planOnce: "$2.99 once",
  planFreePrice: "$0",
  planOnceNote: "Paid once · No subscription — nothing to cancel.",
  usageProof: "Real use: {count} tap readings completed here in the last 7 days.",
  planComingSoon: "Pro Pass is coming soon — sign-in and checkout are not switched on yet, so nothing is for sale today. Every tool on this site stays free.",

  // Contact form
  formEmail: "Your email",
  formEmailPlaceholder: "you@example.com",
  formMessage: "Message",
  formMessagePlaceholder: "What happened, and what did you expect?",
  formSend: "Send message",
  formSending: "Sending…",
  formOk: "Message stored — every one is read and answered by email.",
  formErr: "That did not go through. Please try again in a moment.",
  formLimit: "Today’s message limit is reached — please write again tomorrow.",

  // Page body
  faqTitle: "Questions",
  closingTitle: "Got the number? Hear it back.",
  closingHint: "Take the reading into the delay table or the metronome.",
  tableChecked: "Checked {date}",
  tableSource: "Source",
  figureCaption: "Each tap sends a ring outward; the steady ones are the beat.",
  figureAlt: "Concentric amber rings rippling outward from a tap point on a deep green field",
} as const;

export type UiStrings = { [K in keyof typeof en]: string };

const packs: Record<string, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return packs[language] ?? en;
}

export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));
}
