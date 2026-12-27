/**
 * Material and section presets (mirrored in src/framegenius/presets.py).
 *
 * - Steel: E = 200 GPa.
 * - Concrete (ACI 318 / Mabhas 9): E = 4700 √f'c MPa → E[GPa] = 4.7 √f'c.
 * - Rectangle b × h [mm]: A = b·h [cm²], I = b·h³/12 [cm⁴].
 * - Hot-rolled IPE / HEA profiles (EN 10365): tabulated A [cm²], I [cm⁴].
 */

export const STEEL_E_GPA = 200;
export const CONCRETE_E_FACTOR = 4.7;

export interface SteelProfile {
  name: string;
  family: 'IPE' | 'HEA';
  A_cm2: number;
  I_cm4: number;
}

const IPE: Array<[string, number, number]> = [
  ['IPE 100', 10.3, 171],
  ['IPE 120', 13.2, 318],
  ['IPE 140', 16.4, 541],
  ['IPE 160', 20.1, 869],
  ['IPE 180', 23.9, 1317],
  ['IPE 200', 28.5, 1943],
  ['IPE 220', 33.4, 2772],
  ['IPE 240', 39.1, 3892],
  ['IPE 270', 45.9, 5790],
  ['IPE 300', 53.8, 8356],
  ['IPE 330', 62.6, 11770],
  ['IPE 360', 72.7, 16270],
  ['IPE 400', 84.5, 23130],
  ['IPE 450', 98.8, 33740],
  ['IPE 500', 116, 48200],
  ['IPE 550', 134, 67120],
  ['IPE 600', 156, 92080],
];

const HEA: Array<[string, number, number]> = [
  ['HEA 100', 21.2, 349.2],
  ['HEA 120', 25.3, 606.1],
  ['HEA 140', 31.4, 1033],
  ['HEA 160', 38.8, 1672],
  ['HEA 180', 45.3, 2510],
  ['HEA 200', 53.8, 3692],
  ['HEA 220', 64.3, 5409],
  ['HEA 240', 76.8, 7763],
  ['HEA 260', 86.8, 10450],
  ['HEA 280', 97.3, 13670],
  ['HEA 300', 112.5, 18260],
  ['HEA 320', 124.4, 22930],
  ['HEA 340', 133.5, 27690],
  ['HEA 360', 142.8, 33090],
  ['HEA 400', 159, 45070],
  ['HEA 450', 178, 63720],
  ['HEA 500', 197.5, 86970],
];

export const STEEL_PROFILES: SteelProfile[] = [
  ...IPE.map(([name, A_cm2, I_cm4]): SteelProfile => ({ name, family: 'IPE', A_cm2, I_cm4 })),
  ...HEA.map(([name, A_cm2, I_cm4]): SteelProfile => ({ name, family: 'HEA', A_cm2, I_cm4 })),
];

export const PROFILE_BY_NAME: Record<string, SteelProfile> = Object.fromEntries(
  STEEL_PROFILES.map((p) => [p.name, p]),
);

/** E = 4700 √f'c MPa expressed in GPa (ACI 318 / Mabhas 9). */
export function concreteModulusGpa(fcMpa: number): number {
  return CONCRETE_E_FACTOR * Math.sqrt(fcMpa);
}

/** Return [A_cm2, I_cm4] for a rectangle b × h [mm]. */
export function rectSection(bMm: number, hMm: number): [number, number] {
  const aCm2 = (bMm * hMm) / 100;
  const iCm4 = (bMm * hMm ** 3) / 12 / 1e4;
  return [aCm2, iCm4];
}
