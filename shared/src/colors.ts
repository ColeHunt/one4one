/**
 * Member colours, handed out in this order: each new member gets the first
 * one nobody at the table has, and anyone can switch to a free one in Your
 * details. Twenty, one per seat (config.maxMembersPerRoom), so a full table
 * never has to share.
 *
 * The order is doing real work. The first eight are the original palette;
 * the twelve after them were chosen to sit as far as possible from every
 * other colour for normal vision, and ordered so neighbours in this list stay
 * apart under protan and deutan colour blindness. The whole list was run
 * through the dataviz palette validator against the page (#1c1512): every
 * colour inside the dark-mode lightness band, above the chroma floor and at
 * least 3:1 against the page; worst adjacent pair ΔE 8.4 under colour
 * blindness and 19.1 for normal vision. Twenty colours can't all be told
 * apart from each other, so a name always sits next to a colour. Re-run the
 * validator before reordering or changing any of them.
 */
export const MEMBER_COLORS = [
  '#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767',
  '#da60e6', '#a35357', '#a030bf', '#c582b4', '#634fe8', '#39abc5', '#10bb2b', '#c01085',
  '#91a741', '#785fa3', '#876b0e', '#1778a3',
] as const;

export function isMemberColor(value: unknown): value is string {
  return typeof value === 'string' && (MEMBER_COLORS as readonly string[]).includes(value.toLowerCase());
}

/** The first colour in order that none of `taken` uses; past twenty, the least used. */
export function firstFreeColor(taken: readonly string[]): string {
  const used = new Set(taken.map((color) => color.toLowerCase()));
  const free = MEMBER_COLORS.find((color) => !used.has(color));
  if (free) return free;
  const counts = MEMBER_COLORS.map((color) => taken.filter((t) => t.toLowerCase() === color).length);
  return MEMBER_COLORS[counts.indexOf(Math.min(...counts))]!;
}
