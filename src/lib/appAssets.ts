// Pictures a person adds to their app. The source only names them (cbgpu-image-1), so the model never
// has to write image data; the real picture is put in when the page is shown or published.
export const MAX_ASSETS = 8;
export const MAX_ASSET = 300_000;
const DATA = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/;

export const cleanAssets = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).slice(0, MAX_ASSETS).map(item => typeof item === 'string' && item.length <= MAX_ASSET && DATA.test(item) ? item : '');

export const fillAssets = (page: string, assets: string[]) => page.replace(/cbgpu-image-(\d+)/g, (name, n) => assets[Number(n) - 1] || name);
