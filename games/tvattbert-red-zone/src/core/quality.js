// Graphics presets. "auto" picks mobile on touch devices, otherwise high.
export const IS_TOUCH = typeof window !== 'undefined' && (matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0));

export const PRESETS = {
  mobile: { name: 'Mobil', pixelRatio: 1.0, renderScale: 0.8, msaa: 0, shadows: true, shadowMap: 1024, shadowArea: 45, ssao: false, bloom: true, bloomLevels: 4,
    viewDist: 300, propsRadius: 150, maxZombies: 30, population: 700, grass: 0, cornices: false, roofDetail: false, treeLeaves: true, clouds: 3, texScale: 1, rain: 1500, fxaa: true },
  low: { name: 'Låg', pixelRatio: 1.0, renderScale: 1, msaa: 0, shadows: false, shadowMap: 1024, shadowArea: 50, ssao: false, bloom: true, bloomLevels: 4,
    viewDist: 380, propsRadius: 230, maxZombies: 45, population: 900, grass: 0, cornices: false, roofDetail: false, treeLeaves: true, clouds: 3, texScale: 1, rain: 2500, fxaa: true },
  medium: { name: 'Medel', pixelRatio: 1.25, renderScale: 1, msaa: 4, shadows: true, shadowMap: 2048, shadowArea: 70, ssao: true, bloom: true, bloomLevels: 5,
    viewDist: 500, propsRadius: 320, maxZombies: 75, population: 1250, grass: 4000, cornices: true, roofDetail: true, treeLeaves: true, clouds: 4, texScale: 2, rain: 6000, fxaa: false },
  high: { name: 'Hög', pixelRatio: 1.5, renderScale: 1, msaa: 4, shadows: true, shadowMap: 4096, shadowArea: 80, ssao: true, bloom: true, bloomLevels: 6,
    viewDist: 640, propsRadius: 380, maxZombies: 110, population: 1600, grass: 9000, cornices: true, roofDetail: true, treeLeaves: true, clouds: 5, texScale: 2, rain: 8000, fxaa: false },
};

export function resolveQuality(q) {
  if (!q || q === 'auto') return IS_TOUCH ? 'mobile' : 'high';
  return PRESETS[q] ? q : 'medium';
}
