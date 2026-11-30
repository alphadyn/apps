export const UNIT_SYSTEMS = ["metric", "imperial"];
export const METERS_PER_FOOT = 0.3048;

export function lengthUnit(system = "metric") {
  return system === "imperial" ? "ft" : "m";
}

export function areaUnit(system = "metric") {
  return system === "imperial" ? "ft²" : "m²";
}

export function fromMeters(value, system = "metric") {
  return system === "imperial" ? value / METERS_PER_FOOT : value;
}

export function toMeters(value, system = "metric") {
  return system === "imperial" ? value * METERS_PER_FOOT : value;
}

export function formatLength(value, system = "metric", digits = 2) {
  return `${fromMeters(value, system).toLocaleString("en", { maximumFractionDigits: digits })} ${lengthUnit(system)}`;
}

export function formatArea(value, system = "metric", digits = 2) {
  const converted = system === "imperial" ? value / (METERS_PER_FOOT ** 2) : value;
  return `${converted.toLocaleString("en", { maximumFractionDigits: digits })} ${areaUnit(system)}`;
}

const MEASUREMENT_ERRORS = new Set([
  "Fence height must be between 0.5 and 4 meters.",
  "Lot dimensions must be between 8 and 200 meters.",
  "House positions must be within 200 meters of the lot origin.",
  "The planning outline must have a valid origin and dimensions between 1 and 200 meters.",
  "Tree canopies must fit inside the lot, with radii between 0.2 and 5 meters.",
  "Detached buildings must fit inside the lot, be at least 1 meter wide and deep, and be 1 to 20 meters high.",
  "Room dimensions must be between 1 and 30 meters.",
  "Room positions must be within 200 meters of the origin.",
  "Room walls must be at least 0.5 meters long.",
  "Room outlines must enclose at least 1 square meter.",
  "Ceiling height must be between 2 and 6 meters.",
  "Railing height must be between 0.6 and 1.8 meters.",
  "Roof parapet height must be between 0.2 and 1.2 meters.",
]);

export function formatMeasurementError(message, system = "metric") {
  const suffix = message.match(/: height plus sill must fit below \d+(?:\.\d+)? m\.$/);
  if (system !== "imperial" && !suffix) return message;
  if (!suffix && !MEASUREMENT_ERRORS.has(message)) return message;
  const prefix = suffix ? message.slice(0, suffix.index) : "";
  const text = suffix ? suffix[0] : message;
  const formatted = text.replace(/(\d+(?:\.\d+)?)(\s+(to|and)\s+(\d+(?:\.\d+)?))?\s+(square meters?|meters?|m)(?![a-z])/g,
    (match, first, range, connector, last, unit) => {
      const format = unit.startsWith("square") ? formatArea : formatLength;
      if (!range) return format(Number(first), system);
      const start = format(Number(first), system).split(" ")[0];
      return `${start} ${connector} ${format(Number(last), system)}`;
    });
  return `${prefix}${formatted}${formatted === text ? "" : " Values shown are rounded."}`;
}

export function inputLength(value, system = "metric") {
  return String(Number(fromMeters(value, system).toFixed(2)));
}

export function readInputLength(value, original, system = "metric") {
  return String(value) === inputLength(original, system) ? original : toMeters(Number(value), system);
}

export function inputLengthLimit(value, system = "metric", boundary = "min") {
  const scaled = fromMeters(value, system) * 100;
  return String((boundary === "max" ? Math.ceil(scaled) : Math.floor(scaled)) / 100);
}
