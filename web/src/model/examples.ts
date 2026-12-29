import type { FModel } from '../solver/types';

export interface Example {
  key: string;
  name: string;
  summary: string;
  model: FModel;
}

const CONCRETE_E = 4.7 * Math.sqrt(30) * 1e6;
const CONC = {
  E: CONCRETE_E,
  A: 0.18,
  I: 0.0054,
  material: { preset: 'concrete' as const, fc: 30 },
  section: { preset: 'rect' as const, b: 300, h: 600 },
};
const CONC_COLUMN = {
  ...CONC,
  A: 0.16,
  I: 0.002133,
  section: { preset: 'rect' as const, b: 400, h: 400 },
};
const CONC_BEAM = {
  ...CONC,
  A: 0.15,
  I: 0.003125,
  section: { preset: 'rect' as const, b: 300, h: 500 },
};
const STEEL = { E: 200e6, A: 0.01, I: 0.0002 };

const frame = (
  id: number,
  i: number,
  j: number,
  props: {
    E: number;
    A: number;
    I: number;
    material?: { preset: 'steel' | 'concrete' | 'custom'; fc?: number };
    section?: { preset: 'rect' | 'steel' | 'custom'; b?: number; h?: number; profile?: string };
  } = CONC,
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
  ...(props.material ? { material: props.material } : {}),
  ...(props.section ? { section: props.section } : {}),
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
  name: 'قاب یک‌دهانه با پایه‌های گیردار',
  description: 'قاب همگن بتنی با پایه‌های گیردار، بار گستردهٔ ۲۰ kN/m روی تیر و نیروی جانبی ۳۰ kN در تراز سقف.',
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
    { node: 1, ux: true, uy: true, rz: false },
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
    frame(1, 1, 2, CONC_COLUMN),
    frame(2, 2, 3, CONC_COLUMN),
    frame(3, 4, 5, CONC_COLUMN),
    frame(4, 5, 6, CONC_COLUMN),
    frame(5, 2, 5, CONC_BEAM),
    frame(6, 3, 6, CONC_BEAM),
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


const beamPointLoad: FModel = {
  name: 'تیر ساده با بار متمرکز عضو',
  description: 'دهانهٔ ۶ متری بتنی با تکیه‌گاه لولایی و غلتکی و بار متمرکز ۲۰ kN روی عضو در فاصلهٔ ۲ متری از تکیه‌گاه چپ.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 6, y: 0 },
  ],
  elements: [frame(1, 1, 2)],
  supports: [
    { node: 1, ux: true, uy: true, rz: false },
    { node: 2, ux: false, uy: true, rz: false },
  ],
  nodal_loads: [],
  distributed_loads: [],
  point_loads: [{ element: 1, a: 2, fx: 0, fy: -20 }],
};

const beamTrapezoidal: FModel = {
  name: 'تیر ساده با بار ذوزنقه‌ای جزئی',
  description: 'دهانهٔ ۶ متری بتنی با بار ذوزنقه‌ای ۱۰ تا ۲۰ kN/m روی بازهٔ ۱ تا ۴ متری عضو.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 6, y: 0 },
  ],
  elements: [frame(1, 1, 2)],
  supports: [
    { node: 1, ux: true, uy: true, rz: false },
    { node: 2, ux: false, uy: true, rz: false },
  ],
  nodal_loads: [],
  distributed_loads: [{ element: 1, wx: 0, wy: -10, wy2: -20, a: 1, b: 4 }],
};

const steelFrame = (id: number, i: number, j: number, profile: string, A: number, I: number) => ({
  id,
  i,
  j,
  type: 'frame' as const,
  E: 200e6,
  A,
  I,
  hinge_i: false,
  hinge_j: false,
  material: { preset: 'steel' as const },
  section: { preset: 'steel' as const, profile },
});

const frameCombinations: FModel = {
  name: 'قاب پرتال فولادی با حالت‌ها و ترکیب‌های بار',
  description: 'قاب فولادی IPE 300 با حالت‌های بار مرده D، زنده L، باد W و زلزله E و ده ترکیب بار بسط‌یافته برای D/L/W/E بر پایهٔ مبحث نهم (ویرایش پنجم، جدول ۹-۷-۱)؛ نتایج هر ترکیب و پوش max/min روی اعضا.',
  load_cases: [
    { name: 'D', title: 'بار مرده' },
    { name: 'L', title: 'بار زنده' },
    { name: 'W', title: 'باد' },
    { name: 'E', title: 'زلزله' },
  ],
  combinations: [
    { name: '1.4D', factors: { D: 1.4 } },
    { name: '1.2D+1.6L', factors: { D: 1.2, L: 1.6 } },
    { name: '1.2D+1.0L+1.6W', factors: { D: 1.2, L: 1.0, W: 1.6 } },
    { name: '1.2D+1.0L-1.6W', factors: { D: 1.2, L: 1.0, W: -1.6 } },
    { name: '1.2D+1.0L+1.0E', factors: { D: 1.2, L: 1.0, E: 1.0 } },
    { name: '1.2D+1.0L-1.0E', factors: { D: 1.2, L: 1.0, E: -1.0 } },
    { name: '0.9D+1.6W', factors: { D: 0.9, W: 1.6 } },
    { name: '0.9D-1.6W', factors: { D: 0.9, W: -1.6 } },
    { name: '0.9D+1.0E', factors: { D: 0.9, E: 1.0 } },
    { name: '0.9D-1.0E', factors: { D: 0.9, E: -1.0 } },
  ],
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 0, y: 4 },
    { id: 3, x: 6, y: 4 },
    { id: 4, x: 6, y: 0 },
  ],
  elements: [
    steelFrame(1, 1, 2, 'IPE 300', 0.00538, 8.356e-5),
    steelFrame(2, 2, 3, 'IPE 300', 0.00538, 8.356e-5),
    steelFrame(3, 3, 4, 'IPE 300', 0.00538, 8.356e-5),
  ],
  supports: [
    { node: 1, ux: true, uy: true, rz: true },
    { node: 4, ux: true, uy: true, rz: true },
  ],
  nodal_loads: [
    { node: 2, fx: 12, fy: 0, mz: 0, load_case: 'W' },
    { node: 2, fx: 25, fy: 0, mz: 0, load_case: 'E' },
  ],
  distributed_loads: [
    { element: 2, wx: 0, wy: -20, load_case: 'D' },
    { element: 2, wx: 0, wy: -10, load_case: 'L' },
  ],
  point_loads: [{ element: 2, a: 3, fx: 0, fy: -20, load_case: 'L' }],
};

const beamSettlement: FModel = {
  name: 'تیر دو سر گیردار با نشست تکیه‌گاه',
  description: "تیر ۶ متری بتنی (f'c=30 MPa، مقطع ۳۰۰×۶۰۰ میلی‌متر) با تکیه‌گاه‌های گیردار؛ تکیه‌گاه راست ۱۰ میلی‌متر نشست می‌کند.",
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 6, y: 0 },
  ],
  elements: [
    {
      id: 1,
      i: 1,
      j: 2,
      type: 'frame',
      E: CONCRETE_E,
      A: 0.18,
      I: 0.0054,
      hinge_i: false,
      hinge_j: false,
      material: { preset: 'concrete', fc: 30 },
      section: { preset: 'rect', b: 300, h: 600 },
    },
  ],
  supports: [
    { node: 1, ux: true, uy: true, rz: true },
    { node: 2, ux: true, uy: true, rz: true, settle_uy: -0.01 },
  ],
  nodal_loads: [],
  distributed_loads: [],
};

const inclinedRoller: FModel = {
  name: 'تیر فولادی با تکیه‌گاه غلتکی مایل',
  description: 'تیر ۴ متری IPE 200 با تکیه‌گاه لولایی در ابتدا و غلتک مایل ۳۰ درجه در انتها؛ بار متمرکز ۱۰ kN در میانه.',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 2, y: 0 },
    { id: 3, x: 4, y: 0 },
  ],
  elements: [
    steelFrame(1, 1, 2, 'IPE 200', 0.00285, 1.943e-5),
    steelFrame(2, 2, 3, 'IPE 200', 0.00285, 1.943e-5),
  ],
  supports: [
    { node: 1, ux: true, uy: true, rz: false },
    { node: 3, ux: false, uy: true, rz: false, angle: 30 },
  ],
  nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0 }],
  distributed_loads: [],
};

export const EXAMPLES: Example[] = [
  { key: 'portal', name: 'قاب یک‌دهانه', summary: 'پایه‌های گیردار + بار جانبی و گسترده', model: portal },
  { key: 'simple-beam', name: 'تیر ساده', summary: 'بار گستردهٔ یکنواخت', model: simpleBeam },
  { key: 'cantilever', name: 'تیر طره‌ای', summary: 'بار متمرکز در نوک', model: cantilever },
  { key: 'warren', name: 'خرپای وارن', summary: 'اعضای محوری', model: warren },
  { key: 'propped', name: 'تیر مهارشده', summary: 'مفصل + بار گسترده', model: propped },
  { key: 'two-story', name: 'قاب دو طبقه', summary: 'تحلیل قاب چندطبقه', model: twoStory },
  { key: 'beam-point-load', name: 'بار متمرکز عضو', summary: 'تیر ساده با بار نقطه‌ای', model: beamPointLoad },
  { key: 'beam-trapezoidal', name: 'بار ذوزنقه‌ای جزئی', summary: 'بار متغیر روی بازه', model: beamTrapezoidal },
  { key: 'frame-combinations', name: 'حالت‌ها و ترکیب‌های بار', summary: 'پوش چند ترکیب', model: frameCombinations },
  { key: 'beam-settlement', name: 'نشست تکیه‌گاه', summary: 'تیر گیردار با نشست', model: beamSettlement },
  { key: 'inclined-roller', name: 'غلتک مایل', summary: 'تکیه‌گاه با زاویه', model: inclinedRoller },
];
