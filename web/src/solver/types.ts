import type { LocalLoads } from './stiffness';

export type MemberType = 'frame' | 'truss';
export type LoadAxes = 'global' | 'local';

export interface FNode {
  id: number;
  x: number;
  y: number;
}

export interface FMaterial {
  preset: 'steel' | 'concrete' | 'custom';
  fc?: number;
}

export interface FSection {
  preset: 'rect' | 'steel' | 'custom';
  b?: number;
  h?: number;
  profile?: string;
}

export interface FElement {
  id: number;
  i: number;
  j: number;
  type: MemberType;
  E: number;
  A: number;
  I: number;
  hinge_i: boolean;
  hinge_j: boolean;
  material?: FMaterial;
  section?: FSection;
}

export interface FSupport {
  node: number;
  ux: boolean;
  uy: boolean;
  rz: boolean;
  /** Support-local axes rotated CCW from global [deg]. */
  angle?: number;
  /** Prescribed global displacements [m] and rotation [rad]. */
  settle_ux?: number;
  settle_uy?: number;
  settle_rz?: number;
}

export interface FNodalLoad {
  node: number;
  fx: number;
  fy: number;
  mz: number;
  load_case?: string;
}

export interface FDistributedLoad {
  element: number;
  wx: number;
  wy: number;
  wx2?: number;
  wy2?: number;
  a?: number;
  b?: number;
  axes?: LoadAxes;
  load_case?: string;
}

export interface FPointLoad {
  element: number;
  a: number;
  fx: number;
  fy: number;
  axes?: LoadAxes;
  load_case?: string;
}

export interface FLoadCase {
  name: string;
  title?: string;
}

export interface FCombination {
  name: string;
  factors: Record<string, number>;
}

export interface FModel {
  name: string;
  description?: string;
  load_cases?: FLoadCase[];
  combinations?: FCombination[];
  nodes: FNode[];
  elements: FElement[];
  supports: FSupport[];
  nodal_loads: FNodalLoad[];
  distributed_loads: FDistributedLoad[];
  point_loads?: FPointLoad[];
}

export interface NodeResult {
  node: number;
  x: number;
  y: number;
  ux: number;
  uy: number;
  rz: number;
  rx: number;
  ry: number;
  rm: number;
  restrained: [boolean, boolean, boolean];
  supportAngle: number;
}

export interface Station {
  x: number;
  axial: number;
  shear: number;
  moment: number;
}

export interface MemberResult {
  element: number;
  kind: MemberType;
  length: number;
  angle: number;
  axialI: number;
  shearI: number;
  momentI: number;
  axialJ: number;
  shearJ: number;
  momentJ: number;
  localDisplacements: number[];
  nodeForces: number[];
  stations: Station[];
  loads: LocalLoads;
}

export interface Equilibrium {
  sumFx: number;
  sumFy: number;
  sumMz: number;
  residual: number;
  ok: boolean;
  scale: number;
}

export interface Extreme {
  value: number;
  element: number | null;
  x: number | null;
  node: number | null;
  case: string;
}

export interface Range {
  max: Extreme;
  min: Extreme;
}

export interface Summary {
  moment: Range;
  shear: Range;
  axial: Range;
  ux: Range;
  uy: Range;
  rz: Range;
  displacement: Extreme;
  rx: Range;
  ry: Range;
  rm: Range;
}

export interface AnalysisResult {
  loadCase: string;
  kind: 'case' | 'combination';
  factors: Array<[string, number]>;
  nodes: NodeResult[];
  members: MemberResult[];
  equilibrium: Equilibrium;
  maxDisplacement: number;
  maxRotation: number;
  maxMoment: number;
  maxShear: number;
  maxAxial: number;
  inactiveDofs: string[];
  summary: Summary;
}

export interface EnvelopeStation {
  x: number;
  axialMin: number;
  axialMax: number;
  shearMin: number;
  shearMax: number;
  momentMin: number;
  momentMax: number;
}

export interface EnvelopeMember {
  element: number;
  length: number;
  axialMin: Extreme;
  axialMax: Extreme;
  shearMin: Extreme;
  shearMax: Extreme;
  momentMin: Extreme;
  momentMax: Extreme;
  stations: EnvelopeStation[];
}

export interface EnvelopeNode {
  node: number;
  uxMin: Extreme;
  uxMax: Extreme;
  uyMin: Extreme;
  uyMax: Extreme;
  rzMin: Extreme;
  rzMax: Extreme;
}

export interface EnvelopeReaction {
  node: number;
  rxMin: Extreme;
  rxMax: Extreme;
  ryMin: Extreme;
  ryMax: Extreme;
  rmMin: Extreme;
  rmMax: Extreme;
}

export interface Envelope {
  sources: string[];
  members: EnvelopeMember[];
  nodes: EnvelopeNode[];
  reactions: EnvelopeReaction[];
  summary: Summary;
}

export interface CaseResult {
  name: string;
  kind: 'case' | 'combination';
  factors: Array<[string, number]>;
  result: AnalysisResult;
}

export interface FullAnalysis {
  model: FModel;
  cases: CaseResult[];
  combinations: CaseResult[];
  envelope: Envelope;
  primary: AnalysisResult;
  results: CaseResult[];
}

export interface MatrixStats {
  size: number;
  nonzeros: number;
  maxAbs: number;
  minDiag: number;
  maxDiag: number;
}

export interface TraceMember {
  element: number;
  kind: MemberType;
  length: number;
  axialI: number;
  shearI: number;
  momentI: number;
  axialJ: number;
  shearJ: number;
  momentJ: number;
  fLocal: number[];
  fGlobal: number[];
  kLocal: number[][];
  transform: number[][];
  fFixed: number[];
  dLocal: number[];
}

export interface Trace {
  source: string;
  kind: 'case' | 'combination';
  factors: Array<[string, number]>;
  ndof: number;
  activeDofs: number[];
  restrainedDofs: number[];
  inactiveDofs: number[];
  dofLabels: string[];
  truncated: boolean;
  matrixLimit: number;
  K: number[][] | null;
  F: number[] | null;
  KReduced: number[][] | null;
  FReduced: number[] | null;
  dReduced: number[] | null;
  dFull: number[] | null;
  reactions: number[] | null;
  prescribed: number[] | null;
  KStats: MatrixStats;
  KReducedStats: MatrixStats;
  memberCount: number;
  members: TraceMember[];
  equilibrium: Equilibrium;
  notes: string[];
}
