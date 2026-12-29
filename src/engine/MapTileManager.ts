import { MapStyle } from '../types/timeline';
import { CameraState, latLngToWorld } from '../utils/geo';

interface TileEntry {
  img: HTMLImageElement;
  status: 'loading' | 'loaded' | 'error';
  promise?: Promise<void>;
}

type LayerKind = 'base' | 'ref';

interface StyleLayerConfig {
  maxZoom: number;
  baseBg: string;
  useRefLayer: boolean;
  refAlpha: number;
  darkTint?: string;
  isLightHud: boolean;
}

const STYLE_CONFIG: Record<MapStyle, StyleLayerConfig> = {
  dark: {
    maxZoom: 15,
    baseBg: '#12161f',
    useRefLayer: true,
    refAlpha: 0.72,
    darkTint: 'rgba(7, 15, 32, 0.24)',
    isLightHud: false,
  },
  light: {
    maxZoom: 15,
    baseBg: '#d5dde5',
    useRefLayer: true,
    refAlpha: 0.78,
    isLightHud: true,
  },
  korean: {
    maxZoom: 17,
    baseBg: '#d9e7f3',
    useRefLayer: false,
    refAlpha: 0,
    isLightHud: true,
  },
  satellite: {
    maxZoom: 16,
    baseBg: '#09131e',
    useRefLayer: true,
    refAlpha: 0.82,
    darkTint: 'rgba(4, 10, 22, 0.16)',
    isLightHud: false,
  },
};

export function isLightMapStyle(style: MapStyle): boolean {
  return STYLE_CONFIG[style].isLightHud;
}

function buildFreeTileUrl(style: MapStyle, layer: LayerKind, z: number, x: number, y: number): string {
  switch (style) {
    case 'dark': {
      const service =
        layer === 'base' ? 'Canvas/World_Dark_Gray_Base' : 'Canvas/World_Dark_Gray_Reference';
      return `https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/${z}/${y}/${x}`;
    }
    case 'light': {
      const service =
        layer === 'base' ? 'Canvas/World_Light_Gray_Base' : 'Canvas/World_Light_Gray_Reference';
      return `https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/${z}/${y}/${x}`;
    }
    case 'korean': {
      return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    }
    case 'satellite': {
      const service =
        layer === 'base' ? 'World_Imagery' : 'Reference/World_Boundaries_and_Places';
      return `https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/${z}/${y}/${x}`;
    }
  }
}

function buildMapTilerUrl(
  style: MapStyle,
  z: number,
  x: number,
  y: number,
  apiKey: string
): string | null {
  const key = apiKey.trim();
  if (!key) return null;
  if (style === 'dark') {
    return `https://api.maptiler.com/maps/dataviz-dark/256/${z}/${x}/${y}@2x.png?key=${encodeURIComponent(key)}`;
  }
  if (style === 'light') {
    return `https://api.maptiler.com/maps/dataviz-light/256/${z}/${x}/${y}@2x.png?key=${encodeURIComponent(key)}`;
  }
  if (style === 'korean') {
    return `https://api.maptiler.com/maps/streets-v2/256/${z}/${x}/${y}@2x.png?key=${encodeURIComponent(key)}`;
  }
  return `https://api.maptiler.com/maps/hybrid/256/${z}/${x}/${y}@2x.jpg?key=${encodeURIComponent(key)}`;
}

export class MapTileManager {
  private cache = new Map<string, TileEntry>();
  private onTileLoadedCallback?: () => void;
  private pendingNotify = false;

  public setOnTileLoaded(cb: () => void) {
    this.onTileLoadedCallback = cb;
  }

  private scheduleNotify() {
    if (this.pendingNotify || !this.onTileLoadedCallback) return;
    this.pendingNotify = true;
    requestAnimationFrame(() => {
      this.pendingNotify = false;
      this.onTileLoadedCallback?.();
    });
  }

  private getKey(
    style: MapStyle,
    layer: LayerKind,
    z: number,
    x: number,
    y: number,
    keySig: string
  ): string {
    return `${style}/${keySig}/${layer}/${z}/${x}/${y}`;
  }

  private requestTile(
    style: MapStyle,
    layer: LayerKind,
    z: number,
    x: number,
    y: number,
    maptilerApiKey?: string
  ): TileEntry {
    const trimmedKey = maptilerApiKey?.trim() || '';
    const keySig = trimmedKey ? `mt-${trimmedKey.slice(0, 6)}` : 'free';
    const key = this.getKey(style, layer, z, x, y, keySig);
    const existing = this.cache.get(key);
    if (existing) return existing;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const entry: TileEntry = {
      img,
      status: 'loading',
    };

    const primaryUrl =
      layer === 'base' && trimmedKey
        ? buildMapTilerUrl(style, z, x, y, trimmedKey) ?? buildFreeTileUrl(style, layer, z, x, y)
        : buildFreeTileUrl(style, layer, z, x, y);

    const fallbackUrl = buildFreeTileUrl(style, layer, z, x, y);
    let triedFallback = primaryUrl === fallbackUrl;

    entry.promise = new Promise<void>((resolve) => {
      img.onload = () => {
        // Async decode off the main render frame prevents first-draw decode stutter!
        const finalize = () => {
          entry.status = 'loaded';
          this.scheduleNotify();
          resolve();
        };
        if (typeof img.decode === 'function') {
          img.decode().then(finalize).catch(finalize);
        } else {
          finalize();
        }
      };
      img.onerror = () => {
        if (!triedFallback) {
          triedFallback = true;
          img.src = fallbackUrl;
          return;
        }
        entry.status = 'error';
        resolve();
      };
    });

    img.src = primaryUrl;
    this.cache.set(key, entry);

    if (this.cache.size > 2200) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }

    return entry;
  }

  public getVisibleTiles(
    camera: CameraState,
    width: number,
    height: number,
    style: MapStyle
  ): {
    tileZ: number;
    tiles: Array<{ z: number; x: number; y: number; drawX: number; drawY: number; drawSize: number }>;
  } {
    const maxZ = STYLE_CONFIG[style].maxZoom;
    const tileZ = Math.max(1, Math.min(maxZ, Math.round(camera.zoom)));
    const scaleFactor = Math.pow(2, camera.zoom - tileZ);
    const drawSize = 256 * scaleFactor;

    const centerWorld = latLngToWorld(camera.lat, camera.lng, camera.zoom);
    const halfW = width / 2;
    const halfH = height / 2;

    const minWorldX = centerWorld.x - halfW;
    const maxWorldX = centerWorld.x + halfW;
    const minWorldY = centerWorld.y - halfH;
    const maxWorldY = centerWorld.y + halfH;

    const minTileX = Math.floor(minWorldX / drawSize) - 1;
    const maxTileX = Math.floor(maxWorldX / drawSize) + 1;
    const minTileY = Math.floor(minWorldY / drawSize) - 1;
    const maxTileY = Math.floor(maxWorldY / drawSize) + 1;

    const maxIndex = Math.pow(2, tileZ);
    const tiles: Array<{
      z: number;
      x: number;
      y: number;
      drawX: number;
      drawY: number;
      drawSize: number;
    }> = [];

    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty >= maxIndex) continue;
        const wrappedX = ((tx % maxIndex) + maxIndex) % maxIndex;
        const drawX = halfW + tx * drawSize - centerWorld.x;
        const drawY = halfH + ty * drawSize - centerWorld.y;
        tiles.push({
          z: tileZ,
          x: wrappedX,
          y: ty,
          drawX,
          drawY,
          drawSize,
        });
      }
    }

    return { tileZ, tiles };
  }

  public drawMap(
    ctx: CanvasRenderingContext2D,
    camera: CameraState,
    width: number,
    height: number,
    style: MapStyle,
    maptilerApiKey?: string
  ) {
    const cfg = STYLE_CONFIG[style];
    const hasCustomKey = Boolean(maptilerApiKey?.trim());
    const keySig = hasCustomKey ? `mt-${maptilerApiKey!.trim().slice(0, 6)}` : 'free';

    ctx.fillStyle = cfg.baseBg;
    ctx.fillRect(0, 0, width, height);

    const { tiles } = this.getVisibleTiles(camera, width, height, style);

    // 1. Base geography layer
    for (const t of tiles) {
      const entry = this.requestTile(style, 'base', t.z, t.x, t.y, maptilerApiKey);
      if (entry.status === 'loaded') {
        ctx.drawImage(entry.img, t.drawX, t.drawY, t.drawSize + 0.7, t.drawSize + 0.7);
      } else {
        this.drawParentFallback(
          ctx,
          style,
          'base',
          t.z,
          t.x,
          t.y,
          t.drawX,
          t.drawY,
          t.drawSize,
          keySig
        );
      }
    }

    if (cfg.darkTint && !hasCustomKey) {
      ctx.fillStyle = cfg.darkTint;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Subtle reference label overlay
    if (cfg.useRefLayer && !hasCustomKey) {
      ctx.save();
      ctx.globalAlpha = cfg.refAlpha;
      for (const t of tiles) {
        const refEntry = this.requestTile(style, 'ref', t.z, t.x, t.y);
        if (refEntry.status === 'loaded') {
          ctx.drawImage(refEntry.img, t.drawX, t.drawY, t.drawSize + 0.7, t.drawSize + 0.7);
        }
      }
      ctx.restore();
    }

    // Lightweight edge framing vignette
    const vignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.28,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.78
    );
    if (!cfg.isLightHud) {
      vignette.addColorStop(0, 'rgba(6, 10, 22, 0)');
      vignette.addColorStop(1, 'rgba(4, 7, 15, 0.42)');
    } else {
      vignette.addColorStop(0, 'rgba(255, 255, 255, 0)');
      vignette.addColorStop(1, 'rgba(15, 23, 42, 0.12)');
    }
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  private drawParentFallback(
    ctx: CanvasRenderingContext2D,
    style: MapStyle,
    layer: LayerKind,
    z: number,
    x: number,
    y: number,
    drawX: number,
    drawY: number,
    drawSize: number,
    keySig: string
  ) {
    for (let dz = 1; dz <= 4 && z - dz >= 1; dz++) {
      const factor = Math.pow(2, dz);
      const px = Math.floor(x / factor);
      const py = Math.floor(y / factor);
      const parent = this.cache.get(this.getKey(style, layer, z - dz, px, py, keySig));
      if (parent && parent.status === 'loaded' && parent.img.naturalWidth > 0) {
        const subW = parent.img.naturalWidth / factor;
        const subH = parent.img.naturalHeight / factor;
        const sx = (x - px * factor) * subW;
        const sy = (y - py * factor) * subH;
        ctx.drawImage(
          parent.img,
          sx,
          sy,
          subW,
          subH,
          drawX,
          drawY,
          drawSize + 0.7,
          drawSize + 0.7
        );
        return;
      }
    }
  }

  /**
   * Preloads all tiles AND parent-zoom fallback tiles along the full trajectory,
   * including async decode, so playback and video export never stall on tile pop-in.
   */
  public async preloadForCameras(
    cameras: CameraState[],
    width: number,
    height: number,
    style: MapStyle,
    maptilerApiKey?: string,
    onProgress?: (ratio: number) => void
  ): Promise<void> {
    const cfg = STYLE_CONFIG[style];
    const hasCustomKey = Boolean(maptilerApiKey?.trim());
    const layers: LayerKind[] = cfg.useRefLayer && !hasCustomKey ? ['base', 'ref'] : ['base'];
    const keySig = hasCustomKey ? `mt-${maptilerApiKey!.trim().slice(0, 6)}` : 'free';

    const needed = new Map<string, { layer: LayerKind; z: number; x: number; y: number }>();

    const register = (layer: LayerKind, z: number, x: number, y: number) => {
      const key = this.getKey(style, layer, z, x, y, keySig);
      if (!needed.has(key)) {
        needed.set(key, { layer, z, x, y });
      }
    };

    for (const cam of cameras) {
      const { tiles } = this.getVisibleTiles(cam, width, height, style);
      for (const t of tiles) {
        for (const layer of layers) {
          register(layer, t.z, t.x, t.y);
          // Also warm parent base tile so zoom transitions are always seamless
          if (layer === 'base' && t.z > 2) {
            register('base', t.z - 1, Math.floor(t.x / 2), Math.floor(t.y / 2));
          }
        }
      }
    }

    const allList = Array.from(needed.values());
    if (allList.length === 0) {
      onProgress?.(1);
      return;
    }

    let done = 0;
    const concurrency = 16;
    let cursor = 0;

    const worker = async () => {
      while (cursor < allList.length) {
        const idx = cursor++;
        const item = allList[idx];
        const entry = this.requestTile(
          style,
          item.layer,
          item.z,
          item.x,
          item.y,
          item.layer === 'base' ? maptilerApiKey : undefined
        );
        if (entry.status === 'loading' && entry.promise) {
          await Promise.race([
            entry.promise,
            new Promise<void>((r) => setTimeout(r, 4000)),
          ]);
        }
        done++;
        onProgress?.(done / allList.length);
      }
    };

    const workers: Promise<void>[] = [];
    for (let i = 0; i < Math.min(concurrency, allList.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
  }
}
