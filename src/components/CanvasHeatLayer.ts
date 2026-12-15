import L from 'leaflet';

export type HeatPointTuple = [number, number, number];

export interface CanvasHeatOptions {
  radius?: number;
  blur?: number;
  minOpacity?: number;
  gradient?: Record<number, string>;
}

const DEFAULT_GRADIENT: Record<number, string> = {
  0.2: '#FACC15',
  0.55: '#F97316',
  0.85: '#DC2626',
  1.0: '#991B1B',
};

function buildGradientLut(gradient: Record<number, string>): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 256;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Uint8ClampedArray(256 * 4);

  const linear = ctx.createLinearGradient(0, 0, 0, 256);
  const stops = Object.keys(gradient)
    .map(Number)
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);

  for (const stop of stops) {
    linear.addColorStop(Math.max(0, Math.min(1, stop)), gradient[stop]);
  }

  ctx.fillStyle = linear;
  ctx.fillRect(0, 0, 1, 256);
  return ctx.getImageData(0, 0, 1, 256).data;
}

function buildRadialStamp(radius: number, blur: number): HTMLCanvasElement {
  const r = Math.max(8, radius + blur);
  const canvas = document.createElement('canvas');
  canvas.width = r * 2;
  canvas.height = r * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
  const coreStop = Math.max(0.1, Math.min(0.85, radius / (r * 1.15)));
  grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
  grad.addColorStop(coreStop, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, r * 2, r * 2);
  return canvas;
}

export class CanvasHeatLayer extends L.Layer {
  private points: HeatPointTuple[];
  private readonly radius: number;
  private readonly blur: number;
  private readonly minOpacity: number;
  private readonly gradientLut: Uint8ClampedArray;
  private readonly stamp: HTMLCanvasElement;
  private canvas: HTMLCanvasElement | null = null;
  private mapRef: L.Map | null = null;
  private rafId: number | null = null;

  constructor(points: HeatPointTuple[], options: CanvasHeatOptions = {}) {
    super();
    this.points = points;
    this.radius = options.radius ?? 28;
    this.blur = options.blur ?? 20;
    this.minOpacity = options.minOpacity ?? 0.35;
    this.gradientLut = buildGradientLut(options.gradient ?? DEFAULT_GRADIENT);
    this.stamp = buildRadialStamp(this.radius, this.blur);
  }

  public setLatLngs(points: HeatPointTuple[]): this {
    this.points = points;
    this.scheduleRedraw();
    return this;
  }

  public override onAdd(map: L.Map): this {
    this.mapRef = map;
    const canvas = L.DomUtil.create(
      'canvas',
      'leaflet-heatmap-layer leaflet-layer leaflet-zoom-hide'
    ) as HTMLCanvasElement;
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '250';
    this.canvas = canvas;

    const pane = map.getPanes().overlayPane;
    pane.appendChild(canvas);

    map.on('moveend zoomend resize viewreset', this.scheduleRedraw, this);
    map.on('move', this.scheduleRedraw, this);
    this.redraw();
    return this;
  }

  public override onRemove(map: L.Map): this {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    map.off('moveend zoomend resize viewreset', this.scheduleRedraw, this);
    map.off('move', this.scheduleRedraw, this);
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    this.mapRef = null;
    return this;
  }

  private scheduleRedraw = (): void => {
    if (this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.redraw();
    });
  };

  private redraw(): void {
    const map = this.mapRef;
    const canvas = this.canvas;
    if (!map || !canvas) return;

    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) return;

    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);

    if (canvas.width !== size.x || canvas.height !== size.y) {
      canvas.width = size.x;
      canvas.height = size.y;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, size.x, size.y);
    if (this.points.length === 0) return;

    const r = this.stamp.width / 2;
    const zoomScale = Math.max(0.75, Math.min(1.35, map.getZoom() / 12));
    const drawRadius = r * zoomScale;

    for (const [lat, lng, intensity] of this.points) {
      const pt = map.latLngToContainerPoint([lat, lng]);
      if (
        pt.x < -drawRadius ||
        pt.y < -drawRadius ||
        pt.x > size.x + drawRadius ||
        pt.y > size.y + drawRadius
      ) {
        continue;
      }
      ctx.globalAlpha = Math.max(this.minOpacity, Math.min(1, intensity));
      ctx.drawImage(
        this.stamp,
        pt.x - drawRadius,
        pt.y - drawRadius,
        drawRadius * 2,
        drawRadius * 2
      );
    }

    ctx.globalAlpha = 1;
    const imageData = ctx.getImageData(0, 0, size.x, size.y);
    const data = imageData.data;
    const lut = this.gradientLut;

    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      const lutIndex = alpha * 4;
      data[i] = lut[lutIndex];
      data[i + 1] = lut[lutIndex + 1];
      data[i + 2] = lut[lutIndex + 2];
      // Boost visibility while preserving smooth feathered edges
      data[i + 3] = Math.min(220, Math.round(alpha * 0.92));
    }

    ctx.putImageData(imageData, 0, 0);
  }
}

export function createCanvasHeatLayer(
  points: HeatPointTuple[],
  options?: CanvasHeatOptions
): CanvasHeatLayer {
  return new CanvasHeatLayer(points, options);
}
