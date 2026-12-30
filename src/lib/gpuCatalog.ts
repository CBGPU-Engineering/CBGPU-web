/** GPUs reached remotely through Jupyter. */
export const REMOTE_GPU_IDS: readonly number[] = [1, 2, 3, 4];
/** GPU 4 runs on another machine, which has no SSH gateway route yet. */
export const SSH_GPU_IDS: readonly number[] = [1, 2, 3];
export function remoteGpuModel(id: number): { name: string; image: string } {
  return id === 4 ? { name: 'RTX 4500 Ada', image: '/img/rtx4500-ada.png' } : { name: 'RTX5000', image: '/img/rtx5000.jpg' };
}
/**
 * A Thunderbolt enclosure that is handed over in person. It has no endpoint, password or container.
 * 6 is only its stored reservation number; people see it as eGPU #1.
 */
export const EGPU_ID = 6;
export const EGPU_NAME = 'AKiTiO Node Titan · Quadro RTX 5000';
export const BOOKABLE_GPU_IDS: readonly number[] = [...REMOTE_GPU_IDS, EGPU_ID];

/** Shown number of the nth GPU on a school node: 5, then 7 onward, because 6 is the eGPU's stored number. */
export function nodeGpuNumber(index: number): number {
  const number = 5 + index;
  return number < EGPU_ID ? number : number + 1;
}

export function isPhysicalGpu(id: number | string): boolean {
  return Number(id) === EGPU_ID;
}
export function gpuLabel(id: number | string): string {
  return isPhysicalGpu(id) ? 'eGPU #1' : `GPU #${id}`;
}
