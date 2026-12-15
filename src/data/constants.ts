import type { TeamMember } from '../types/roadsense';

export const DEMO_CREDENTIALS: ReadonlyArray<{
  role: TeamMember['role'];
  name: string;
  email: string;
  password: string;
}> = [
  {
    role: 'Admin',
    name: 'Arjun Mehta',
    email: 'arjun.mehta@roadsense.gov.in',
    password: 'roadsense-admin',
  },
  {
    role: 'Engineer',
    name: 'Priya Nair',
    email: 'priya.nair@roadsense.gov.in',
    password: 'roadsense-engineer',
  },
  {
    role: 'Viewer',
    name: 'Vikram Rao',
    email: 'vikram.rao@roadsense.gov.in',
    password: 'roadsense-viewer',
  },
];

export interface RouteStop {
  lat: number;
  lng: number;
  roadName: string;
  speedKmh: number;
}

export const BUS_ROUTE_POLYLINES: Record<string, RouteStop[]> = {
  // Route 356: Shivajinagar <-> Chakan MIDC Phase II Express (via Pune-Nashik Hwy NH-60)
  'DEV-01': [
    { lat: 18.5228, lng: 73.8414, roadName: 'FC Road', speedKmh: 24 },
    { lat: 18.5308, lng: 73.8475, roadName: 'Shivajinagar Station Rd', speedKmh: 26 },
    { lat: 18.5612, lng: 73.8438, roadName: 'Old Mumbai-Pune Hwy (Khadki)', speedKmh: 32 },
    { lat: 18.6068, lng: 73.8214, roadName: 'Nashik Phata Flyover Rd', speedKmh: 36 },
    { lat: 18.6298, lng: 73.8478, roadName: 'Bhosari MIDC Rd', speedKmh: 30 },
    { lat: 18.678, lng: 73.8495, roadName: 'Pune-Nashik Hwy (Moshi)', speedKmh: 40 },
    { lat: 18.732, lng: 73.855, roadName: 'Chakan Bypass (NH-60)', speedKmh: 38 },
    { lat: 18.7565, lng: 73.852, roadName: 'Chakan MIDC Phase II Rd', speedKmh: 25 },
    { lat: 18.7595, lng: 73.834, roadName: 'Chakan MIDC Phase II Rd', speedKmh: 28 },
    { lat: 18.7628, lng: 73.8195, roadName: 'Chakan-Talegaon MIDC Rd', speedKmh: 31 },
  ],
  // Route 115: Kothrud <-> Kharadi IT Corridor (via FC Rd, Pune Station & Nagar Rd)
  'DEV-02': [
    { lat: 18.5074, lng: 73.8077, roadName: 'Paud Road (Kothrud)', speedKmh: 26 },
    { lat: 18.5162, lng: 73.8265, roadName: 'Karve Road', speedKmh: 24 },
    { lat: 18.5228, lng: 73.8414, roadName: 'FC Road', speedKmh: 22 },
    { lat: 18.5204, lng: 73.8567, roadName: 'JM Road', speedKmh: 25 },
    { lat: 18.5289, lng: 73.8744, roadName: 'Pune Station Rd', speedKmh: 28 },
    { lat: 18.5362, lng: 73.8939, roadName: 'Koregaon Park Rd', speedKmh: 29 },
    { lat: 18.5522, lng: 73.9035, roadName: 'Nagar Road (Yerwada)', speedKmh: 34 },
    { lat: 18.5679, lng: 73.9143, roadName: 'Nagar Road (Viman Nagar)', speedKmh: 36 },
    { lat: 18.5582, lng: 73.932, roadName: 'Kharadi Bypass', speedKmh: 35 },
    { lat: 18.5538, lng: 73.9476, roadName: 'Kharadi EON Rd', speedKmh: 30 },
  ],
};
