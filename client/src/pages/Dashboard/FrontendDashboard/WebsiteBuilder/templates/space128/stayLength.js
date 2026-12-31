import { parsePriceNumber } from "../leadForms";
/** How many of each unit the squares go up to. Anything else (per person, a plain price) cannot be multiplied. */
const LONGEST = { hour: 8, day: 7, night: 7, week: 4, month: 12 };
export const longest = (unit) => LONGEST[unit];
/** "per hour" gives "hour"; null when the price is not for a length of time. */
export const lengthUnit = (priceUnit) => String(priceUnit || "").toLowerCase().match(/\b(hour|day|night|week|month)\b/)?.[1] || null;
export const lengthText = (count, unit) => `${count} ${unit}${count === 1 ? "" : "s"}`;
/** The price for that long, or null when the price has no number in it. */
export const totalFor = (price, count) => {
    const each = parsePriceNumber(price);
    return each === null ? null : Math.round(each * count * 100) / 100;
};
/** Puts the chosen length into the form's notes, without touching anything the guest wrote. */
export const withLength = (notes, count, unit) => {
    const rest = String(notes || "").replace(/^Length: \d+ (hour|day|night|week|month)s?\.?\s*/, "");
    return `Length: ${lengthText(count, unit)}.${rest ? ` ${rest}` : ""}`;
};
