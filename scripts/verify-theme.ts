import { palette } from '../src/lib/theme';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function luminance(hex: string) {
  assert(/^#[\da-f]{6}$/i.test(hex), `Expected opaque sRGB token: ${hex}`);
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(foreground: string, background: string) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

assert(contrast('#000000', '#FFFFFF') === 21, 'WCAG contrast reference');
assert(contrast('#FFFFFF', '#FFFFFF') === 1, 'Identical colors have no contrast');

for (const key of ['canvas', 'surface', 'ink', 'muted', 'forest', 'sage', 'saffron', 'line', 'white', 'danger'] as const) {
  assert(key in palette, `Keep legacy palette.${key}`);
}

let checks = 0;
function check(foreground: keyof typeof palette, background: keyof typeof palette, minimum: number) {
  const ratio = contrast(palette[foreground], palette[background]);
  assert(ratio >= minimum, `${foreground} on ${background}: ${ratio.toFixed(2)}:1, requires ${minimum}:1`);
  checks += 1;
}

for (const background of ['canvas', 'surface', 'sage'] as const) {
  for (const text of ['ink', 'muted', 'forest', 'danger'] as const) {
    check(text, background, 4.5);
  }
  check('edge', background, 3);
  check('forest', background, 3); // Focus ring, selection and essential icons.
}
for (const background of ['forest', 'pressed'] as const) {
  check('white', background, 4.5);
  check('surface', background, 4.5);
}
check('danger', 'dangerWash', 4.5);
check('disabledInk', 'disabled', 4.5);
check('saffron', 'canvas', 4.5);
check('saffron', 'surface', 4.5);
// Rules are decorative, never the boundary or text of an interactive control.

console.log(`Cobalt Ledger: ${checks} text, icon, control and focus contrast pairings verified.`);
