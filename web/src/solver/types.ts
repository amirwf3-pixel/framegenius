export type MemberType = 'frame' | 'truss';

export interface FNode {
  id: number;
  x: number;
  y: number;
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
}

export interface FSupport {
  node: number;
  ux: boolean;
  uy: boolean;
  rz: boolean;
}

export interface FNodalLoad {
  node: number;
  fx: number;
  fy: number;
  mz: number;
}

export interface FDistributedLoad {
  element: number;
  wx: number;
  wy: number;
}

export interface FModel {
  name: string;
  description?: string;
  nodes: FNode[];
  elements: FElement[];
  supports: FSupport[];
  nodal_loads: FNodalLoad[];
  distributed_loads: FDistributedLoad[];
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
}

export interface Equilibrium {
  sumFx: number;
  sumFy: number;
  sumMz: number;
  residual: number;
  ok: boolean;
}

export interface AnalysisResult {
  nodes: NodeResult[];
  members: MemberResult[];
  equilibrium: Equilibrium;
  maxDisplacement: number;
  maxRotation: number;
  maxMoment: number;
  maxShear: number;
  maxAxial: number;
}
