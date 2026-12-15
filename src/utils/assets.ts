import type { DamageType } from '../types/roadsense';

export const ASSETS = {
  engineerAvatar: '/frames/avatar.svg',
  potholeMgRoad: '/frames/pothole.svg',
  alligatorRingRoad: '/frames/alligator.svg',
  longitudinalStation: '/frames/longitudinal.svg',
  transverseNh48: '/frames/transverse.svg',
} as const;

export function imageForDamageType(type: DamageType): string {
  switch (type) {
    case 'Pothole':
      return ASSETS.potholeMgRoad;
    case 'Alligator crack':
      return ASSETS.alligatorRingRoad;
    case 'Longitudinal crack':
      return ASSETS.longitudinalStation;
    case 'Transverse crack':
      return ASSETS.transverseNh48;
  }
}
