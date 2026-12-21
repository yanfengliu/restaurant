// Generated from Simu/runtime/render.ts. Edit the source in Simu.
// MIT (c) 2026 Yanfeng Liu. Source SHA-256 34c90f5bf0f69eadc8d1e022ec94f9d8f6e533f799e8b8e63af4b522506440b8
// Three.js stays with the host. These structural types work with different
// releases and with a borrowed renderer, with no runtime import or DOM read.
interface Stage {
  setPixelRatio(ratio: number): void;
  toneMapping: number;
  toneMappingExposure: number;
  outputColorSpace: string;
  shadowMap: { enabled: boolean; type: number; autoUpdate: boolean };
}

export interface StageProfile {
  readonly pixelRatio: number;
  readonly pixelRatioCap: number;
  readonly toneMapping: number;
  readonly exposure: number;
  readonly colorSpace?: string;
  readonly shadowType: number;
  readonly shadowAutoUpdate?: boolean;
}

/** Configure a newly created stage. The host owns its context and disposal. */
export function configureStage(stage: Stage, profile: StageProfile): void {
  const { pixelRatio, pixelRatioCap, exposure } = profile;
  if (!(pixelRatioCap > 0 && Number.isFinite(pixelRatioCap) && exposure >= 0 && Number.isFinite(exposure)))
    throw new RangeError('Invalid stage resolution or exposure');
  const ratio = pixelRatio > 0 && Number.isFinite(pixelRatio) ? pixelRatio : 1;
  stage.setPixelRatio(Math.min(ratio, pixelRatioCap));
  if (profile.colorSpace !== undefined) stage.outputColorSpace = profile.colorSpace;
  stage.toneMapping = profile.toneMapping;
  stage.toneMappingExposure = exposure;
  stage.shadowMap.enabled = true;
  stage.shadowMap.type = profile.shadowType;
  if (profile.shadowAutoUpdate !== undefined) stage.shadowMap.autoUpdate = profile.shadowAutoUpdate;
}

interface CanvasRenderer {
  setSize(width: number, height: number, updateStyle?: boolean): void;
}
interface Perspective {
  aspect: number;
  updateProjectionMatrix(): void;
}

/** Measure in CSS pixels. The renderer applies the device ratio exactly once. */
export function resizeViewport(
  renderer: CanvasRenderer,
  container: { readonly clientWidth: number; readonly clientHeight: number },
  updateStyle: boolean,
  camera?: Perspective,
): { width: number; height: number; aspect: number } {
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);
  const aspect = width / height;
  if (camera) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  renderer.setSize(width, height, updateStyle);
  return { width, height, aspect };
}

interface Point { x: number; y: number }
interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A CSS client point to normalized device coordinates. Leave depth and
 * off-canvas drags intact. Callers own any bounds or occlusion policy. */
export function pointerNdc<T extends Point>(out: T, rect: Rect, x: number, y: number): T {
  if (!(rect.width > 0 && rect.height > 0)) throw new RangeError('Empty picking viewport');
  out.x = (x - rect.left) / rect.width * 2 - 1;
  out.y = 1 - (y - rect.top) / rect.height * 2;
  return out;
}

export function clientPoint(point: Readonly<Point>, rect: Rect): Point {
  return {
    x: (point.x + 1) / 2 * rect.width + rect.left,
    y: (1 - point.y) / 2 * rect.height + rect.top,
  };
}

interface SceneNode { readonly visible: boolean; readonly parent: SceneNode | null }

/** A hidden ancestor also removes its descendants from occlusion and picking. */
export function visibleInScene(node: SceneNode): boolean {
  for (let at: SceneNode | null = node; at; at = at.parent) if (!at.visible) return false;
  return true;
}
