/** GPUs reached remotely through Jupyter/SSH. Numbers 4 and 5 are held for the school's RTX 4500 Ada node. */
export const REMOTE_GPU_IDS: readonly number[] = [1, 2, 3];
/**
 * A Thunderbolt enclosure that is handed over in person. It has no endpoint, password or container.
 * 6 is only its stored reservation number; people see it as eGPU #1.
 */
export const EGPU_ID = 6;
export const EGPU_NAME = 'AKiTiO Node Titan · Quadro RTX 5000';
export const BOOKABLE_GPU_IDS: readonly number[] = [...REMOTE_GPU_IDS, EGPU_ID];

export function isPhysicalGpu(id: number | string): boolean {
  return Number(id) === EGPU_ID;
}
export function gpuLabel(id: number | string): string {
  return isPhysicalGpu(id) ? 'eGPU #1' : `GPU #${id}`;
}
