import * as THREE from 'three';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import {
  backgroundGlbQueue,
  completeAssetTask,
  createConfiguredGltfLoader,
  loadGltfWithRetry,
  registerAssetTask,
  waitForInitialWorldReady,
  yieldFrames,
} from './assetQueue';

export type TreeKind = 'conifer' | 'broadleaf';

export interface TreePart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  isFoliage: boolean;
}

export interface TreePrototype {
  id: string;
  kind: TreeKind;
  parts: TreePart[];
}

export interface TreePrototypeLibrary {
  conifers: TreePrototype[];
  broadleafs: TreePrototype[];
  dispose: () => void;
}

interface SpecularGlossinessDef {
  diffuseFactor?: number[];
  diffuseTexture?: { index: number; texCoord?: number };
  glossinessFactor?: number;
}

/**
 * Lightweight GLTFLoader plugin for legacy KHR_materials_pbrSpecularGlossiness
 * assets (such as fur_tree.glb and tree_animate.glb) so diffuse textures and
 * glossiness map cleanly onto MeshStandardMaterial in Three.js 0.187+.
 */
export function createSpecGlossPlugin(parser: GLTFParser) {
  return {
    name: 'KHR_materials_pbrSpecularGlossiness',
    getMaterialType(materialIndex: number) {
      const json = parser.json as { materials?: Array<{ extensions?: Record<string, unknown> }> };
      const matDef = json.materials?.[materialIndex];
      if (matDef?.extensions?.KHR_materials_pbrSpecularGlossiness) {
        return THREE.MeshStandardMaterial;
      }
      return null;
    },
    extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>) {
      const json = parser.json as { materials?: Array<{ extensions?: Record<string, unknown> }> };
      const matDef = json.materials?.[materialIndex];
      const sg = matDef?.extensions?.KHR_materials_pbrSpecularGlossiness as
        | SpecularGlossinessDef
        | undefined;
      if (!sg) return Promise.resolve();

      const pending: Promise<unknown>[] = [];
      if (Array.isArray(sg.diffuseFactor)) {
        const [r, g, b] = sg.diffuseFactor;
        materialParams.color = new THREE.Color(r ?? 1, g ?? 1, b ?? 1);
      }
      const gloss = typeof sg.glossinessFactor === 'number' ? sg.glossinessFactor : 0.35;
      materialParams.roughness = THREE.MathUtils.clamp(1.0 - gloss * 0.65, 0.35, 0.96);
      materialParams.metalness = 0.0;

      if (sg.diffuseTexture) {
        pending.push(
          parser.assignTexture(
            materialParams,
            'map',
            sg.diffuseTexture,
            THREE.SRGBColorSpace,
          ),
        );
      }
      return Promise.all(pending).then(() => undefined);
    },
  };
}

function isFoliageMaterial(mat: THREE.Material, meshName: string): boolean {
  const name = `${mat.name} ${meshName}`.toLowerCase();
  if (
    name.includes('leaf') ||
    name.includes('foliage') ||
    name.includes('branch') ||
    name.includes('needle') ||
    name.includes('crown')
  ) {
    return true;
  }
  if (mat instanceof THREE.MeshStandardMaterial) {
    return mat.alphaTest > 0 || mat.transparent;
  }
  return false;
}

function normalizeMaterial(
  srcMat: THREE.Material,
  isFoliage: boolean,
  maxAnisotropy: number,
  attachWind?: (mat: THREE.MeshStandardMaterial, swayScale: number) => void,
): THREE.MeshStandardMaterial {
  const std =
    srcMat instanceof THREE.MeshStandardMaterial
      ? srcMat.clone()
      : new THREE.MeshStandardMaterial({ color: 0xffffff });

  std.metalness = 0.0;
  std.roughness = isFoliage ? Math.max(std.roughness, 0.78) : Math.max(std.roughness, 0.88);
  std.color.setHex(0xffffff);

  if (std.map) {
    std.map.colorSpace = THREE.SRGBColorSpace;
    std.map.anisotropy = Math.min(8, maxAnisotropy);
    std.map.needsUpdate = true;
  }

  if (isFoliage) {
    std.side = THREE.DoubleSide;
    std.transparent = false;
    std.alphaTest = std.alphaTest > 0.05 ? Math.min(std.alphaTest, 0.38) : 0.32;
    std.depthWrite = true;
    std.needsUpdate = true;
    if (attachWind) {
      attachWind(std, 0.15);
    }
  } else {
    std.side = THREE.FrontSide;
    std.transparent = false;
    std.alphaTest = 0;
  }

  return std;
}

interface MeshEntry {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

function collectMeshes(root: THREE.Object3D): MeshEntry[] {
  const entries: MeshEntry[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat) {
        entries.push({ mesh: obj, geometry: obj.geometry, material: mat });
      }
    }
  });
  return entries;
}

function buildPrototypeFromEntries(
  id: string,
  kind: TreeKind,
  entries: MeshEntry[],
  targetHeight: number,
  maxWidth: number,
  maxAnisotropy: number,
  attachWind?: (mat: THREE.MeshStandardMaterial, swayScale: number) => void,
): TreePrototype | null {
  if (entries.length === 0) return null;

  const bounds = new THREE.Box3();
  const tempBox = new THREE.Box3();
  for (const e of entries) {
    e.mesh.updateWorldMatrix(true, false);
    e.geometry.computeBoundingBox();
    if (e.geometry.boundingBox) {
      tempBox.copy(e.geometry.boundingBox).applyMatrix4(e.mesh.matrixWorld);
      bounds.union(tempBox);
    }
  }

  if (bounds.isEmpty()) return null;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);

  const height = Math.max(size.y, 0.001);
  const horizMax = Math.max(size.x, size.z, 0.001);
  let scale = targetHeight / height;
  if (horizMax * scale > maxWidth) {
    scale = maxWidth / horizMax;
  }

  const normMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(-center.x * scale, -bounds.min.y * scale, -center.z * scale),
    new THREE.Quaternion(),
    new THREE.Vector3(scale, scale, scale),
  );

  const parts: TreePart[] = [];
  const bakedMatrix = new THREE.Matrix4();

  for (const e of entries) {
    const geo = e.geometry.clone();
    // Strip morph targets so InstancedMesh renders without morph overhead
    geo.morphAttributes = {};
    bakedMatrix.multiplyMatrices(normMatrix, e.mesh.matrixWorld);
    geo.applyMatrix4(bakedMatrix);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const foliage = isFoliageMaterial(e.material, e.mesh.name);
    const mat = normalizeMaterial(e.material, foliage, maxAnisotropy, attachWind);
    parts.push({ geometry: geo, material: mat, isFoliage: foliage });
  }

  return { id, kind, parts };
}

function splitMaplePrototypes(
  scene: THREE.Object3D,
  maxAnisotropy: number,
  attachWind?: (mat: THREE.MeshStandardMaterial, swayScale: number) => void,
): TreePrototype[] {
  scene.updateMatrixWorld(true);
  const pairs: [string, string][] = [
    ['structure_2', 'foliage_3'],
    ['structure.001_4', 'foliage.001_5'],
    ['structure.002_6', 'foliage.002_7'],
  ];

  const protos: TreePrototype[] = [];
  pairs.forEach(([trunkName, foliageName], idx) => {
    const trunkObj = scene.getObjectByName(trunkName);
    const foliageObj = scene.getObjectByName(foliageName);
    const entries: MeshEntry[] = [];
    if (trunkObj) entries.push(...collectMeshes(trunkObj));
    if (foliageObj) entries.push(...collectMeshes(foliageObj));
    const proto = buildPrototypeFromEntries(
      `maple-${idx}`,
      'broadleaf',
      entries,
      7.4,
      9.2,
      maxAnisotropy,
      attachWind,
    );
    if (proto) protos.push(proto);
  });

  if (protos.length === 0) {
    const fallback = buildPrototypeFromEntries(
      'maple-all',
      'broadleaf',
      collectMeshes(scene),
      7.4,
      9.2,
      maxAnisotropy,
      attachWind,
    );
    if (fallback) protos.push(fallback);
  }

  return protos;
}

export async function loadTreePrototypes(
  maxAnisotropy: number,
  attachWind?: (mat: THREE.MeshStandardMaterial, swayScale: number) => void,
  onConifersReady?: (conifers: TreePrototype[]) => void | Promise<void>,
): Promise<TreePrototypeLibrary> {
  registerAssetTask('tree-fur', 'Loading pine forest trees...');
  registerAssetTask('tree-animate', 'Loading animated trees...');
  registerAssetTask('tree-beech', 'Loading beech trees...');
  registerAssetTask('tree-maple', 'Loading maple trees...');

  await waitForInitialWorldReady();

  const loader = createConfiguredGltfLoader();
  loader.register((parser) => createSpecGlossPlugin(parser));

  const conifers: TreePrototype[] = [];
  const broadleafs: TreePrototype[] = [];

  await backgroundGlbQueue.enqueue(async () => {
    try {
      const furGltf = await loadGltfWithRetry(loader, '/trees/fur_tree.glb');
      furGltf.scene.updateMatrixWorld(true);
      const furProto = buildPrototypeFromEntries(
        'fur-tree',
        'conifer',
        collectMeshes(furGltf.scene),
        8.8,
        6.4,
        maxAnisotropy,
        attachWind,
      );
      if (furProto) conifers.push(furProto);
      if (onConifersReady) {
        await onConifersReady(conifers);
      }
    } catch (err) {
      console.warn('Failed to load fur_tree.glb:', err);
    } finally {
      completeAssetTask('tree-fur', 'Pine trees ready');
    }
    await yieldFrames(1);
  });

  await Promise.all([
    backgroundGlbQueue.enqueue(async () => {
      try {
        const animGltf = await loadGltfWithRetry(loader, '/trees/tree_animate.glb');
        animGltf.scene.updateMatrixWorld(true);
        const animProto = buildPrototypeFromEntries(
          'tree-animate',
          'broadleaf',
          collectMeshes(animGltf.scene),
          7.2,
          10.0,
          maxAnisotropy,
          attachWind,
        );
        if (animProto) broadleafs.push(animProto);
      } catch (err) {
        console.warn('Failed to load tree_animate.glb:', err);
      } finally {
        completeAssetTask('tree-animate', 'Animated trees ready');
      }
      await yieldFrames(1);
    }),
    backgroundGlbQueue.enqueue(async () => {
      try {
        const beechGltf = await loadGltfWithRetry(loader, '/trees/realistic_tree_models_for_games.glb');
        beechGltf.scene.updateMatrixWorld(true);
        const beechProto = buildPrototypeFromEntries(
          'euro-beech',
          'broadleaf',
          collectMeshes(beechGltf.scene),
          8.0,
          9.2,
          maxAnisotropy,
          attachWind,
        );
        if (beechProto) broadleafs.push(beechProto);
      } catch (err) {
        console.warn('Failed to load realistic_tree_models_for_games.glb:', err);
      } finally {
        completeAssetTask('tree-beech', 'Beech trees ready');
      }
      await yieldFrames(1);
    }),
    backgroundGlbQueue.enqueue(async () => {
      try {
        const mapleGltf = await loadGltfWithRetry(loader, '/trees/maple_trees.glb');
        broadleafs.push(...splitMaplePrototypes(mapleGltf.scene, maxAnisotropy, attachWind));
      } catch (err) {
        console.warn('Failed to load maple_trees.glb:', err);
      } finally {
        completeAssetTask('tree-maple', 'Maple trees ready');
      }
      await yieldFrames(1);
    }),
  ]);

  const dispose = () => {
    const seenMats = new Set<THREE.Material>();
    const seenTex = new Set<THREE.Texture>();
    for (const proto of [...conifers, ...broadleafs]) {
      for (const part of proto.parts) {
        part.geometry.dispose();
        if (!seenMats.has(part.material)) {
          seenMats.add(part.material);
          if (part.material.map && !seenTex.has(part.material.map)) {
            seenTex.add(part.material.map);
            part.material.map.dispose();
          }
          if (part.material.normalMap && !seenTex.has(part.material.normalMap)) {
            seenTex.add(part.material.normalMap);
            part.material.normalMap.dispose();
          }
          part.material.dispose();
        }
      }
    }
  };

  return { conifers, broadleafs, dispose };
}
