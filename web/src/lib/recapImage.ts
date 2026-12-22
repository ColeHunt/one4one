import { formatStandardDrinks } from './format.js';
import { formatDateRange, shortHour, shortNight, type RecapData } from './recap.js';
import { nightLabel } from './night.js';

/*
 * The recap as one compact picture to paste into a group chat. Drawn straight
 * onto a canvas in the app's colours and fonts, 1080 x 1350 (4:5, the shape
 * chat apps and stories show largest). It deliberately carries no BAC figures:
 * those are shared with the table, not with whoever the picture gets
 * forwarded to.
 */

const W = 1080;
const H = 1350;
const PAD = 64;
const C = {
  page: '#1c1512',
  raised: '#2a201b',
  rail: '#3e302a',
  ink: '#f3ebdd',
  dim: '#b3a493',
  brass: '#d9a441',
  brassInk: '#241a0b',
};
const DISPLAY = "'Shrikhand', Georgia, serif";
const BODY = "'Atkinson Hyperlegible', -apple-system, 'Segoe UI', Roboto, sans-serif";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Shortens text with an ellipsis until it fits `max` pixels. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut}…`;
}

export async function drawRecapImage(data: RecapData, tableName: string | null): Promise<HTMLCanvasElement> {
  // Canvas text only uses a web font once it has loaded.
  await Promise.all([
    document.fonts.load(`400 80px ${DISPLAY}`),
    document.fonts.load(`400 30px ${BODY}`),
    document.fonts.load(`700 30px ${BODY}`),
  ]).catch(() => undefined);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = C.page;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // ---- title ----
  const viewTitle =
    data.view === 'trip' ? 'Trip Recap' : `${nightLabel(data.view).replace(' night', ' Night')} Recap`;
  ctx.fillStyle = C.brass;
  ctx.font = `700 30px ${BODY}`;
  ctx.fillText(viewTitle.toUpperCase(), PAD, 104);
  ctx.fillStyle = C.ink;
  ctx.font = `400 76px ${DISPLAY}`;
  ctx.fillText(fit(ctx, tableName ?? 'one4one', W - PAD * 2), PAD, 196);
  ctx.fillStyle = C.dim;
  ctx.font = `400 32px ${BODY}`;
  const nightsText =
    data.view === 'trip' ? ` · ${data.nights.length} night${data.nights.length === 1 ? '' : 's'}` : '';
  ctx.fillText(
    data.span ? `${formatDateRange(data.span.first, data.span.last)}${nightsText}` : 'Nothing logged yet',
    PAD,
    248,
  );

  // ---- headline numbers ----
  const tiles = [
    { value: formatStandardDrinks(data.totals.standard), label: 'standard drinks' },
    { value: String(data.totals.people), label: data.totals.people === 1 ? 'drinker' : 'drinkers' },
    { value: String(data.totals.games), label: data.totals.games === 1 ? 'game' : 'games' },
    data.totals.barfs > 0
      ? { value: String(data.totals.barfs), label: data.totals.barfs === 1 ? 'barf' : 'barfs' }
      : { value: String(data.totals.shotsTaken), label: 'banned-word shots' },
  ];
  const tileGap = 20;
  const tileW = (W - PAD * 2 - tileGap * 3) / 4;
  tiles.forEach((tile, i) => {
    const x = PAD + i * (tileW + tileGap);
    roundRect(ctx, x, 292, tileW, 132, 18);
    ctx.fillStyle = C.raised;
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.font = `700 54px ${BODY}`;
    ctx.fillText(tile.value, x + 24, 362);
    ctx.fillStyle = C.dim;
    ctx.font = `400 24px ${BODY}`;
    ctx.fillText(fit(ctx, tile.label, tileW - 40), x + 24, 400);
  });

  // ---- chart: by night for a trip, by hour for one night ----
  const chartTop = 478;
  const byNight = data.view === 'trip' && data.perNight.length > 1;
  const hourBars = (() => {
    const used = data.byHour.map((entry, i) => ({ ...entry, i })).filter((entry) => entry.standard > 0);
    if (used.length === 0) return [];
    return data.byHour.slice(used[0]!.i, used[used.length - 1]!.i + 1);
  })();
  const bars = byNight
    ? data.perNight.map((night) => ({ label: shortNight(night.start), value: night.standard }))
    : hourBars.map((entry) => ({ label: shortHour(entry.hour), value: entry.standard }));
  ctx.fillStyle = C.ink;
  ctx.font = `700 30px ${BODY}`;
  ctx.fillText(byNight ? 'Standard Drinks by Night' : 'Standard Drinks by Hour', PAD, chartTop);
  const plotTop = chartTop + 56;
  const plotH = 190;
  const base = plotTop + plotH;
  ctx.fillStyle = C.rail;
  ctx.fillRect(PAD, base, W - PAD * 2, 2);
  if (bars.length > 0) {
    const max = Math.max(1, ...bars.map((bar) => bar.value));
    const slot = (W - PAD * 2) / bars.length;
    const barW = Math.min(96, slot - 10);
    const labelEvery = slot < 56 ? 2 : 1;
    bars.forEach((bar, i) => {
      const x = PAD + i * slot + (slot - barW) / 2;
      const h = (bar.value / max) * plotH;
      if (bar.value > 0) {
        ctx.fillStyle = C.brass;
        // Rounded top, square on the baseline: a rounded box clipped at the baseline.
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, base - h - 1, barW, h + 1);
        ctx.clip();
        roundRect(ctx, x, base - h, barW, h + 8, 8);
        ctx.fill();
        ctx.restore();
        if (labelEvery === 1 || bars.length <= 12) {
          ctx.fillStyle = C.ink;
          ctx.font = `700 ${bars.length > 10 ? 20 : 26}px ${BODY}`;
          ctx.textAlign = 'center';
          ctx.fillText(formatStandardDrinks(bar.value), x + barW / 2, base - h - 10);
          ctx.textAlign = 'left';
        }
      }
      if (i % labelEvery === 0) {
        ctx.fillStyle = C.dim;
        ctx.font = `400 ${bars.length > 10 ? 20 : 24}px ${BODY}`;
        ctx.textAlign = 'center';
        ctx.fillText(bar.label, x + barW / 2, base + 34);
        ctx.textAlign = 'left';
      }
    });
  }

  // ---- leaderboard (left) and awards (right) ----
  const lowerTop = base + 96;
  const colGap = 40;
  const colW = (W - PAD * 2 - colGap) / 2;

  ctx.fillStyle = C.ink;
  ctx.font = `700 30px ${BODY}`;
  ctx.fillText('Top of the Tab', PAD, lowerTop);
  const ranked = data.people.filter((person) => person.count > 0).slice(0, 6);
  const maxStd = Math.max(1, ...ranked.map((person) => person.standard));
  ranked.forEach((person, i) => {
    const y = lowerTop + 46 + i * 54;
    ctx.fillStyle = person.member.color;
    ctx.beginPath();
    ctx.arc(PAD + 10, y + 14, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.font = `700 26px ${BODY}`;
    ctx.fillText(fit(ctx, person.member.name, 170), PAD + 32, y + 23);
    const barX = PAD + 214;
    const barMax = colW - 214 - 64;
    roundRect(ctx, barX, y + 6, Math.max(6, (person.standard / maxStd) * barMax), 18, 6);
    ctx.fillStyle = person.member.color;
    ctx.fill();
    ctx.fillStyle = C.dim;
    ctx.font = `400 24px ${BODY}`;
    ctx.textAlign = 'right';
    ctx.fillText(formatStandardDrinks(person.standard), PAD + colW, y + 23);
    ctx.textAlign = 'left';
  });

  const awardsX = PAD + colW + colGap;
  ctx.fillStyle = C.ink;
  ctx.font = `700 30px ${BODY}`;
  ctx.fillText('Awards', awardsX, lowerTop);
  const shareable = data.awards.filter((award) => !award.private).slice(0, 4);
  shareable.forEach((award, i) => {
    const y = lowerTop + 28 + i * 86;
    roundRect(ctx, awardsX, y, colW, 74, 14);
    ctx.fillStyle = C.raised;
    ctx.fill();
    ctx.fillStyle = C.brass;
    ctx.font = `700 20px ${BODY}`;
    ctx.fillText(award.title.toUpperCase(), awardsX + 20, y + 28);
    ctx.fillStyle = C.ink;
    ctx.font = `700 25px ${BODY}`;
    const names = award.winners.map((winner) => winner.name).join(' & ');
    ctx.fillText(fit(ctx, `${names} · ${award.detail}`, colW - 40), awardsX + 20, y + 60);
  });

  // ---- footer ----
  ctx.fillStyle = C.rail;
  ctx.fillRect(PAD, H - 92, W - PAD * 2, 2);
  ctx.fillStyle = C.brass;
  ctx.font = `400 34px ${DISPLAY}`;
  ctx.fillText('one4one', PAD, H - 40);
  ctx.fillStyle = C.dim;
  ctx.font = `400 22px ${BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText('Counts from the table\u2019s own logs', W - PAD, H - 44);
  ctx.textAlign = 'left';

  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the image'))), 'image/png'),
  );
}
