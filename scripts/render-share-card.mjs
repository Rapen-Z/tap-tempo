// Renders the site's share card: public/brand/share-card.svg (an editable
// source in the repo) into public/brand/share-card.png, exactly 1200x630 —
// the size Facebook, X and LinkedIn read og:image at. Runs in prebuild,
// before scripts/optimize-images.mjs, which then records the committed PNG
// as the site's og:image (lib/share-images.json) instead of cutting one.
// Text is rasterized with the site's own display font (Space Grotesk)
// embedded into the SVG as a base64 data URI, so the card renders
// identically on a machine with no fonts installed; a generic fallback
// keeps it legible if the font package is missing.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const SVG_PATH = "public/brand/share-card.svg";
const PNG_PATH = "public/brand/share-card.png";
const FONT_PATH = "node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2";

async function main() {
  let svg = await readFile(SVG_PATH, "utf8");
  try {
    const font = await readFile(FONT_PATH);
    const face = `@font-face{font-family:'Space Grotesk';src:url('data:font/woff2;base64,${font.toString("base64")}') format('woff2-variations');font-weight:300 800;font-style:normal;}`;
    svg = svg.replace("/*FONT-FACE*/", face);
  } catch (error) {
    console.warn(`render-share-card: Space Grotesk not embedded (${error?.message ?? error}); using the fallback font`);
  }

  const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  const meta = await sharp(png).metadata();
  if (meta.width !== WIDTH || meta.height !== HEIGHT) {
    throw new Error(`render-share-card: ${PNG_PATH} came out ${meta.width}x${meta.height}, want ${WIDTH}x${HEIGHT}`);
  }

  const previous = await readFile(PNG_PATH).catch(() => null);
  if (previous && previous.equals(png)) {
    console.log(`render-share-card: ${PNG_PATH} unchanged (${WIDTH}x${HEIGHT})`);
    return;
  }
  await writeFile(PNG_PATH, png);
  console.log(`render-share-card: wrote ${PNG_PATH} (${WIDTH}x${HEIGHT}, ${png.length} bytes)`);
}

main().catch((error) => {
  console.error(error?.message ?? error);
  process.exit(1);
});
