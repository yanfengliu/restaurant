import * as THREE from 'three';
import { clientPoint, configureStage, pointerNdc, resizeViewport } from './simu/render.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { brush, swatch, parquet, oak, porcelain, masonry, contactField } from './finishes.js';
import { neighborhood } from './neighborhood.js';
import { avenue } from './avenue.js';
import { contactLight } from './contactLight.js';
import { portraits } from './portraits.js';
import { focus } from './attention.js';
import { traffic } from './traffic.js';
import { receiving } from './receiving.js';
import { serviceCamera } from './serviceCamera.js';
import { ceiling } from './ceiling.js';
import { botany } from './botany.js';
import { architecture, cutWall, elevations, fixtures, sunlightShell } from './architecture.js';
import { daylight } from './daylight.js';
import { roomLight } from './roomLight.js';
import { workshop } from './workshop.js';
import { moveMenu } from './menu.js';
import { forkName, moveFork } from './cutlery.js';
import { diningRoom } from './dining.js';
import { fixtures as createFittings } from './fixtures.js';
import { createRinse } from './rinse.js';
import { basin, cabinetSlots, hoodLift, kitchen, openRange, pass, rackPose, rackSlots } from './kitchen.js';
import { createCuisine, warmPatty, warmBurger } from './cuisine.js';
import { createHearth, createUtensils, ambientContacts } from './serviceProps.js';
import { chairInset, sampleRoute, sampleStride, passOnRight, separateWalkers, servicePlan, choreograph, placeSetting, placeSandwich, mealCycle } from './serviceMotion.js';
import { staticGeometry, solidProp } from './staticGeometry.js';
import { WASH_SECONDS, availableMenu, expectedGuest, serviceFront } from './engine.js';
import { createFryer, FRYER } from './fryer.js';
import { createCharacter, appearanceKey, updateCharacter, updateCharacterPlacement, characterBounds } from './characters.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const cellKey = (x, z) => `${x},${z}`;
const angle = value => (Number(value) || 0) * Math.PI / 180;
const floorColors = { peach: '#e3a17c', wood: '#c09568', tile: '#e5dfca', tiles: '#e5dfca', kitchen: '#e5dfca', stone: '#929b99', checker: '#ede5cd', carpet: '#ad5952', concrete: '#a8aaa2', dark: '#605445', white: '#ede9d9' };
const architectural = type => ['wall','window','door'].includes(type);
const modelTypes=new Set('table chair stove oven fridge counter prep cuttingboard shelf bigshelf sink dishwasher fryer coffee bar toilet plant flowerbox wall door window divider bin lamp painting clock'.split(' '));
const ingredientTypes=new Set('potato flour tomato coffee avocado steak chicken rice mushroom'.split(' '));
const wareTypes=new Set('plate stemglass pan bowl cup glass'.split(' '));
const dishTypes=new Set('burger salad pasta steak risotto chef-special fries'.split(' '));

/** A self-contained, procedural restaurant world. Coordinates identify one-unit cells. */
export function createScene(container, callbacks = {}, lightProfile = 'lunch') {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cee2d7');
  scene.fog = new THREE.Fog('#c3d8cd', 52, 82);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  configureStage(renderer, {
    pixelRatio: window.devicePixelRatio, pixelRatioCap: 2, shadowType: THREE.PCFShadowMap,
    colorSpace: THREE.SRGBColorSpace, toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.07,
  });
  renderer.domElement.className = 'restaurant-canvas';
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Interactive restaurant. Click a tile to build. Drag with the right mouse button to rotate and use the wheel to zoom.');
  container.appendChild(renderer.domElement);

  const desk = new THREE.OrthographicCamera(-20, 20, 15, -15, 0.1, 160);
  const indirect = contactLight(renderer);
  const director = serviceCamera(callbacks.onServiceView);
  let camera = desk;
  const home = { azimuth: -0.601, pitch: 0.528, zoom: 2.05, height: 1.14 };
  const target = new THREE.Vector3(12, home.height, 11.5);
  let azimuth = home.azimuth, elevation = home.pitch, zoomLevel = home.zoom, view = 'isometric', wallMode = 'cutaway';
  let following = null, autoFrame = true;
  let width = 1, height = 1, disposed = false, needsRender = true, game = null, tool = null, rotation = 0;
  let hover = null, ghost = null, ghostType = null, floorSignature = '', landSignature = '';
  let hoveredId = null;
  const faces = portraits(callbacks.createPortraitWorker, () => { needsRender = true; });
  const lights = roomLight(lightProfile);
  const batches = staticGeometry(scene, lights.layer);
  let furnishingsDirty = true, wallsDirty = true, suppliesDirty = true, appliancesDirty = true;
  const materials = new Map(), geometries = new Set(), textures = new Set(), characters = new Set();
  const modelBaseHeights = new Map();
  const thumbnailCache=new Map();let thumbnailTarget=null;
  const openings = fixtures(batches);
  const machines = [];
  let syncHoods, syncGauges;
  const objects = new Map(), people = new Map(), floorMeshes = new Map(), tableProps = new Map(), stockProps=new Map(), wareProps=new Map();
  const objectLayer = new THREE.Group(), floorLayer = new THREE.Group(), peopleLayer = new THREE.Group(), propsLayer = new THREE.Group();
  // Floor and object layers remain the authoritative picking and preview sources.
  scene.add(peopleLayer, propsLayer);
  const strokeLayer = new THREE.Group(); scene.add(strokeLayer); strokeLayer.visible = false;
  let strokeSignature = '';
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.036), hitPoint = new THREE.Vector3();

  function material(color, extra = {}) {
    const key = `${color}:${JSON.stringify(extra)}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...extra }));
    return materials.get(key);
  }
  const palette = {
    cream: material('#f4e2be'), trim: material('#42534a'), wood: material('#aa653a'), lightwood: material('#cf9356'), darkwood: material('#633a29'),
    red: material('#bd4731'), steel: material('#d8e0df', { roughness: 0.29, metalness: 0.63 }), steelDark: material('#778680', { roughness: 0.34, metalness: 0.51 }),
    black: material('#263238'), white: material('#fff7e2'), glass: material('#a6dad9', { transparent: true, opacity: 0.27, roughness: 0.105, depthWrite: false, envMapIntensity: 1.45 }),
    leaf: material('#34755a'), leafLight: material('#88b450'), soil: material('#563723'), brass: material('#ffbb5c', { roughness: 0.24, metalness: 0.67 }),
    enamel: material('#286459'), deep: material('#123e3d'), sage: material('#599982'),
    brickDark: material('#904332'), masonryTrim: material('#49372f'), rust: material('#c66745'),
    bulb: material('#fff4d7', { emissive: '#ffc35d', emissiveIntensity: 1.3 }),
  };

  function painted(name, size, draw, finish = {}, height = size) {
    // Keep the grain passes on the CPU. A synchronous GPU readback here
    // can stall the first frame while the driver compiles scene materials.
    const readback = name === 'marina' || name === 'plaster' || name === 'lettering';
    const map = new THREE.CanvasTexture(swatch(size, draw, height, readback));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    textures.add(map);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.78, ...finish });
    materials.set(name, mat);
    return mat;
  }
  const occlusion = new THREE.CanvasTexture(swatch(1024, () => {}));
  occlusion.channel = 1;
  textures.add(occlusion);
  palette.brick = painted('masonry', 512, masonry, {}, 1024);
  palette.oak = painted('oak', 512, oak, { roughness: 0.51 });
  const peachMaterial = painted('parquet', 1024, parquet, { roughness: 0.59 });
  const kitchenMaterial = painted('porcelain', 512, porcelain, { roughness: 0.52 });
  function floorFinish(source) {
    const key = 'floor-' + source.id;
    if (!materials.has(key)) {
      const mat = source.clone();
      mat.aoMap = occlusion;
      materials.set(key, mat);
    }
    return materials.get(key);
  }
  function addMesh(parent, geometry, mat, x = 0, y = 0, z = 0) {
    geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function box(parent, w, h, d, mat, x = 0, y = h / 2, z = 0) { return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z); }
  function softBox(parent, w, h, d, radius, mat, x = 0, y = h / 2, z = 0) {
    return addMesh(parent, new RoundedBoxGeometry(w, h, d, 1, radius), mat, x, y, z);
  }
  function cyl(parent, radius, h, mat, x = 0, y = h / 2, z = 0, vertices = 12, top = radius) { return addMesh(parent, new THREE.CylinderGeometry(top, radius, h, vertices), mat, x, y, z); }
  function sphere(parent, radius, mat, x, y, z, detail = 0) { return addMesh(parent, new THREE.IcosahedronGeometry(radius, detail), mat, x, y, z); }
  const craft = workshop(addMesh);
  const tools = { material, painted, palette, box, softBox, cyl, addMesh, craft };
  const dining = diningRoom(tools);
  const fittings = createFittings(tools);
  const line = kitchen(tools);
  const fryer = createFryer(tools);
  const fabric = architecture(tools);
  const shade = material('#000000', { colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const garden = botany(tools);
  function plate(group, x = 0, y = 0.84, z = 0, food = true) {
    cyl(group, 0.18, 0.025, palette.white, x, y, z, 20);
    if (food) {
      cyl(group, 0.125, 0.032, material('#e5af54'), x, y + 0.025, z, 12);
      for (let i = 0; i < 4; i++) sphere(group, 0.028, material(i % 2 ? '#70944c' : '#b54f35'), x + Math.cos(i * 1.9) * 0.08, y + 0.05, z + Math.sin(i * 1.9) * 0.08);
    }
  }
  const { ingredientModel, wareModel, burgerParts, burgerFinish, fryPieces, panFood, morsel } = createCuisine({ addMesh, material });
  function dishModel(id){return wareModel(['pasta','risotto'].includes(id)?'bowl':'plate',{recipeId:id});}
  function cabinet(group, top = 0.87, depth = 0.8) {
    box(group, 0.83, top - 0.12, depth, palette.steel, 0, top / 2, 0);
    box(group, 0.89, 0.07, depth + 0.05, palette.steel, 0, top, 0);
    for (const x of [-0.21, 0.21]) {
      box(group, 0.38, top - 0.23, 0.025, palette.steelDark, x, top / 2, depth / 2 + 0.016);
      box(group, 0.1, 0.025, 0.045, palette.black, x, top - 0.18, depth / 2 + 0.04);
    }
    for (const x of [-0.33, 0.33]) for (const z of [-0.3, 0.3]) box(group, 0.07, 0.12, 0.07, palette.black, x, 0.06, z);
  }
  function model(type, color, connections = [], seed = 0, seats, elevation, island = false) {
    const g = new THREE.Group();
    switch (type) {
      case 'table': dining.table(g, color, seed, seats); break;
      case 'chair': {
        const seat = new THREE.Group();
        seat.position.z = chairInset;
        g.add(seat); dining.chair(seat, color);
        break;
      }
      case 'stove': case 'oven':
        line.range(g, color && material(color, { roughness: 0.29 }), island); break;
      case 'fridge': line.cooler(g, color && material(color, { roughness: 0.29 })); break;
      case 'counter': line.counter(g, color && material(color, { roughness: 0.29 })); break;
      case 'prep': line.prep(g, color && material(color, { roughness: 0.29 })); break;
      case 'cuttingboard': line.board(g, true); break;
      case 'shelf': case 'bigshelf':
        line.shelf(g, type === 'bigshelf', color && material(color, { roughness: 0.29 })); break;
      case 'sink': line.sink(g, color && material(color, { roughness: 0.29 })); break;
      case 'dishwasher': line.washer(g); break;
      case 'fryer': {
        fryer.body(g);
        const basket = fryer.basket(new THREE.Group());
        basket.name = 'fry-basket';
        g.add(basket);
        break;
      }
      case 'coffee':
        cabinet(g); box(g, 0.66, 0.4, 0.44, palette.red, 0, 1.12, -0.1); box(g, 0.59, 0.14, 0.15, palette.steel, 0, 1.17, 0.16); box(g, 0.6, 0.035, 0.3, palette.black, 0, 0.97, 0.13);
        for (const x of [-0.16, 0.16]) { cyl(g, 0.045, 0.09, palette.black, x, 1.08, 0.18, 8); cyl(g, 0.065, 0.1, palette.white, x, 1.02, 0.18, 10); } break;
      case 'bar':
        box(g, 0.91, 1.01, 0.66, palette.darkwood, 0, 0.505, 0); box(g, 0.99, 0.1, 0.9, palette.lightwood, 0, 1.06, 0);
        for (const x of [-0.35, -0.12, 0.12, 0.35]) box(g, 0.018, 0.85, 0.025, palette.wood, x, 0.52, 0.35);
        cyl(g, 0.055, 0.18, palette.glass, 0.2, 1.19, 0.1, 10); break;
      case 'toilet': fittings.toilet(g); break;
      case 'plant': garden.plant(g, seed); break;
      case 'flowerbox': garden.flowerbox(g, seed); break;
      case 'wall': case 'window': case 'door': fabric.wall(g, type, connections, elevation); break;
      case 'divider':
        box(g, 0.94, 0.85, 0.14, palette.wood, 0, 0.45, 0); box(g, 1, 0.065, 0.21, palette.lightwood, 0, 0.91, 0);
        for (const x of [-0.4, 0.4]) box(g, 0.11, 0.94, 0.19, palette.darkwood, x, 0.5, 0); break;
      case 'bin': line.bin(g, color && material(color, { roughness: 0.29 })); break;
      case 'lamp': fittings.lamp(g); break;
      case 'painting': fabric.painting(g); break;
      case 'clock': fabric.timepiece(g); break;
      default: cabinet(g);
    }
    if(!modelBaseHeights.has(type))modelBaseHeights.set(type,new THREE.Box3().setFromObject(g).min.y);
    return g;
  }

  const releaseSky = daylight(scene, renderer, lightProfile);

  neighborhood(tools, garden, batches.replace);
  const blocks = avenue(scene, tools);
  const street = traffic(tools, batches);
  const delivery = receiving(scene, { ...tools, ingredientModel }, batches, lights, groundAt);
  // All people use the same skin and morph channels in the sun shadow.
  const skinDepth = new THREE.MeshDepthMaterial();
  delivery.actor.userData.mesh.customDepthMaterial = skinDepth;
  faces.prepare(delivery.actor);
  const roof = ceiling({ ...tools, clearChildren }, batches);
  let resetPorter = true, visit, roofDirty = true;
  let property;
  const ownership = new THREE.Group();
  const cursor = box(scene, 1.01, 0.025, 1.01, material('#d4c47f', { transparent:true, opacity:0.42, depthWrite:false }), 0,0.055,0); cursor.visible = false;
  const hoverOutline = new THREE.Box3Helper(new THREE.Box3(), '#ffedb0');
  hoverOutline.material.depthTest = false; hoverOutline.material.transparent = true; hoverOutline.material.opacity = 0.9; hoverOutline.visible = false; scene.add(hoverOutline);

  function syncLand() {
    if (!game?.land) return;
    const l = game.land, signature = [l.minX,l.maxX,l.minZ,l.maxZ].join(',');
    if (signature === landSignature) return; landSignature = signature;
    clearChildren(ownership);
    const minX=l.minX, maxX=l.maxX+1, minZ=l.minZ, maxZ=l.maxZ+1;
    const mat=material('#d0c895', { transparent:true, opacity:0.7 });
    for(let x=minX;x<maxX;x++) { box(ownership,0.58,0.025,0.025,mat,x+0.5,0.06,minZ); box(ownership,0.58,0.025,0.025,mat,x+0.5,0.06,maxZ); }
    for(let z=minZ;z<maxZ;z++) { box(ownership,0.025,0.025,0.58,mat,minX,0.06,z+0.5); box(ownership,0.025,0.025,0.58,mat,maxX,0.06,z+0.5); }
    property = batches.replace('lot', [ownership]);
    property.visible = Boolean(tool);
  }
  function clearChildren(group) {
    const owned = new Set();
    group.traverse(node => {
      if (node.userData.disposeCharacter) {
        // Service props belong to the scene and are rebuilt/reparented by the
        // supply sync after an actor is replaced or removed.
        for(const ware of [...node.userData.carried.children])node.userData.carried.remove(ware);
        faces.release(node);
        node.traverse(part => { if (part.geometry && !geometries.has(part.geometry)) owned.add(part.geometry); });
        node.userData.disposeCharacter(); characters.delete(node);
      }
    });
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse(node => { if (node.geometry && !owned.has(node.geometry)) { node.geometry.dispose(); geometries.delete(node.geometry); } });
    }
  }
  function tileMaterial(tile,mode=view) {
    if (mode === 'hygiene') return material(Number(game?.stats?.cleanliness ?? 100) > 60 ? '#a4be8d' : '#c79377');
    if (mode === 'decor') return material(((tile.x * 7 + tile.z * 3) % 5) ? '#b6c694' : '#d0cc9e');
    if(tile.style==='peach')return peachMaterial;
    if(tile.style==='kitchen')return kitchenMaterial;
    const base = floorColors[tile.style] || floorColors.wood;
    const col = new THREE.Color(base); const variance = ((tile.x * 13 + tile.z * 19) % 7 - 3) * 0.008;
    if (['checker','tile','tiles','kitchen'].includes(tile.style) && (tile.x + tile.z) % 2) col.multiplyScalar(tile.style === 'checker' ? 0.49 : 0.92); else col.offsetHSL(0,0,variance);
    return material(`#${col.getHexString()}`);
  }
  function floorTile(tile, structure = new Set(), mode = view, inRoom = false, edge = false) {
    const group=new THREE.Group();group.position.set(tile.x+0.5,0,tile.z+0.5);group.userData={tile:{x:tile.x,z:tile.z}};
    // Most wall tiles already include flooring in old saves. Stop at the
    // external face of the plinth instead of exposing half a tile of parquet.
    const margin = (x, z) => structure.has(cellKey(x, z)) ? 0.5
      : edge && surfaceHeight(x, z) < 0.1 ? -0.364 : 0;
    const west = margin(tile.x - 1, tile.z), east = margin(tile.x + 1, tile.z);
    const north = margin(tile.x, tile.z - 1), south = margin(tile.x, tile.z + 1);
    const source = tileMaterial(tile, mode);
    const base = box(group, 1 + west + east, 0.09, 1 + north + south, inRoom ? floorFinish(source) : source, (east - west) / 2, 0.055, (south - north) / 2);
    base.castShadow = false;
    const { position, uv } = base.geometry.attributes;
    const uv1 = new THREE.BufferAttribute(new Float32Array(uv.count * 2), 2);
    for (let i = 0; i < uv.count; i++) {
      const x = position.getX(i) + base.position.x + group.position.x;
      const z = position.getZ(i) + base.position.z + group.position.z;
      const scale = source === peachMaterial ? 4 : 1.6;
      uv.setXY(i, x / scale, z / scale);
      uv1.setXY(i, x / 24, 1 - z / 24);
    }
    base.geometry.setAttribute('uv1', uv1);
    if(!edge&&(tile.style==='wood'||!tile.style)&&mode!=='decor'&&mode!=='hygiene'){
      const seam=material('#9b7957',{transparent:true,opacity:0.38});
      for(const x of [-0.25,0.25])box(group,0.009,0.003,0.995,seam,x,0.101,0);
      box(group,0.495,0.003,0.009,seam,-0.25,0.102,(tile.x+tile.z)%2?0.2:-0.22);
    }
    return group;
  }
  const floorGrid = new Uint8Array(24 * 24);
  function syncFloors() {
    const tiles=game?.floors || [];
    const structure=new Set((game?.objects||[]).filter(data=>architectural(data.type)).map(data=>cellKey(data.x,data.z)));
    const rim = new Set(game.objects.filter(d => d.type === 'window' || d.type === 'wall').map(d => cellKey(d.x, d.z)));
    const signature = `${view}:${view === 'hygiene' && game?.stats?.cleanliness > 60}:${tiles.map(t=>`${t.x},${t.z},${t.style}`).join(';')}:${[...structure].join(';')}:${[...rim].join(';')}`;
    if(signature===floorSignature) return; floorSignature=signature;
    clearChildren(floorLayer); floorMeshes.clear(); floorGrid.fill(0);
    // Only extend under bare walls. Overlapping floor tiles flicker at shallow angles.
    for (const tile of tiles) {
      structure.delete(cellKey(tile.x, tile.z));
      floorGrid[24 * tile.z + tile.x] = 1;
    }
    for(const tile of tiles) {
      const group = floorTile(tile, structure, view, true, rim.has(cellKey(tile.x, tile.z)));
      floorLayer.add(group); floorMeshes.set(cellKey(tile.x,tile.z),group);
    }
    batches.replace('floors', [floorLayer]);
  }
  function surfaceHeight(x, z) {
    const column = Math.round(x), row = Math.round(z);
    return column >= 0 && column < 24 && floorGrid[row * 24 + column] ? 0.1 : 0.036;
  }
  function groundAt(x, z) { return surfaceHeight(x - 0.5, z - 0.5); }
  function objectHeight(type,x,z) {
    const surface=surfaceHeight(x,z);
    if(['painting','clock'].includes(type))return surface-(modelBaseHeights.get(type)||0);
    if(surface===0.1)return surface;
    const standingType=['cuttingboard','fryer'].includes(type)?'counter':type;
    return surface-(modelBaseHeights.get(standingType)||0);
  }
  function personHeight(data,group) { const surface=surfaceHeight(data.x,data.z);return surface===0.1?surface:surface-group.userData.baseY; }
  function movingGroup() { return tool?.type==='MOVE'?(game?.objects||[]).filter(data=>data.id===tool.id||data.parentId===tool.id):[]; }
  function wallConnections(data,x=data.x,z=data.z,rotation=data.rotation,ignored=new Set(),structure=new Map((game?.objects||[]).filter(other=>architectural(other.type)).map(other=>[cellKey(other.x,other.z),other]))) {
    const connections=[],r=angle(rotation);
    for(const [dx,dz]of [[-1,0],[1,0],[0,-1],[0,1]]){
      const other=structure.get(cellKey(x+dx,z+dz));
      if(!other||ignored.has(other.id))continue;
      connections.push({x:Math.round(dx*Math.cos(r)-dz*Math.sin(r)),z:Math.round(dx*Math.sin(r)+dz*Math.cos(r))});
    }
    return connections;
  }
  function nearestWall(data) {
    let nearest=null;
    for(const wall of game?.objects||[]){
      if(wall.type!=='wall')continue;
      const nx=Math.round(Math.sin(angle(wall.rotation))),nz=Math.round(Math.cos(angle(wall.rotation)));
      const dx=data.x-wall.x,dz=data.z-wall.z,distance=dx*nx+dz*nz;
      if(Math.abs(distance)>1.6||Math.abs(dx*nz-dz*nx)>0.55)continue;
      if(!nearest||Math.abs(distance)<Math.abs(nearest.distance))nearest={wall,nx,nz,distance};
    }
    return nearest;
  }
  function positionWallArt(group,data) {
    const nearest=nearestWall(data);
    group.position.set(data.x+0.5,objectHeight(data.type,data.x,data.z),data.z+0.5);
    group.rotation.y=angle(data.rotation);group.userData.hostWallId=null;
    if(nearest){
      const side=nearest.distance<0?-1:1,nx=nearest.nx*side,nz=nearest.nz*side;
      const mountDistance=data.type==='clock'?0.55:0.555,shift=mountDistance-Math.abs(nearest.distance);
      group.position.x+=nx*shift;group.position.z+=nz*shift;group.position.y=surfaceHeight(data.x,data.z);
      group.rotation.y=Math.atan2(nx,nz);group.userData.hostWallId=nearest.wall.id;
    }
  }
  function syncObjects() {
    const ids=new Set();
    const structure=new Map((game?.objects||[]).filter(data=>architectural(data.type)).map(data=>[cellKey(data.x,data.z),data]));
    const hangings = new Set();
    for (const item of game.objects) if (item.type === 'clock' || item.type === 'painting') {
      const anchor = nearestWall(item);
      if (anchor) hangings.add(anchor.wall.id);
    }
    const surfaces = elevations(structure, (x, z) => surfaceHeight(x, z) === 0.1, hangings);
    const settings = new Map();
    const tables = game.objects.filter(item => item.type === 'table');
    for (const table of tables) settings.set(table.id, []);
    for (const chair of game.objects) if (chair.type === 'chair') {
      const table = tables.find(t => Math.abs(t.x - chair.x) + Math.abs(t.z - chair.z) === 1);
      if (table) settings.get(table.id).push(Math.atan2(chair.x - table.x, chair.z - table.z) - angle(table.rotation));
    }
    for(const item of [...(game?.objects||[])].sort((a,b)=>Boolean(a.parentId)-Boolean(b.parentId))) {
      const facing = serviceFront(game, item)?.rotation ?? item.rotation;
      const data = facing === item.rotation ? item : { ...item, rotation: facing };
      const connections=architectural(data.type)?wallConnections(data,data.x,data.z,data.rotation,new Set(),structure):[],height=surfaceHeight(data.x,data.z);
      const island = (data.type === 'stove' || data.type === 'oven') && openRange(data, game.objects);
      ids.add(data.id); const signature = [data.type,data.x,data.z,facing,island,data.color,data.parentId,height,JSON.stringify(connections),JSON.stringify(surfaces.get(data.id)),settings.get(data.id)?.join('/')].join(':');
      let group=objects.get(data.id);
      if(group?.userData.signature===signature) { group.userData.data = data; continue; }
      furnishingsDirty = wallsDirty = appliancesDirty = suppliesDirty = true;
      if(group) { clearChildren(group); objectLayer.remove(group); }
      const seed = Number(data.id.split('-').at(-1)) || 0;
      group = model(data.type, data.color, connections, seed, settings.get(data.id), surfaces.get(data.id), island);
      group.position.set(data.x+0.5,objectHeight(data.type,data.x,data.z),data.z+0.5); group.rotation.y=angle(facing);
      group.userData={objectId:data.id,signature,data,island}; objectLayer.add(group); objects.set(data.id,group);
    }
    for (const [id, group] of objects) if (!ids.has(id)) {
      clearChildren(group); objectLayer.remove(group); objects.delete(id);
      furnishingsDirty = wallsDirty = appliancesDirty = suppliesDirty = true;
    }
    for(const group of objects.values()) {
      const data=group.userData.data;
      if(!['painting','clock'].includes(data.type)) continue;
      positionWallArt(group,data);
    }
  }
  function drawWashers(fraction) {
    let moved = false;
    for (const { source, gauge, hood } of machines) {
      const seconds = source.userData.data.washProgress;
      const cycle = seconds === undefined ? 0 : Math.min(1, (seconds + fraction) / WASH_SECONDS);
      const width = Math.max(0.001, cycle * 0.58);
      const lift = hoodLift(cycle);
      if (width === gauge.scale.x && lift === hood.position.y) continue;
      gauge.scale.x = width;
      gauge.position.x = -0.29 + width / 2;
      hood.position.y = lift;
      moved = true;
    }
    if (moved) { syncHoods(); syncGauges(); }
  }
  function personModel(data, isStaff = true, prepared) {
    const group = createCharacter(data, isStaff, false, prepared);
    group.userData.mesh.customDepthMaterial = skinDepth;
    characters.add(group);
    return group;
  }
  const leather = material('#ffffff', { vertexColors: true, roughness: 0.59 });
  lights.bind(leather);
  const utensils = createUtensils({ ...tools, groupProp(group) {
    const mesh = solidProp(group, leather);
    clearChildren(group);
    geometries.add(mesh.geometry);
    group.add(mesh);
  } });
  const contacts = ambientContacts(scene);
  const rinse = createRinse(scene, lights);
  const hearth = createHearth(scene, { addMesh, material, clearChildren, burgerParts, fryPieces, panFood });
  let actors = [], pedestrians = [];
  function makePerson(data, staff) {
    const group = personModel(data, staff, staff ? undefined : faces.take(data));
    faces.prepare(group);
    group.position.set(data.x + 0.5, personHeight(data, group), data.z + 0.5);
    utensils(group, staff);
    group.userData.stride = {};
    lights.bind(group.userData.mesh.material);
    peopleLayer.add(group);
    return group;
  }
  function syncPeople(reset) {
    const ids = new Set();
    for (const data of [...game.staff, ...game.guests]) {
      ids.add(data.id);
      let group = people.get(data.id);
      if (group && group.userData.appearance !== appearanceKey(data, Boolean(data.role))) {
        clearChildren(group); peopleLayer.remove(group); people.delete(data.id); group = null;
      }
      if (!group) {
        group = makePerson(data, Boolean(data.role));
        people.set(data.id, group);
      }
      const u = group.userData;
      u.data = data;
      u.track = sampleRoute(u.track, data, game.elapsed, reset);
      if (reset || !u.motion.initialized) {
        u.resetPlacement = true;
        const station = data.role && game.objects.find(o =>
          (o.x - data.x) ** 2 + (o.z - data.z) ** 2 === 1 &&
          ['stove', 'dishwasher', 'prep', 'sink', 'counter', 'coffee'].includes(o.type));
        group.rotation.y = station ? Math.atan2(station.x - data.x, station.z - data.z) : (u.seed % 19 - 9) * 0.118;
      }
    }
    for (const [id, group] of people) if (!ids.has(id)) {
      clearChildren(group); peopleLayer.remove(group); people.delete(id);
    }
    // Give the worker time to build the compact outfit at 3x. If a sale
    // changes the identity at the door, normal construction still applies.
    faces.expect(game.arrivalIn <= 1.75 ? expectedGuest(game) : null);
    actors = [...people.values()];
    pedestrians = [...actors, delivery.actor];
  }
  const findObject = id => objects.get(id)?.userData.data;
  function findWare(id) {
    const ware = wareProps.get(id);
    if (!ware) return null;
    const p = ware.getWorldPosition(new THREE.Vector3());
    p.y -= groundAt(p.x, p.z);
    return p;
  }
  function stageReturns() {
    stow.clear();
    const incoming = new Map();
    for (const unit of game.supplies?.ware ?? []) {
      if (unit.dishwasherId) {
        const id = unit.dishwasherId;
        if (!incoming.has(id)) incoming.set(id, new Set());
        incoming.get(id).add(rackPlaces.get(unit.id).index);
      }
    }
    // The same slot drives the approaching wrist, the upright ware and its
    // subsequent pickup. Two porters can be on their way to the same rack.
    for (const actor of game.staff) {
      if (!actor.wareId || actor.path.length) continue;
      const target = objects.get(actor.taskTarget);
      const ware = game.supplies.ware.find(unit => unit.id === actor.wareId);
      if (!target || !ware) continue;
      const { position, quaternion } = target;
      let slot, rack;
      if (actor.task === 'machine-load' || actor.task === 'machine-unload') {
        const machine = actor.dishwasherId;
        if (!incoming.has(machine)) incoming.set(machine, new Set());
        const occupied = incoming.get(machine);
        let index = rackPlaces.get(ware.id)?.index;
        if (index == null) {
          index = 0;
          while (occupied.has(index)) index++;
          occupied.add(index);
        }
        slot = rackPose(ware, index);
        if (slot.tilt) {
          rack = quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1), slot.tilt));
        }
      } else if (actor.task === 'machine-return' || actor.task === 'dish-return') {
        const stored = cleanPlaces.get(ware.id);
        if (stored?.y >= 0.9) slot = stored;
      } else if (actor.task === 'dish-to-sink') slot = basin;
      if (!slot) continue;
      const location = new THREE.Vector3().copy(slot).applyQuaternion(quaternion).add(position);
      location.y -= groundAt(position.x, position.z);
      stow.set(actor.id, { location, rack });
    }
  }
  const chairs = [], forks = [], cards = [];
  const settingsInUse = new Map();
  let syncChairs, syncForks, syncBaskets, syncCards;
  function syncService(reset, layoutChanged) {
    resetPorter ||= reset;
    street.sync(game, reset, layoutChanged);
    hearth.update(game, objects, reset);
    rinse.sync(game.staff, objects, game.supplies?.ware);
    stageReturns();
    const occupied = new Map();
    settingsInUse.clear();
    dining.menus.update(availableMenu(game));
    for (const group of actors) {
      const u = group.userData;
      u.plan = servicePlan(game, u.data, findObject, findWare);
      const recipe = u.plan.action === 'eat' && u.plan.meal.recipe;
      if (u.morsel && u.morsel.userData.recipe !== recipe) {
        group.remove(u.morsel);
        u.morsel.geometry.dispose();
        geometries.delete(u.morsel.geometry);
        u.morsel = null;
      }
      if (u.plan.seat && u.plan.seated) {
        const table = objects.get(u.data.tableId);
        const { fx, fz } = u.plan.seat;
        const fork = table?.getObjectByName(forkName(Math.atan2(-fx, -fz) - table.rotation.y));
        if (fork) {
          settingsInUse.set(fork, group);
          if (recipe) {
            u.plan.meal.compact = fork.userData.compact;
            u.morsel ??= morsel(group, recipe);
          }
        }
      }
      const target = stow.get(u.data.id);
      if (target && u.plan.dish) {
        u.plan.dish = target.location;
        u.plan.rack = target.rack;
      }
      if (u.plan.seat) {
        // Finish pushing the chair in before restoring a player's custom
        // angle. Another booking can start while this guest is still leaving.
        const { fx, fz } = u.plan.seat;
        const priority = u.plan.seated ? 3 : u.data.state === 'arriving' ? 1
          : u.data.timer < 1.5 && !u.data.toiletReached ? 2 : 0;
        if (priority > (occupied.get(u.data.seatId)?.priority || 0)) {
          occupied.set(u.data.seatId, { yaw: Math.atan2(fx, fz), owner: u, priority });
        }
      }
    }
    // Chairs can be built at any angle. Turn a reserved chair toward its
    // table while in use, preserving the player's stored orientation.
    for (const chair of objects.values()) {
      const data = chair.userData.data;
      if (data.type !== 'chair') continue;
      const occupancy = occupied.get(data.id);
      chair.userData.owner = occupancy?.owner;
      const yaw = occupancy?.yaw ?? angle(data.rotation);
      if (Math.abs(Math.sin((chair.rotation.y - yaw) * 0.5)) > 0.0001) {
        chair.rotation.y = yaw; chair.userData.moved = true;
      }
    }
  }
  function animateService(dt, fraction = game.accumulator, paused = game.speed === 0) {
    const time = game.elapsed + fraction;
    visit = street.draw(game, fraction);
    delivery.draw(visit, time, dt, paused, resetPorter);
    resetPorter = false;
    if (hearth.draw(time)) syncBaskets();
    drawWashers(fraction);
    rinse.draw(fraction);
    // Compute paths first so every pair uses positions from the same frame.
    for (let i = 0; i < actors.length; i++) {
      const u = actors[i].userData, stride = sampleStride(u.track, fraction, u.stride, u.plan);
      for (let j = 0; j < i; j++) passOnRight(stride, actors[j].userData.stride);
    }
    for (const group of actors) {
      const u = group.userData;
      u.frame = choreograph(u, group.rotation.y, time, fraction, dt, Boolean(u.resetPlacement));
    }
    if (!paused && dt > 0) separateWalkers(actors);
    for (const group of actors) {
      const u = group.userData, reset = Boolean(u.resetPlacement);
      const { x, z, heading, moving, seated, tableDistance, service } = u.frame;
      if (u.isStaff) service.plating = hearth.pose(u.data.id);
      const placement = updateCharacterPlacement(group, {
        x, y: groundAt(x, z), z, heading, dt, paused, reset, interpolated: true,
      });
      u.chairSlide = service.chairSlide || 0;
      u.focusStep = placement.snap ? Infinity : paused ? 0 : dt;
      u.resetPlacement = false;
      updateCharacter(group, { dt, ...placement, moving: placement.moving && (moving || !u.isStaff), seated, tableDistance, paused, support: groundAt, service });
      if (!u.isStaff && u.data.wareId) serveBite(group);
      u.indicator.visible = Boolean(u.data.blocked || u.data.exitBlocked);
      if (u.indicator.visible) {
        u.indicator.quaternion.copy(group.quaternion).invert().multiply(camera.quaternion);
      }
    }
    for (const group of actors) focus(group, people, group.userData.focusStep);
    let moved = false;
    for (const seat of chairs) {
      if (!seat.parent) continue;
      const data = seat.parent.userData;
      const inset = chairInset - (data.owner?.chairSlide || 0);
      if (seat.position.z !== inset || data.moved) {
        seat.position.z = inset; data.moved = false;
        moved = true;
      }
    }
    if (moved) syncChairs();
    let forkMoved = false, cardMoved = false;
    for (let i = 0; i < forks.length; i++) {
      const fork = forks[i];
      const owner = settingsInUse.get(fork);
      if (moveFork(fork, owner)) forkMoved = true;
      if (moveMenu(cards[i], owner)) cardMoved = true;
      const u = owner?.userData;
      if (!u?.morsel) continue;
      const pose = u.motion.fork;
      u.morsel.visible = pose?.mouthful > 0.02;
      if (u.morsel.visible) {
        u.morsel.position.set(0, 0, 0.151).applyQuaternion(pose.rotation).add(pose.position);
        u.morsel.quaternion.copy(pose.rotation);
        u.morsel.scale.setScalar(pose.mouthful);
      }
    }
    if (forkMoved) syncForks();
    if (cardMoved) syncCards();
    openings.draw(pedestrians, time);
  }
  function syncTableProps() {
    if(game?.supplies){for(const group of tableProps.values()){clearChildren(group);propsLayer.remove(group);}tableProps.clear();return;}
    const dining=new Set((game?.guests||[]).filter(p=>['eating','served','dining'].includes(String(p.state).toLowerCase())).map(p=>p.tableId));
    for(const [id,entry] of tableProps) if(!dining.has(id)||!objects.has(id)) { clearChildren(entry); propsLayer.remove(entry); tableProps.delete(id); }
    for(const id of dining) if(!tableProps.has(id)&&objects.has(id)) { const o=objects.get(id), g=new THREE.Group(); plate(g,0.18,0.95,0.13); g.position.copy(o.position); propsLayer.add(g); tableProps.set(id,g); }
  }
  const sandwiches = new Map();
  function removeProp(map, id) {
    const group = map.get(id);
    if (!group) return;
    // Put the lifted part back with the plate before releasing its geometry.
    if (map === wareProps && sandwiches.has(id)) {
      group.add(sandwiches.get(id));
      sandwiches.delete(id);
    }
    suppliesDirty = true;
    group.parent?.remove(group);
    clearChildren(group);
    map.delete(id);
  }
  function serveBite(group) {
    const { wareId } = group.userData.data;
    const meal = sandwiches.get(wareId);
    if (meal) placeSandwich(meal, wareProps.get(wareId), group);
  }
  let rackPlaces, cleanPlaces;
  const stow = new Map();
  function syncSupplies(reset){
    const supplies=game?.supplies;
    if(!supplies){for(const id of stockProps.keys())removeProp(stockProps,id);for(const id of wareProps.keys())removeProp(wareProps,id);return;}
    const storageIds=new Set();
    for(const data of game.objects||[]){
      if(!['shelf','bigshelf','fridge'].includes(data.type))continue;
      storageIds.add(data.id);const parent=objects.get(data.id);if(!parent)continue;
      const rows=(supplies.stocks||[]).filter(row=>row.storageId===data.id).sort((a,b)=>a.ingredientId.localeCompare(b.ingredientId));
      const signature=JSON.stringify(rows.map(row=>[row.ingredientId,row.quantity]));
      if(stockProps.get(data.id)?.userData.signature===signature&&stockProps.get(data.id).parent===parent)continue;
      removeProp(stockProps,data.id);const group=new THREE.Group();let index=0;
      for(const row of rows)for(let unit=0;unit<row.quantity;unit++){
        const crate=ingredientModel(row.ingredientId),fridge=data.type==='fridge',level=Math.floor(index/4);
        crate.scale.setScalar(fridge?0.72:0.9);crate.position.set((index%4-1.5)*(fridge?0.17:0.22),fridge?0.265+level*0.46:0.225+level*(data.type==='shelf'?0.45:0.33),fridge?0.117:0.093);
        group.add(crate);index++;
      }
      group.userData={signature, supply:true};parent.add(group);stockProps.set(data.id,group);suppliesDirty=true;
    }
    for(const id of stockProps.keys())if(!storageIds.has(id))removeProp(stockProps,id);
    const open = new Set(game.objects.filter(item => item.type === 'counter').map(item => item.id));
    for (const item of game.objects) if (item.parentId) open.delete(item.parentId);
    cleanPlaces = cabinetSlots(supplies.ware, open);
    rackPlaces = rackSlots(supplies.ware, reset ? undefined : rackPlaces);
    const wareIds=new Set(),locationIndices=new Map();
    for(const unit of supplies.ware||[]){
      wareIds.add(unit.id);
      let parent = null, recipeId = null, position = new THREE.Vector3();
      let scale = 1, tilt = 0, portion = 3, bites, totalBites;
      const underSpray = unit.state === 'rackWashing' && findObject(unit.dishwasherId)?.washProgress < WASH_SECONDS / 2;
      const scrubbing = unit.state === 'washing' &&
        people.get(unit.staffId)?.userData.data.timer < WASH_SECONDS - 1;
      const dirty = underSpray || scrubbing || ['dirty','carriedDirty','rackDirty'].includes(unit.state);
      if(unit.state==='clean'){
        parent = objects.get(unit.storageId);
        const slot = cleanPlaces.get(unit.id);
        position.copy(slot);
        scale = slot.scale;
      }else if(['carriedMeal','carriedDirty','carriedClean'].includes(unit.state)){
        parent=people.get(unit.staffId)?.userData.carried;scale=0.9;
        if(unit.state==='carriedMeal')recipeId=(game.orders||[]).find(order=>order.id===unit.orderId)?.recipeId||null;
      }else if(['rackDirty','rackWashing','rackClean'].includes(unit.state)){
        parent = objects.get(unit.dishwasherId);
        const slot = rackPose(unit, rackPlaces.get(unit.id).index);
        position.copy(slot);
        tilt = slot.tilt;
        scale = slot.scale;
      }else if(unit.state==='guest'){
        const guest=(game.guests||[]).find(actor=>actor.id===unit.guestId);parent=objects.get(guest?.tableId);
        const seat=objects.get(guest?.seatId)?.userData.data,table=parent?.userData.data,r=angle(table?.rotation);
        if (seat && table) placeSetting(seat, table, position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -r);
        scale = 0.9; recipeId = guest?.mealRecipeId || guest?.recipeId || null;
        if (guest) {
          const meal = mealCycle(guest);
          if (recipeId === 'burger') ({ bites, totalBites } = meal);
          else portion = meal.portion;
        }
      }else{
        const order=unit.state==='order'?(game.orders||[]).find(entry=>entry.id===unit.orderId):null;
        const locationId=order?.sourceId||unit.locationId||unit.sinkId;parent=objects.get(locationId);
        const type=parent?.userData.data?.type,index=locationIndices.get(locationId)||0;locationIndices.set(locationId,index+1);
        if (unit.state === 'washing') { position.copy(basin); scale = 0.9; }
        else if (type === 'fryer') position.copy(FRYER.landing);
        else position.set(pass.x, type === 'table' ? 0.845 : pass.y, pass.z);
        position.y+=index*0.028;
        // A finished plate stays at its original cover until a busser
        // lifts it. Re-use the seat on a freshly loaded departure too.
        if (unit.state === 'dirty' && type === 'table') {
          const previous = wareProps.get(unit.id);
          const diner = game.guests.find(g => g.tableId === locationId && g.state === 'leaving');
          const seat = findObject(diner?.seatId);
          if (previous?.parent === parent) position.copy(previous.position);
          else if (seat) placeSetting(seat, parent.userData.data, position)
            .applyAxisAngle(THREE.Object3D.DEFAULT_UP, -parent.rotation.y);
          scale = 0.9;
        }
        if (order?.state === 'ready') recipeId = order.recipeId;
        if (order?.state === 'cooking' && order.recipeId === 'fries') recipeId = 'dip';
        if (order) scale = 0.9;
      }
      if(!parent){removeProp(wareProps,unit.id);continue;}
      const signature = JSON.stringify([unit.type, unit.state, dirty, unit.storageId, unit.orderId, unit.staffId,
        unit.guestId, unit.locationId, unit.sinkId, unit.dishwasherId, recipeId, position.toArray(), scale, tilt, portion, bites, totalBites]);
      const previous = wareProps.get(unit.id);
      if (previous?.userData.signature === signature && previous.parent === parent) continue;
      removeProp(wareProps, unit.id);
      const group = wareModel(unit.type, {
        dirty, recipeId, remaining: portion / 3, bites, totalBites,
        pattern: parseInt(unit.id.split('-').at(-1), 10) || 0,
      });
      group.position.copy(position);
      group.scale.setScalar(scale);
      group.rotation.z = tilt;
      if (unit.type === 'pan' && unit.state === 'clean') group.rotation.y = -Math.PI / 2;
      for (const part of group.children) lights.bind(part.material);
      if (unit.state === 'guest' && recipeId === 'burger') {
        const sandwich = group.getObjectByName('sandwich');
        if (sandwich) {
          sandwich.geometry.computeBoundingBox();
          sandwich.scale.setScalar(scale);
          propsLayer.add(sandwich);
          sandwiches.set(unit.id, sandwich);
        }
      }
      group.userData={signature, supply:true};parent.add(group);wareProps.set(unit.id,group);suppliesDirty=true;
    }
    for(const id of wareProps.keys())if(!wareIds.has(id))removeProp(wareProps,id);
  }
  function refreshGeometry() {
    if (wallsDirty || furnishingsDirty || appliancesDirty) {
      const walls = [], furnishings = [], appliances = [], upholstery = new Map();
      for (const model of objects.values()) {
        const type = model.userData.data.type;
        if (architectural(type) || type === 'clock' || type === 'painting') walls.push(model);
        else if (type === 'dishwasher') appliances.push(model);
        else if (type === 'chair') {
          const fabric = model.userData.data.color;
          if (!upholstery.has(fabric)) upholstery.set(fabric, []);
          upholstery.get(fabric).push(model.children[0]);
        }
        else furnishings.push(model);
      }
      const skipContents = node => node.userData.supply;
      if (wallsDirty) {
        const moving = node => ['entry-leaf', 'minute', 'hour'].includes(node.name);
        batches.replace('architecture', walls, moving);
        openings.rebuild(walls);
        if (furnishingsDirty) batches.replace('light-blockers', sunlightShell(walls, shade));
      }
      if (furnishingsDirty) {
        chairs.length = 0;
        for (const items of upholstery.values()) chairs.push(...items);
        syncChairs = batches.repeat('seating', upholstery);
        lights.bake(objects.values());
        contactField(occlusion.image, game.objects, objects);
        occlusion.needsUpdate = true;
        forks.length = cards.length = 0;
        for (const table of furnishings) {
          if (table.userData.data.type !== 'table') continue;
          for (const place of table.children) for (const part of place.children) {
            if (part.name.startsWith('fork-')) {
              forks.push(part);
              cards.push(place.getObjectByName('menu-card'));
            }
          }
        }
        syncForks = batches.repeat('cutlery', [forks]);
        syncCards = batches.repeat('menus', [0, 1].map(side => cards.map(card => card.children[side])));
        const baskets = furnishings.filter(item => item.userData.data.type === 'fryer').map(item => item.getObjectByName('fry-basket'));
        syncBaskets = batches.repeat('fry-baskets', [baskets]);
        batches.replace('furnishings', furnishings, node => skipContents(node) || node.name.startsWith('fork-') || node.name === 'menu-card' || node.name === 'fry-basket');
      }
      if (appliancesDirty) {
        machines.length = 0;
        const hoods = [], gauges = [];
        for (const source of appliances) {
          const hood = source.getObjectByName('dishwasher-hood');
          const gauge = source.getObjectByName('dishwasher-progress');
          machines.push({ source, hood, gauge });
          hoods.push(hood); gauges.push(gauge);
        }
        const skipParts = node => skipContents(node) || node.name === 'dishwasher-hood' || node.name === 'dishwasher-progress';
        batches.replace('appliances', appliances, skipParts);
        syncHoods = batches.repeat('wash-hoods', [hoods]);
        syncGauges = batches.repeat('wash-gauges', [gauges]);
      }
      wallsDirty = furnishingsDirty = appliancesDirty = false;
    }
    if (suppliesDirty) {
      const stored = [...stockProps.values()];
      for (const group of wareProps.values()) {
        // Held ware remains part of the animated hand's hierarchy.
        if (group.parent?.parent === objectLayer) stored.push(group);
      }
      batches.replace('contents', stored);
      contacts.update(wareProps.values());
      suppliesDirty = false;
    }
  }

  function validCell(x,z) {
    const l=game?.land || {minX:0,maxX:23,minZ:0,maxZ:23};
    if(x<l.minX || x>l.maxX || z<l.minZ || z>l.maxZ) return false;
    if(tool?.type==='FLOOR') return true;
    if(tool?.type==='LAND') return true;
    const moving=movingGroup(),ignored=new Set(moving.map(data=>data.id));
    const occupant=(game?.objects||[]).find(o=>!ignored.has(o.id)&&o.x===x&&o.z===z);
    const relocating=tool?.type==='MOVE',source=moving.find(data=>data.id===tool.id);
    const supported=['PLACE','MOVE'].includes(tool?.type)&&['cuttingboard','fryer'].includes(tool.itemType);
    if(relocating&&source){
      const support=supported?(game.objects||[]).find(o=>o.type==='counter'&&o.x===x&&o.z===z):null;
      const nextRotation=support?support.rotation:rotation;
      if(source.x===x&&source.z===z&&source.rotation===nextRotation)return true;
      if([...(game.staff||[]),...(game.guests||[])].some(actor=>Math.round(actor.x)===x&&Math.round(actor.z)===z))return false;
    }
    if(supported){
      const counter=(game?.objects||[]).find(o=>o.type==='counter'&&o.x===x&&o.z===z);
      return Boolean(counter)&&!(game.objects||[]).some(o=>o.parentId===counter.id&&!ignored.has(o.id));
    }
    if(tool?.type==='HIRE')return !occupant||occupant.type==='door';
    if(tool?.type==='PLACE'&&['wall','window','door'].includes(tool.itemType)){
      if(tool.itemType==='door'&&['wall','window'].includes(occupant?.type))return true;
      return !occupant || occupant.type===tool.itemType;
    }
    return !occupant;
  }
  function cloneForGhost(data) {
    const source=objects.get(data.id);
    if(!source)return model(data.type,data.color);
    const group=source.clone(true);
    group.position.set(0,0,0);group.rotation.set(0,0,0);group.scale.set(1,1,1);group.visible=true;
    group.traverse(node => {
      if (node.name.startsWith('fork-')) moveFork(node);
      if (node.name === 'menu-card') moveMenu(node);
      if (node.geometry) { node.geometry = node.geometry.clone(); geometries.add(node.geometry); }
    });
    return group;
  }
  function rebuildGhost() {
    const moving=movingGroup(),source=moving.find(data=>data.id===tool?.id),isStructure=source&&architectural(source.type);
    let next=tool?.type==='PLACE'?tool.itemType:tool?.type==='HIRE'?`hire:${tool.candidateId}:${tool.candidate?.name}`:null;
    if(source){
      const models=moving.map(data=>{const group=objects.get(data.id);return `${group?.uuid}:${group?.children.map(child=>child.uuid).join(',')}`;}).join(';');
      next=`move:${source.id}:${models}${isStructure?`:${hover?.x}:${hover?.z}:${rotation}:${floorSignature}`:''}`;
    }
    if(next===ghostType && ghost?.userData.color===tool?.color) return;
    if(ghost) { clearChildren(ghost); scene.remove(ghost); ghost=null; }
    ghostType=next;
    if(next) {
      if(source){
        ghost=isStructure?model(source.type,source.color,wallConnections(source,hover?.x??source.x,hover?.z??source.z,rotation,new Set(moving.map(data=>data.id)))):cloneForGhost(source);
        for(const child of moving.filter(data=>data.id!==source.id))ghost.add(cloneForGhost(child));
      }else ghost=tool.type==='HIRE'?personModel(tool.candidate||{id:tool.candidateId,name:'Employee'},true):model(tool.itemType,tool.color);
      ghost.userData.color=tool.color;
      ghost.traverse(n=>{if(n.isMesh){
        if(tool.type==='HIRE'){n.material.transparent=true;n.material.opacity=0.58;n.material.depthWrite=false;}
        else n.material=material('#8fc695',{transparent:true,opacity:0.58,depthWrite:false,roughness:0.7});
        n.castShadow=false;
      }});
      scene.add(ghost);
    }
  }
  function previewFacing(cell, wanted) {
    const type = tool.itemType;
    if ((type !== 'stove' && type !== 'fryer') || !Number.isInteger(cell.x) || !Number.isInteger(cell.z)) return wanted;
    // Removing the old range and occupying the new tile can change which
    // sides still connect to the entrance, even when the aisle looks open.
    const candidate = { type, x: cell.x, z: cell.z, rotation: wanted };
    const objects = game.objects.filter(o => o.id !== tool.id);
    objects.push(candidate);
    return serviceFront({ objects }, candidate)?.rotation ?? wanted;
  }
  function updateHoverVisual() {
    needsRender = true;
    rebuildGhost();
    const cell=hover;
    cursor.visible=Boolean(cell && tool); if(cell) cursor.position.set(cell.x+0.5,surfaceHeight(cell.x,cell.z)+0.02,cell.z+0.5);
    if(ghost) {
      ghost.visible=Boolean(cell)&&!strokeLayer.visible;
      if(cell) {
        const host=objects.get(cell.objectId)?.userData.data;
        const doorHost=tool?.type==='PLACE'&&tool.itemType==='door'&&['wall','window'].includes(host?.type);
        const supportHost=['cuttingboard','fryer'].includes(tool?.itemType)?(game?.objects||[]).find(o=>o.type==='counter'&&o.x===cell.x&&o.z===cell.z):null;
        const height=tool.type==='HIRE'?personHeight(cell,ghost):objectHeight(tool.itemType,cell.x,cell.z);
        ghost.position.set(cell.x+0.5,height,cell.z+0.5);ghost.rotation.y=angle(previewFacing(cell, doorHost?host.rotation:supportHost?supportHost.rotation:rotation));
        if(tool.type==='HIRE')updateCharacter(ghost,{snap:true,support:(x,z)=>surfaceHeight(x-0.5,z-0.5)});
        if(['painting','clock'].includes(tool.itemType)){
          positionWallArt(ghost,{type:tool.itemType,x:cell.x,z:cell.z,rotation});
          const wall=objects.get(ghost.userData.hostWallId);ghost.visible=ghost.visible&&!wall?.userData.cut;
        }
        const good=validCell(cell.x,cell.z), m=material(good?'#8fc695':'#d67969',{transparent:true,opacity:0.58,depthWrite:false,roughness:0.7});
        if(tool?.type!=='HIRE')ghost.traverse(n=>{if(n.isMesh)n.material=m;});cursor.material=material(good?'#90c8a0':'#d67969',{transparent:true,opacity:0.4,depthWrite:false});
      }
    }
    const object=objects.get(hoveredId)||people.get(hoveredId); hoverOutline.visible=Boolean(object && !ghost);
    if(object)hoverOutline.box.copy(object.userData.disposeCharacter?characterBounds(object):new THREE.Box3().setFromObject(object));
  }
  function axisStroke(start,end){
    const dx=end.x-start.x,dz=end.z-start.z,axis=Math.abs(dx)>=Math.abs(dz)?'x':'z';
    const length=Math.abs(axis==='x'?dx:dz),direction=Math.sign(axis==='x'?dx:dz),cells=[];
    for(let i=0;i<=length;i++)cells.push({x:start.x+(axis==='x'?i*direction:0),z:start.z+(axis==='z'?i*direction:0)});
    return {cells,axis};
  }
  function clearStrokePreview(){needsRender=true;strokeLayer.visible=false;strokeSignature='';clearChildren(strokeLayer);}
  function previewStroke(stroke){
    const signature=`${tool?.type}:${tool?.itemType}:${tool?.style}:${stroke.axis}:${stroke.cells.map(c=>cellKey(c.x,c.z)).join(';')}`;
    if(strokeSignature===signature)return;
    clearStrokePreview();strokeSignature=signature;strokeLayer.visible=true;
    for(const cell of stroke.cells){
      const good=validCell(cell.x,cell.z),preview=tool.type==='FLOOR'?new THREE.Group():model(tool.itemType,tool.color);
      const mat=material(good?'#9cb593':'#d47972',{transparent:true,opacity:0.6,depthWrite:false,roughness:0.8});
      if(tool.type==='FLOOR')box(preview,0.99,0.035,0.99,mat,0,0.015,0);
      preview.traverse(node=>{if(node.isMesh){node.material=mat;node.castShadow=false;}});
      preview.position.set(cell.x+0.5,tool.type==='FLOOR'?0.12:objectHeight(tool.itemType,cell.x,cell.z),cell.z+0.5);preview.rotation.y=stroke.axis==='x'?0:Math.PI/2;strokeLayer.add(preview);
    }
  }
  function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointerNdc(pointer, rect, event.clientX, event.clientY);
    raycaster.setFromCamera(pointer,camera);
    const ignored=new Set(movingGroup().map(data=>data.id));
    const hits=raycaster.intersectObjects(tool?objectLayer.children:[...objectLayer.children,...peopleLayer.children],true).filter(hit=>{
      for(let node=hit.object;node;node=node.parent) if(!node.visible||ignored.has(node.userData.objectId))return false;
      return true;
    });
    let objectId=null;
    if(hits.length) { let obj=hits[0].object; while(obj&&!obj.userData.objectId)obj=obj.parent; objectId=obj?.userData.objectId; }
    // From a seated camera a face can be above the horizon. Picking it
    // should not depend on the ray continuing to a tile on the floor.
    if (director.active) return objectId ? { objectId } : null;
    if(!raycaster.ray.intersectPlane(plane,hitPoint))return null;
    const floorHit=raycaster.intersectObjects(floorLayer.children,true)[0];
    if(floorHit)hitPoint.copy(floorHit.point);
    let x=Math.floor(hitPoint.x),z=Math.floor(hitPoint.z);
    const objectData=(objects.get(objectId)||people.get(objectId))?.userData.data;
    const doorHost=tool?.type==='PLACE'&&tool.itemType==='door'&&['wall','window'].includes(objectData?.type);
    const supportTool=['PLACE','MOVE'].includes(tool?.type)&&['cuttingboard','fryer'].includes(tool.itemType);
    const supportHost=supportTool?(objectData?.type==='counter'?objectData:(game?.objects||[]).find(o=>o.id===objectData?.parentId&&o.type==='counter')):null;
    if(objectData&&((!['FLOOR','PLACE','MOVE'].includes(tool?.type))||doorHost||supportHost)){x=Math.floor((supportHost||objectData).x);z=Math.floor((supportHost||objectData).z);}
    if(x<0||x>23||z<0||z>23)return null;
    return {x,z,...(objectId?{objectId}:{})};
  }
  let drag=null;
  const canvas=renderer.domElement;
  function onPointerDown(event) {
    if(event.button>2||drag)return;
    event.preventDefault();
    const pan=event.button===1||event.shiftKey||(event.pointerType==='touch'&&!tool),startCell=director.active ? null : pick(event);
    const stroke=event.button===0&&!pan&&startCell&&(tool?.type==='FLOOR'||(tool?.type==='PLACE'&&['wall','window'].includes(tool.itemType)));
    drag={x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,button:event.button,pointerId:event.pointerId,moved:false,pan,stroke,startCell,endCell:startCell};
    canvas.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if(drag&&drag.pointerId!==event.pointerId)return;
    if (director.active && !drag) return;
    if(drag) {
      const dx = event.clientX - (drag.moved ? drag.lastX : drag.x), dy = event.clientY - (drag.moved ? drag.lastY : drag.y);
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>5)drag.moved=true;
      if (director.active) {
        if (drag.moved) { director.orbit(-dx * 0.006, dy * 0.005); needsRender = true; }
        drag.lastX = event.clientX; drag.lastY = event.clientY;
        return;
      }
      if(drag.pan && drag.moved) {
        if (following) follow(null);
        panByPixels(-dx, -dy, 25 / zoomLevel / height);
      } else if (drag.button === 2 && drag.moved) {
        azimuth -= dx * 0.008;
        elevation = clamp(elevation + dy * 0.006, 0.22, 1.4);
        updateCamera();
      }
      else if(drag.stroke&&drag.moved){
        const end=pick(event);if(end)drag.endCell=end;
        const stroke=axisStroke(drag.startCell,drag.endCell);
        previewStroke(stroke);
      }
      drag.lastX=event.clientX;drag.lastY=event.clientY;
      if ((drag.pan || drag.button === 2) && drag.moved) {
        if (hover) { hover = null; hoveredId = null; callbacks.onHover?.(null); updateHoverVisual(); }
        return;
      }
    }
    const next=pick(event); hover=next; hoveredId=next?.objectId || null; callbacks.onHover?.(next); updateHoverVisual();
  }
  function onPointerUp(event) {
    if(!drag||drag.pointerId!==event.pointerId)return;
    const was=drag;drag=null;
    if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
    clearStrokePreview();
    if(was.button!==0)return;
    if(was.stroke&&was.moved){
      const stroke=axisStroke(was.startCell,pick(event)||was.endCell);
      callbacks.onTileStroke?.(stroke);
      updateHoverVisual();return;
    }
    if(was.moved)return;
    const cell=pick(event); if(!cell)return;
    if (director.active) {
      if (people.has(cell.objectId)) { director.inspect(cell.objectId); needsRender = true; }
      return;
    }
    if(cell.objectId && (!tool || tool.type==='REMOVE')) callbacks.onObjectClick?.(cell.objectId);
    else callbacks.onTileClick?.({x:cell.x,z:cell.z});
  }
  function onPointerLeave() { if(drag)return;hover=null;hoveredId=null;callbacks.onHover?.(null);updateHoverVisual(); }
  function panByPixels(dx, dy, units) {
    const depth = dy / Math.sin(view === 'top' ? 1.54 : elevation);
    target.x = clamp(target.x + (dx * Math.cos(azimuth) + depth * Math.sin(azimuth)) * units, -4, 28);
    target.z = clamp(target.z + (-dx * Math.sin(azimuth) + depth * Math.cos(azimuth)) * units, -4, 28);
    updateCamera();
  }
  function onWheel(event) {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    if (director.active) {
      director.zoom(-delta * 0.001);
      needsRender = true;
      return;
    }
    autoFrame = false;
    const old = zoomLevel, rect = canvas.getBoundingClientRect();
    zoomLevel = clamp(old * Math.exp(-delta * 0.001), 0.55, 7.5);
    if (following) updateCamera();
    else panByPixels(event.clientX - rect.left - width / 2, event.clientY - rect.top - height / 2, 25 / height * (1 / old - 1 / zoomLevel));
    onPointerMove(event);
  }
  function onDoubleClick(event) {
    if (director.active || tool || event.button || event.shiftKey) return;
    const id = pick(event)?.objectId;
    if (people.has(id)) follow(id);
  }
  function onContext(event){event.preventDefault();}
  function onCancel(event){
    if(!drag||(event&&drag.pointerId!==event.pointerId))return;
    const pointerId=drag.pointerId;drag=null;
    if(canvas.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId);
    clearStrokePreview();updateHoverVisual();
  }
  const listeners={pointerdown:onPointerDown,pointermove:onPointerMove,pointerup:onPointerUp,pointerleave:onPointerLeave,pointercancel:onCancel,lostpointercapture:onCancel,wheel:onWheel,dblclick:onDoubleClick,contextmenu:onContext};
  for(const [name,fn]of Object.entries(listeners))canvas.addEventListener(name,fn,{passive:false});

  function watch(active) {
    if (active === director.active || !game) return;
    onCancel();
    if (active) {
      follow(null);
      onPointerLeave();
      director.layout(game);
    }
    director.toggle(active);
    camera = active ? director.camera : desk;
    canvas.style.cursor = active ? '' : tool ? 'crosshair' : 'default';
    if (active && roofDirty) { roof.rebuild(game); roofDirty = false; }
    roof.setVisible(active);
    updateCamera();
    updateHoverVisual();
  }
  function follow(id) {
    if (director.active) watch(false);
    const person = people.get(id);
    following = person ? id : null;
    if (person) {
      autoFrame = false;
      target.set(person.position.x, person.position.y + 0.88, person.position.z);
      zoomLevel = 4.1; elevation = 0.45; view = 'isometric';
      updateCamera();
    }
    callbacks.onFollowChange?.(following);
  }
  function locateStation(id) {
    const object = objects.get(id)?.userData.data;
    if (!object) return;
    follow(null);
    autoFrame = false;
    target.set(object.x + 0.5, 0.8, object.z + 0.5);
    zoomLevel = 3.3; elevation = 0.72; wallMode = 'cutaway';
    hover = null; hoveredId = id;
    updateCamera(); updateHoverVisual();
  }
  function framingZoom() {
    // Keep the nearest corner above the controls even on short laptops.
    const safe = clamp((height - 172) / height, 0.47, 0.79);
    const fit = view === 'top' ? safe * 1.62 : Math.min(home.zoom, safe * 2.61);
    return Math.min(fit, 1.36 * width / height);
  }
  function frameRoom() {
    follow(null);
    target.set(12, home.height, 11.5);
    view = 'isometric'; wallMode = 'cutaway'; autoFrame = true;
    azimuth = home.azimuth; elevation = home.pitch;
    zoomLevel = framingZoom();
    updateCamera(); updateHoverVisual();
  }
  function updateCamera() {
    needsRender = true;
    if (director.active) { updateCutaway(); return; }
    const heightSpan=25/zoomLevel,aspect=width/height;
    camera.left=-heightSpan*aspect/2;camera.right=heightSpan*aspect/2;camera.top=heightSpan/2;camera.bottom=-heightSpan/2;
    const e=view==='top'?1.54:elevation, distance=42;
    camera.position.set(target.x+Math.sin(azimuth)*Math.cos(e)*distance,target.y+Math.sin(e)*distance,target.z+Math.cos(azimuth)*Math.cos(e)*distance);
    camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld();
    updateCutaway();
    callbacks.onCameraChange?.({azimuth,elevation:e,zoom:zoomLevel,view,wallMode});
  }
  function updateCutaway() {
    for (const group of objects.values()) {
      const d=group.userData.data;
      if (!['wall','window','door'].includes(d.type)) continue;
      // Judge a cut from the working side of the wall. Framing a doorway
      // tightly can put the centre ray outside, a metre beyond the subject.
      const alongX = d.rotation % 180 !== 0;
      const side = Math.sign(alongX ? camera.position.x - target.x : camera.position.z - target.z);
      const edge = alongX ? d.x + 0.5 - target.x : d.z + 0.5 - target.z;
      const front = surfaceHeight(d.x + (alongX ? side : 0), d.z + (alongX ? 0 : side));
      const inFront = side * edge > (front === 0.1 ? 1.25 : -0.46);
      const low = !director.active && (wallMode === 'low' || (wallMode === 'cutaway' && (view === 'top' || inFront)));
      if (cutWall(group, low)) wallsDirty = true;
    }
    for(const group of objects.values()) {
      if(!['painting','clock'].includes(group.userData.data.type)) continue;
      const host=objects.get(group.userData.hostWallId);
      const visible = !host?.userData.cut;
      if (group.visible !== visible) { group.visible = visible; wallsDirty = true; }
    }
  }
  function resize() {
    ({ width, height } = resizeViewport(renderer, container, false));
    if (autoFrame) zoomLevel = framingZoom();
    updateCamera();
  }
  const observer=new ResizeObserver(resize);observer.observe(container);resize();

  const thumbnailScene = new THREE.Scene();
  thumbnailScene.environment = scene.environment;
  thumbnailScene.environmentIntensity = 0.32;
  thumbnailScene.add(new THREE.HemisphereLight('#fff7ec','#939b87',2));
  const thumbnailLight=new THREE.DirectionalLight('#fff1dc',2.1);thumbnailLight.position.set(-3,6,5);thumbnailScene.add(thumbnailLight);
  function thumbnail(type,color,floorStyle){
    const style=floorStyle||'wood';let createAsset=null;
    if(type==='floor'&&Object.hasOwn(floorColors,style))createAsset=()=>{const group=new THREE.Group();for(let x=0;x<2;x++)for(let z=0;z<2;z++)group.add(floorTile({x,z,style},new Set(),'isometric'));return group;};
    else if(modelTypes.has(type))createAsset=()=>model(type,color);
    else if(type?.startsWith('ingredient-')&&ingredientTypes.has(type.slice(11)))createAsset=()=>ingredientModel(type.slice(11));
    else if(type?.startsWith('ware-')&&wareTypes.has(type.slice(5)))createAsset=()=>wareModel(type.slice(5));
    else if(type?.startsWith('dish-')&&dishTypes.has(type.slice(5)))createAsset=()=>dishModel(type.slice(5));
    return createAsset?renderThumbnail(JSON.stringify([type,color||null,type==='floor'?style:null]),createAsset):null;
  }
  function personThumbnail(candidate){
    if (!candidate || typeof candidate.name !== 'string') return null;
    const staff = Boolean(candidate.skills || candidate.role);
    return renderThumbnail('portrait:' + appearanceKey(candidate, staff), () => personModel(candidate, staff), true);
  }
  function renderThumbnail(key,createAsset,portrait=false){
    if(disposed)return null;if(thumbnailCache.has(key))return thumbnailCache.get(key);
    const saved={target:renderer.getRenderTarget(),face:renderer.getActiveCubeFace(),mip:renderer.getActiveMipmapLevel(),viewport:renderer.getViewport(new THREE.Vector4()),scissor:renderer.getScissor(new THREE.Vector4()),scissorTest:renderer.getScissorTest(),clear:renderer.getClearColor(new THREE.Color()),alpha:renderer.getClearAlpha(),autoClear:renderer.autoClear,shadows:renderer.shadowMap.enabled};
    const asset = new THREE.Group(), size = 192;
    let shadowMaterial = null;
    try{
      asset.add(createAsset());
      thumbnailScene.add(asset);asset.updateMatrixWorld(true);
      const framedAsset=portrait?asset.children[0].userData.body:asset;
      let bounds=portrait?characterBounds(asset.children[0]):new THREE.Box3().setFromObject(framedAsset);asset.position.y-=bounds.min.y;asset.updateMatrixWorld(true);bounds=portrait?characterBounds(asset.children[0]):new THREE.Box3().setFromObject(framedAsset);
      if(portrait)bounds.min.y=Math.max(bounds.min.y,bounds.max.y-0.60);
      const center=bounds.getCenter(new THREE.Vector3()),extent=bounds.getSize(new THREE.Vector3()),span=Math.max(extent.x,extent.y,extent.z,0.5);
      if(!portrait){shadowMaterial=new THREE.MeshBasicMaterial({color:'#6f746c',transparent:true,opacity:0.13,depthWrite:false});const shadow=addMesh(asset,new THREE.CircleGeometry(Math.max(extent.x,extent.z)*0.42,24),shadowMaterial,center.x,-asset.position.y-0.012,center.z);shadow.rotation.x=-Math.PI/2;}
      const iconCamera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
      const direction = portrait ? new THREE.Vector3(0.5, 0.25, 4.5) : new THREE.Vector3(3.6, 2.8, 4.5);
      iconCamera.position.copy(center).addScaledVector(direction, span);
      iconCamera.lookAt(center);
      iconCamera.updateMatrixWorld(true);
      let half = 0.28, cx = 0, cy = 0;
      if (!portrait) {
        // Project the actual silhouette. An axis-aligned box around a
        // circular plate wastes almost half the available area.
        const point = new THREE.Vector3(), local = new THREE.Matrix4();
        const projected = new THREE.Box3();
        framedAsset.traverseVisible(mesh => {
          if (!mesh.isMesh || mesh.material === shadowMaterial) return;
          const vertices = mesh.geometry.attributes.position;
          local.multiplyMatrices(iconCamera.matrixWorldInverse, mesh.matrixWorld);
          for (let i = 0; i < vertices.count; i++) {
            projected.expandByPoint(point.fromBufferAttribute(vertices, i).applyMatrix4(local));
          }
        });
        projected.getSize(point);
        half = Math.max(point.x, point.y, 0.01) * 0.54;
        projected.getCenter(point);
        cx = point.x; cy = point.y;
      } else {
        cy = 0.022;
      }
      iconCamera.left=cx-half;iconCamera.right=cx+half;iconCamera.top=cy+half;iconCamera.bottom=cy-half;iconCamera.updateProjectionMatrix();
      if(!thumbnailTarget){thumbnailTarget=new THREE.WebGLRenderTarget(size,size,{depthBuffer:true,samples:4});thumbnailTarget.texture.colorSpace=THREE.SRGBColorSpace;}
      renderer.autoClear=true;renderer.shadowMap.enabled=false;renderer.setRenderTarget(thumbnailTarget);renderer.setScissorTest(false);renderer.setClearColor(0,0);renderer.render(thumbnailScene,iconCamera);
      const pixels=new Uint8Array(size*size*4);renderer.readRenderTargetPixels(thumbnailTarget,0,0,size,size,pixels);
      const output=document.createElement('canvas');output.width=size;output.height=size;const context=output.getContext('2d');if(!context)throw new Error('A 2D canvas is unavailable for the catalog preview.');
      // A multisampled transparent target returns coverage-weighted colour.
      // Canvas takes straight sRGB. Undo coverage in linear space at edges.
      const image = context.createImageData(size, size), rgb = new THREE.Color();
      for (let row = 0; row < size; row++) {
        const start = (size - 1 - row) * size * 4;
        image.data.set(pixels.subarray(start, start + size * 4), row * size * 4);
      }
      for (let i = 0; i < image.data.length; i += 4) {
        const data = image.data, a = data[i + 3];
        if (!a || a === 255) continue;
        rgb.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace)
          .multiplyScalar(255 / a).convertLinearToSRGB();
        data[i] = 255 * rgb.r; data[i + 1] = 255 * rgb.g; data[i + 2] = 255 * rgb.b;
      }
      context.putImageData(image, 0, 0);
      const url=output.toDataURL('image/png');thumbnailCache.set(key,url);return url;
    }catch(error){console.warn(`Catalog preview could not render ${key}.`,error);thumbnailCache.set(key,null);return null;}
    finally{
      thumbnailScene.remove(asset);clearChildren(asset);shadowMaterial?.dispose();
      renderer.autoClear=saved.autoClear;renderer.shadowMap.enabled=saved.shadows;renderer.setClearColor(saved.clear,saved.alpha);renderer.setViewport(saved.viewport);renderer.setScissor(saved.scissor);renderer.setScissorTest(saved.scissorTest);renderer.setRenderTarget(saved.target,saved.face,saved.mip);
    }
  }

  // One short modelling step per playing frame. A save opened in the middle
  // of a meal can finish its missing stage immediately from the same cache.
  let crustReady = false, nextCut = 0, mealLength = 4;
  function prepareKitchen() {
    if (!crustReady) {
      crustReady = warmPatty();
      return;
    }
    if (!warmBurger(nextCut, mealLength)) return;
    if (++nextCut === mealLength) {
      mealLength++;
      nextCut = 1; // Every meal shares the same uncut sandwich.
    }
  }

  let warmed = false, grillReady = false;
  function draw(dt) {
    if (disposed || (!needsRender && !game?.speed)) return;
    refreshGeometry();
    needsRender = false;
    dt = Math.min(dt, 0.1);
    if (game) animateService(dt * game.speed);
    contacts.draw(pedestrians, groundAt, chairs, street);
    if (director.active) {
      director.sample(game, visit, people, delivery.actor, width / height);
      roof.setVisible(camera.position.y < 2.695);
    } else if (following) {
      const person = people.get(following);
      if (!person) frameRoom();
      else if (Math.abs(target.x - person.position.x) + Math.abs(target.z - person.position.z) > 0.0001) {
        const blend = game.speed ? 1 - Math.exp(-dt * 14) : 1;
        target.x += (person.position.x - target.x) * blend;
        target.z += (person.position.z - target.z) * blend;
        updateCamera(); refreshGeometry();
      }
    }
    faces.frame(camera, canvas.height);
    indirect?.begin(camera);
    if (!warmed) {
      // Submit the full set of programs together. Even the currently
      // invisible tools will be needed as soon as the staff start work.
      renderer.compile(scene, camera);
      warmed = true;
    }
    if (crustReady && !grillReady) {
      // The first sear uses a unique set of bump and roughness maps. Link
      // in the room's HDR pass while the burner is still empty. No draw.
      // Three keys the program on the presence of normals even for a
      // dry run. A plane supplies normals and UVs for the same variant.
      const meat = new THREE.Mesh(new THREE.PlaneGeometry(), burgerFinish());
      renderer.compile(meat, camera, scene);
      meat.geometry.dispose();
      grillReady = true;
    }
    blocks.update(camera);
    renderer.render(scene, camera);
    indirect?.finish();
    if (game?.speed && mealLength <= 7) prepareKitchen();
  }

  return {
    draw, follow, frameRoom, locateStation, watch,
    nextStory() { director.inspect(); needsRender = true; },
    pinStory() { director.pin(); needsRender = true; },
    update(nextGame, layout = true, stepping = false) {
      if(disposed)return;
      const replaced=game&&game!==nextGame;game=nextGame;
      needsRender = true;
      if (layout || replaced) {
        syncLand(); syncFloors(); syncObjects(); updateCutaway();
        roofDirty = true;
        if (director.active && !replaced) { director.layout(game); roof.rebuild(game); roofDirty = false; }
      } else if (view === 'hygiene') syncFloors();
      syncPeople(replaced); syncTableProps(); syncSupplies(replaced); syncService(replaced, layout);
      if (stepping) {
        // Run the pose through the same arrival and turn as a playing quarter
        // second. Draw only the endpoint. The simulation stays paused.
        animateService(0.25, game.accumulator, false);
      }
      if (replaced) frameRoom();
      if (layout || replaced || tool || hoveredId) updateHoverVisual();
    },
    setTool(nextTool) { if ((director.active || following) && nextTool) follow(null); onCancel();tool=nextTool;if (property) property.visible=Boolean(tool);rebuildGhost();canvas.style.cursor=tool?'crosshair':'default';updateHoverVisual(); },
    setRotation(value) { rotation=Number(value)||0;updateHoverVisual(); },
    setView(nextView) {
      if (director.active) watch(false);
      view = ['top', 'decor', 'hygiene'].includes(nextView) ? nextView : 'isometric';
      if (autoFrame) zoomLevel = framingZoom();
      floorSignature = ''; syncFloors(); updateCamera();
    },
    setWallMode(nextMode){wallMode=['full','cutaway','low'].includes(nextMode)?nextMode:'full';updateCamera();updateHoverVisual();},
    pan(dx,dz){if(following||director.active)follow(null);target.x=clamp(target.x+(Number(dx)||0),-4,28);target.z=clamp(target.z+(Number(dz)||0),-4,28);updateCamera();},
    rotate(delta) {
      if (director.active) { director.orbit(Number(delta) || 0, 0); needsRender = true; return; }
      azimuth += Number(delta) || 0; updateCamera();
    },
    zoom(delta) { autoFrame=false;zoomLevel=clamp(zoomLevel*Math.exp(Number(delta)||0),0.55,7.5);updateCamera(); },
    resize,
    thumbnail,
    personThumbnail,
    screenPosition(x, z) {
      const p = new THREE.Vector3(x + 0.5, surfaceHeight(x, z), z + 0.5).project(camera);
      const pixel = clientPoint(p, { left: 0, top: 0, width, height });
      if (director.active) pixel.camera = {
        eye: camera.position.toArray(), focus: director.focus.toArray(), fov: camera.fov,
        aspect: camera.aspect, near: camera.near, far: camera.far, subject: director.story?.id, action: director.story?.kind,
      };
      return pixel;
    },
    dispose() {
      if(disposed)return;disposed=true;observer.disconnect();onCancel();faces.dispose();skinDepth.dispose();indirect?.dispose();batches.dispose();hearth.dispose();delivery.dispose();rinse.dispose();contacts.dispose();lights.dispose();releaseSky();
      for(const[name,fn]of Object.entries(listeners))canvas.removeEventListener(name,fn);
      for(const character of characters)character.userData.disposeCharacter();characters.clear();
      for(const geometry of geometries)geometry.dispose();for(const mat of materials.values())mat.dispose();for(const texture of textures)texture.dispose();
      hoverOutline.geometry.dispose();hoverOutline.material.dispose();thumbnailTarget?.dispose();thumbnailCache.clear();renderer.dispose();renderer.forceContextLoss();canvas.remove();
      objects.clear();people.clear();floorMeshes.clear();tableProps.clear();stockProps.clear();wareProps.clear();sandwiches.clear();
    },
  };
}
