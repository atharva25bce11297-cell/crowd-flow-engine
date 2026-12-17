export function gridToWorldX(gx: number, cols: number): number {
  return gx - cols * 0.5;
}

export function gridToWorldZ(gz: number, rows: number): number {
  return gz - rows * 0.5;
}

export function worldToGridX(wx: number, cols: number): number {
  return Math.floor(wx + cols * 0.5);
}

export function worldToGridZ(wz: number, rows: number): number {
  return Math.floor(wz + rows * 0.5);
}
