import type { FeatureCollection, Polygon } from 'geojson';

export interface WardProperties {
  id: string;
  name: string;
  zone: string;
  corridors: string;
}

export const MUNICIPAL_WARDS_GEOJSON: FeatureCollection<Polygon, WardProperties> = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        id: 'WARD-01',
        name: 'Ward 1 · PMC Central (Shivajinagar & FC Rd)',
        zone: 'PMC Central Zone',
        corridors: 'FC Road, JM Road, Pune Station Rd',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [73.795, 18.49],
            [73.885, 18.49],
            [73.885, 18.565],
            [73.795, 18.565],
            [73.795, 18.49],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        id: 'WARD-02',
        name: 'Ward 2 · PMC East (Nagar Rd & Kharadi)',
        zone: 'PMC East Zone',
        corridors: 'Nagar Road, Koregaon Park Rd, Kharadi Bypass',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [73.885, 18.51],
            [73.965, 18.51],
            [73.965, 18.59],
            [73.885, 18.59],
            [73.885, 18.51],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        id: 'WARD-03',
        name: 'Ward 3 · PCMC Industrial (Bhosari & Moshi)',
        zone: 'PCMC Industrial Zone',
        corridors: 'Nashik Phata, Bhosari MIDC Rd, Pune-Nashik Hwy',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [73.795, 18.585],
            [73.89, 18.585],
            [73.89, 18.705],
            [73.795, 18.705],
            [73.795, 18.585],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {
        id: 'WARD-04',
        name: 'Ward 4 · Chakan MIDC Industrial Zone',
        zone: 'Chakan MIDC Zone',
        corridors: 'Chakan MIDC Phase II Rd, Chakan-Talegaon MIDC Rd, NH-60',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [73.79, 18.72],
            [73.89, 18.72],
            [73.89, 18.79],
            [73.79, 18.79],
            [73.79, 18.72],
          ],
        ],
      },
    },
  ],
};
