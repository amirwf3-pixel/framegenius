import type { FModel } from '../solver/types';

export interface Example {
  key: string;
  name: string;
  summary: string;
  model: FModel;
}

const CONC = { E: 30e6, A: 0.09, I: 0.0054 };
const STEEL = { E: 200e6, A: 0.01, I: 0.0002 };

const frame = (
  id: number,
  i: number,
  j: number,
  props: { E: number; A: number; I: number } = CONC,
  hinges: { i?: boolean; j?: boolean } = {},
) => ({
  id,
  i,
  j,
  type: 'frame' as const,
  E: props.E,
  A: props.A,
  I: props.I,
  hinge_i: Boolean(hinges.i),
  hinge_j: Boolean(hinges.j),
});

const truss = (id: number, i: number, j: number) => ({
  id,
  i,
  j,
  type: 'truss' as const,
  E: 200e6,
  A: 0.002,
  I: 0,
  hinge_i: false,
  hinge_j: false,
});

const portal: FModel = {
  name: 'قاب پرتال یک‌دهانه با ستون‌های مهارشده',
  description: 'قاب همگن بتنی با بار گستردهٔ ۲۰ kN/m روی تیر و نیروی جانبی ۳۰ kN در تراز سقف.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 0, y: 4 },
    { id: 3, x: 6, y: 4 },
    { id: 4, x: 6, y: 0 },
  ],
  elements: [frame(1, 1, 2), frame(2, 2, 3), frame(3, 3, 4)],
  supports: [
    { node: 1, ux: true, uy: true, rz: true },
    { node: 4, ux: true, uy: true, rz: true },
  ],
  nodal_loads: [{ node: 2, fx: 30, fy: 0, mz: 0 }],
  distributed_loads: [{ element: 2, wx: 0, wy: -20 }],
};

const simpleBeam: FModel = {
  name: 'تیر ساده با بار گسترده',
  description: 'دهانهٔ ۶ متری با تکیه‌گاه لولایی و غلتکی و بار گستردهٔ یکنواخت ۲۰ kN/m.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 3, y: 0 },
    { id: 3, x: 6, y: 0 },
  ],
  elements: [frame(1, 1, 2), frame(2, 2, 3)],
  supports: [
    { node: 1, ux: true, uy: true, rz: false },
    { node: 3, ux: false, uy: true, rz: false },
  ],
  nodal_loads: [],
  distributed_loads: [
    { element: 1, wx: 0, wy: -20 },
    { element: 2, wx: 0, wy: -20 },
  ],
};

const cantilever: FModel = {
  name: 'تیر طره‌ای فولادی',
  description: 'کنسول ۴ متری با مقطع I و بار متمرکز ۱۵ kN در نوک.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 4, y: 0 },
  ],
  elements: [frame(1, 1, 2, STEEL)],
  supports: [{ node: 1, ux: true, uy: true, rz: true }],
  nodal_loads: [{ node: 2, fx: 0, fy: -15, mz: 0 }],
  distributed_loads: [],
};

const warren: FModel = {
  name: 'خرپای وارن دو دهانه',
  description: 'خرپای ۸ متری با ارتفاع ۳ متر و بار ۲۰ kN در هر دو گرهٔ بالایی؛ اعضا فقط محوری هستند.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 4, y: 0 },
    { id: 3, x: 8, y: 0 },
    { id: 4, x: 2, y: 3 },
    { id: 5, x: 6, y: 3 },
  ],
  elements: [
    truss(1, 1, 2),
    truss(2, 2, 3),
    truss(3, 4, 5),
    truss(4, 1, 4),
    truss(5, 4, 2),
    truss(6, 2, 5),
    truss(7, 5, 3),
  ],
  supports: [
    { node: 1, ux: true, uy: true, rz: true },
    { node: 3, ux: false, uy: true, rz: true },
  ],
  nodal_loads: [
    { node: 4, fx: 0, fy: -20, mz: 0 },
    { node: 5, fx: 0, fy: -20, mz: 0 },
  ],
  distributed_loads: [],
};

const propped: FModel = {
  name: 'تیر طره‌ای مهارشده با مفصل',
  description: 'تیر ۶ متری با تکیه‌گاه لولاییِ مفصل‌دار در ابتدا و گیردار در انتها، بار گستردهٔ ۲۰ kN/m.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 3, y: 0 },
    { id: 3, x: 6, y: 0 },
  ],
  elements: [frame(1, 1, 2, CONC, { i: true }), frame(2, 2, 3)],
  supports: [
    { node: 1, ux: true, uy: true, rz: false },
    { node: 3, ux: true, uy: true, rz: true },
  ],
  nodal_loads: [],
  distributed_loads: [
    { element: 1, wx: 0, wy: -20 },
    { element: 2, wx: 0, wy: -20 },
  ],
};

const twoStory: FModel = {
  name: 'قاب دو طبقه یک‌دهانه',
  description: 'ستون‌های ۴۰×۴۰ و تیرهای ۳۰×۵۰ بتنی؛ بار گستردهٔ ۱۵ kN/m روی تیرها و بارهای جانبی ۲۵ و ۱۵ kN.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 0, y: 3.5 },
    { id: 3, x: 0, y: 7 },
    { id: 4, x: 6, y: 0 },
    { id: 5, x: 6, y: 3.5 },
    { id: 6, x: 6, y: 7 },
  ],
  elements: [
    frame(1, 1, 2, { E: 30e6, A: 0.16, I: 0.002133 }),
    frame(2, 2, 3, { E: 30e6, A: 0.16, I: 0.002133 }),
    frame(3, 4, 5, { E: 30e6, A: 0.16, I: 0.002133 }),
    frame(4, 5, 6, { E: 30e6, A: 0.16, I: 0.002133 }),
    frame(5, 2, 5, { E: 30e6, A: 0.15, I: 0.003125 }),
    frame(6, 3, 6, { E: 30e6, A: 0.15, I: 0.003125 }),
  ],
  supports: [
    { node: 1, ux: true, uy: true, rz: true },
    { node: 4, ux: true, uy: true, rz: true },
  ],
  nodal_loads: [
    { node: 2, fx: 25, fy: 0, mz: 0 },
    { node: 3, fx: 15, fy: 0, mz: 0 },
  ],
  distributed_loads: [
    { element: 5, wx: 0, wy: -15 },
    { element: 6, wx: 0, wy: -15 },
  ],
};

export const EXAMPLES: Example[] = [
  { key: 'portal', name: 'قاب پرتال', summary: 'بار جانبی + گسترده', model: portal },
  { key: 'simple-beam', name: 'تیر ساده', summary: 'بار گستردهٔ یکنواخت', model: simpleBeam },
  { key: 'cantilever', name: 'تیر طره‌ای', summary: 'بار متمرکز در نوک', model: cantilever },
  { key: 'warren', name: 'خرپای وارن', summary: 'اعضای محوری', model: warren },
  { key: 'propped', name: 'تیر مهارشده', summary: 'مفصل + بار گسترده', model: propped },
  { key: 'two-story', name: 'قاب دو طبقه', summary: 'تحلیل قاب چندطبقه', model: twoStory },
];
