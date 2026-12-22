import * as THREE from 'three';
import { clientPoint, configureStage, pointerNdc, resizeViewport } from './simu/render.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { brush, swatch, parquet, oak, porcelain, masonry, lawn, contactField } from './finishes.js';
import { daylight } from './daylight.js';
import { workshop } from './workshop.js';
import { diningRoom } from './dining.js';
import { createCuisine } from './cuisine.js';
import { createHearth, createUtensils, ambientContacts } from './serviceProps.js';
import { chairInset, sampleRoute, sampleStride, passOnRight, servicePlan, choreograph, placeSetting, placeSandwich, mealCycle } from './serviceMotion.js';
import { staticGeometry } from './staticGeometry.js';
import { getSupplies } from './engine.js';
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

  const camera = new THREE.OrthographicCamera(-20, 20, 15, -15, 0.1, 160);
  const home = { azimuth: -0.71, pitch: 0.69, zoom: 1.59 };
  const target = new THREE.Vector3(12, 0.81, 11.5);
  let azimuth = home.azimuth, elevation = home.pitch, zoomLevel = home.zoom, view = 'isometric', wallMode = 'cutaway';
  let following = null, autoFrame = true;
  let width = 1, height = 1, disposed = false, needsRender = true, game = null, tool = null, rotation = 0;
  let hover = null, ghost = null, ghostType = null, floorSignature = '', landSignature = '';
  let hoveredId = null;
  const batches = staticGeometry(scene);
  let furnishingsDirty = true, wallsDirty = true, suppliesDirty = true, appliancesDirty = true;
  const materials = new Map(), geometries = new Set(), textures = new Set(), characters = new Set();
  const modelBaseHeights = new Map();
  const thumbnailCache=new Map();let thumbnailTarget=null;
  let dishwasherGame=null,dishwasherSignature='';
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
    const map = new THREE.CanvasTexture(swatch(size, draw, height));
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
  const dining = diningRoom({ material, painted, palette, box, softBox, cyl, addMesh, craft });
  function stem(group, x = 0, y = 0.9, z = 0) {
    cyl(group, 0.018, 0.25, palette.leaf, x, y + 0.11, z, 5);
    for (let i = 0; i < 5; i++) sphere(group, 0.048, palette.red, x + Math.cos(i * TAU / 5) * 0.043, y + 0.25, z + Math.sin(i * TAU / 5) * 0.043);
    sphere(group, 0.035, palette.brass, x, y + 0.265, z);
  }
  function plate(group, x = 0, y = 0.84, z = 0, food = true) {
    cyl(group, 0.18, 0.025, palette.white, x, y, z, 20);
    if (food) {
      cyl(group, 0.125, 0.032, material('#e5af54'), x, y + 0.025, z, 12);
      for (let i = 0; i < 4; i++) sphere(group, 0.028, material(i % 2 ? '#70944c' : '#b54f35'), x + Math.cos(i * 1.9) * 0.08, y + 0.05, z + Math.sin(i * 1.9) * 0.08);
    }
  }
  const { ingredientModel, wareModel } = createCuisine({ addMesh, material });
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
  function brickwork(group, bottom, top, length=1, x=0, z=0, rotationY=0) {
    const wall=box(group,length,top-bottom,0.18,palette.brick,x,(bottom+top)/2,z),uv=wall.geometry.attributes.uv;
    wall.rotation.y=rotationY;
    for(let i=0;i<uv.count;i++){uv.setX(i,uv.getX(i)*length);uv.setY(i,(uv.getY(i)*(top-bottom)+bottom)/2.56);}
  }
  function wallTrim(group,length=1,x=0,z=0,rotationY=0) {
    box(group,length+0.025,0.14,0.27,palette.masonryTrim,x,2.61,z).rotation.y=rotationY;
    box(group,length+0.01,0.14,0.23,palette.masonryTrim,x,0.11,z).rotation.y=rotationY;
  }
  function wallArm(group,type,direction){
    const z=direction*0.25;
    if(type==='wall')brickwork(group,0.05,2.56,0.5,0,z,Math.PI/2);
    else if(type==='window'){
      brickwork(group,0.05,0.65,0.5,0,z,Math.PI/2);brickwork(group,2.31,2.56,0.5,0,z,Math.PI/2);
      box(group,0.04,1.55,0.5,palette.glass,0,1.48,z);
      for(const y of [0.67,1.21,1.76,2.3])box(group,0.12,0.055,0.5,palette.white,0,y,z);
    }else{
      brickwork(group,2.4,2.56,0.5,0,z,Math.PI/2);box(group,0.26,0.12,0.5,palette.white,0,2.36,z);
    }
    wallTrim(group,0.5,0,z,Math.PI/2);
  }
  function model(type, color, connections = null, seed = 0, seats) {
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
        cabinet(g); box(g, 0.74, 0.42, 0.035, palette.black, 0, 0.4, 0.427); box(g, 0.6, 0.29, 0.042, material('#48514d'), 0, 0.42, 0.448);
        box(g, 0.61, 0.035, 0.055, palette.steel, 0, 0.65, 0.475);
        for (const x of [-0.27, -0.09, 0.09, 0.27]) { const knob = cyl(g, 0.036, 0.035, palette.black, x, 0.765, 0.446, 8); knob.rotation.x = Math.PI / 2; }
        for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) {
          cyl(g, 0.12, 0.025, palette.black, x, 0.916, z, 12);
          box(g, 0.29, 0.025, 0.025, palette.black, x, 0.934, z); box(g, 0.025, 0.025, 0.29, palette.black, x, 0.934, z);
        }
        box(g, 0.86, 0.2, 0.09, palette.steel, 0, 0.98, -0.39); break;
      case 'fridge':
        box(g,0.85,1.7,0.13,palette.cream,0,0.87,-0.34);box(g,0.85,0.16,0.8,palette.cream,0,0.12,0);box(g,0.85,0.16,0.8,palette.cream,0,1.67,0);
        for(const x of [-0.37,0.37])box(g,0.11,1.5,0.8,palette.cream,x,0.87,0);
        for(const y of [0.24,0.7,1.16])box(g,0.68,0.035,0.63,palette.steel,0,y,0);
        box(g,0.64,1.42,0.025,palette.glass,0,0.9,0.413);box(g,0.04,0.58,0.065,palette.black,-0.28,0.9,0.45);break;
      case 'counter':
        box(g,0.98,0.76,0.85,palette.cream,0,0.43,0);box(g,1,0.075,0.96,palette.white,0,0.855,0);box(g,0.94,0.08,0.8,palette.trim,0,0.09,0);
        for(const x of [-0.24,0.24]){box(g,0.455,0.61,0.025,palette.white,x,0.43,0.44);box(g,0.025,0.14,0.035,palette.black,x+(x<0?0.15:-0.15),0.5,0.465);}break;
      case 'prep':
        cabinet(g);
          box(g, 0.4, 0.028, 0.33, palette.lightwood, 0, 0.925, 0);
          box(g, 0.21, 0.015, 0.045, palette.steelDark, 0.06, 0.95, 0.02); box(g, 0.11, 0.025, 0.055, palette.black, -0.1, 0.95, 0.02);
          sphere(g, 0.08, material('#bc4d35'), 0.08, 0.98, -0.11);
        break;
      case 'cuttingboard':
        box(g,0.6,0.035,0.44,palette.lightwood,0,0.92,0);box(g,0.25,0.012,0.065,palette.steel,0.06,0.946,0.02);box(g,0.13,0.023,0.06,palette.darkwood,-0.13,0.947,0.02);break;
      case 'shelf':case 'bigshelf':{
        const levels=type==='shelf'?3:6,spacing=type==='shelf'?0.45:0.33,top=0.22+(levels-1)*spacing;
        for(const x of [-0.45,0.45])for(const z of [-0.27,0.27])box(g,0.045,top+0.25,0.045,palette.cream,x,(top+0.25)/2,z);
        for(let level=0;level<levels;level++)box(g,0.95,0.045,0.62,palette.cream,0,0.2+level*spacing,0);break;}
      case 'sink':
        cabinet(g); box(g, 0.6, 0.035, 0.5, palette.steelDark, 0, 0.919, 0.04); box(g, 0.45, 0.038, 0.35, material('#768f90'), 0, 0.935, 0.04);
        cyl(g, 0.035, 0.35, palette.steel, 0, 1.07, -0.26, 8); box(g, 0.07, 0.045, 0.24, palette.steel, 0, 1.24, -0.16); break;
      case 'dishwasher': {
        const rackBlue=material('#6d88bc'),rackDark=material('#526b9d');
        for(const x of [-0.32,0.32])for(const z of [-0.26,0.26])box(g,0.07,0.09,0.07,palette.trim,x,0.045,z);
        box(g,0.82,0.71,0.72,palette.cream,0,0.425,0);
        box(g,0.74,0.54,0.025,palette.white,0,0.4,0.372);
        box(g,0.018,0.48,0.03,palette.cream,0.18,0.38,0.39);
        box(g,0.88,0.065,0.79,palette.white,0,0.81,0);
        box(g,0.72,0.025,0.6,rackDark,0,0.855,0);
        for(const x of [-0.35,0.35])box(g,0.035,0.085,0.61,rackBlue,x,0.89,0);
        for(const z of [-0.29,0.29])box(g,0.72,0.085,0.035,rackBlue,0,0.89,z);
        for(let index=0;index<6;index++)box(g,0.018,0.035,0.53,rackBlue,-0.3+index*0.12,0.9,0);
        for(const x of [-0.405,0.405])box(g,0.04,1.62,0.04,palette.steel,x,0.94,-0.33);
        box(g,0.8,0.045,0.04,palette.steel,0,1.73,-0.33);
        const hood=new THREE.Group();hood.name='dishwasher-hood';hood.position.y=0.52;g.add(hood);
        box(hood,0.82,0.07,0.76,palette.white,0,1.225,0);
        for(const x of [-0.375,0.375])box(hood,0.055,0.33,0.7,palette.cream,x,1.025,0);
        for(const z of [-0.325,0.325])box(hood,0.72,0.33,0.05,palette.cream,0,1.025,z);
        box(hood,0.65,0.035,0.025,palette.trim,0,1.04,0.359);
        for(const x of [-0.425,0.425])box(hood,0.04,0.04,0.24,palette.white,x,1.025,0.31);
        box(hood,0.89,0.04,0.04,palette.white,0,1.025,0.43);
        box(g,0.69,0.085,0.022,palette.trim,0,0.73,0.384);
        for(const [index,buttonColor] of ['#cd6861','#d4b64e','#6e9b79','#6b91ba'].entries())box(g,0.062,0.037,0.025,material(buttonColor),-0.18+index*0.12,0.735,0.407);
        box(g,0.59,0.018,0.012,palette.steelDark,0,0.655,0.395);
        const washProgress=box(g,1,0.018,0.016,rackBlue,-0.29,0.655,0.404);washProgress.name='dishwasher-progress';washProgress.scale.x=0.001;washProgress.visible=false;
        break;
      }
      case 'fryer':
        box(g,0.64,0.25,0.47,palette.steel,0,1.025,0);box(g,0.56,0.035,0.39,palette.black,0,1.158,0);box(g,0.48,0.016,0.31,material('#9b8248'),0,1.18,0);
        for(const x of [-0.16,0,0.16])box(g,0.012,0.02,0.28,palette.steelDark,x,1.2,0);
        box(g,0.56,0.14,0.075,palette.cream,0,1.25,-0.24);for(const x of [-0.18,0.18]){cyl(g,0.032,0.025,palette.black,x,1.334,-0.24,8);box(g,0.035,0.035,0.25,palette.black,x,1.22,0.25);}break;
      case 'coffee':
        cabinet(g); box(g, 0.66, 0.4, 0.44, palette.red, 0, 1.12, -0.1); box(g, 0.59, 0.14, 0.15, palette.steel, 0, 1.17, 0.16); box(g, 0.6, 0.035, 0.3, palette.black, 0, 0.97, 0.13);
        for (const x of [-0.16, 0.16]) { cyl(g, 0.045, 0.09, palette.black, x, 1.08, 0.18, 8); cyl(g, 0.065, 0.1, palette.white, x, 1.02, 0.18, 10); } break;
      case 'bar':
        box(g, 0.91, 1.01, 0.66, palette.darkwood, 0, 0.505, 0); box(g, 0.99, 0.1, 0.9, palette.lightwood, 0, 1.06, 0);
        for (const x of [-0.35, -0.12, 0.12, 0.35]) box(g, 0.018, 0.85, 0.025, palette.wood, x, 0.52, 0.35);
        cyl(g, 0.055, 0.18, palette.glass, 0.2, 1.19, 0.1, 10); break;
      case 'toilet':
        cyl(g, 0.19, 0.3, palette.white, 0, 0.19, 0.06, 12); const bowl = cyl(g, 0.27, 0.16, palette.white, 0, 0.41, 0.09, 16); bowl.scale.z = 1.3;
        const water = cyl(g, 0.18, 0.016, material('#8fa8a8'), 0, 0.5, 0.1, 16); water.scale.z = 1.3;
        box(g, 0.5, 0.52, 0.19, palette.white, 0, 0.58, -0.24); box(g, 0.53, 0.045, 0.23, palette.cream, 0, 0.86, -0.24); box(g, 0.08, 0.02, 0.04, palette.steel, 0.16, 0.89, -0.24); break;
      case 'plant':
        cyl(g, 0.25, 0.42, material('#ad7054'), 0, 0.23, 0, 8, 0.31); cyl(g, 0.27, 0.03, palette.soil, 0, 0.45, 0, 8);
        cyl(g, 0.035, 0.6, palette.darkwood, 0, 0.73, 0, 6);
        for (let i = 0; i < 8; i++) { const a = i * 2.4; const leaf = sphere(g, 0.22, i % 2 ? palette.leaf : palette.leafLight, Math.cos(a) * 0.18, 0.71 + (i % 3) * 0.17, Math.sin(a) * 0.18); leaf.scale.set(0.8, 1.2, 0.65); } break;
      case 'flowerbox':
        box(g, 0.9, 0.35, 0.5, palette.wood, 0, 0.22, 0); box(g, 0.77, 0.025, 0.38, palette.soil, 0, 0.405, 0);
        for (let i = -3; i <= 3; i++) box(g, 0.055, 0.37, 0.04, palette.lightwood, i * 0.125, 0.23, 0.26);
        for (let i = 0; i < 7; i++) stem(g, -0.33 + (i % 4) * 0.21, 0.35, (i % 2 ? -1 : 1) * 0.1); break;
      case 'wall':
        if(connections?.length>=2){
          for(const {x,z} of connections){const r=x===0?Math.PI/2:0;brickwork(g,0.05,2.56,0.5,x*0.25,z*0.25,r);wallTrim(g,0.5,x*0.25,z*0.25,r);}
        }else{
          const r=connections?.[0]?.z?Math.PI/2:0;
          brickwork(g,0.05,2.56,1,0,0,r);wallTrim(g,1,0,0,r);
        }break;
      case 'door':
        for(const x of [-0.44,0.44])box(g,0.12,2.55,0.25,palette.white,x,1.3,0);
        brickwork(g,2.4,2.56);box(g,0.95,0.12,0.26,palette.white,0,2.36,0);
        box(g,0.7,2.23,0.08,palette.brickDark,0,1.15,0);box(g,0.53,1.08,0.095,palette.glass,0,1.66,0);
        for(const x of [-0.28,0,0.28])box(g,0.035,1.13,0.12,palette.white,x,1.66,0);
        for(const y of [1.1,1.65,2.2])box(g,0.6,0.035,0.12,palette.white,0,y,0);
        box(g,0.53,0.7,0.1,palette.wood,0,0.48,0);sphere(g,0.045,palette.brass,0.25,1.03,0.1);wallTrim(g);break;
      case 'window':
        brickwork(g,0.05,0.65);brickwork(g,2.31,2.56);
        for(const x of [-0.45,0.45])box(g,0.1,1.65,0.18,palette.brick,x,1.48,0);
        box(g,0.73,1.55,0.04,palette.glass,0,1.48,0);
        for(const x of [-0.38,0,0.38])box(g,0.055,1.65,0.12,palette.white,x,1.48,0);
        for(const y of [0.67,1.21,1.76,2.3])box(g,0.83,0.055,0.12,palette.white,0,y,0);
        box(g,0.92,0.09,0.32,palette.white,0,0.65,0);wallTrim(g);break;
      case 'divider':
        box(g, 0.94, 0.85, 0.14, palette.wood, 0, 0.45, 0); box(g, 1, 0.065, 0.21, palette.lightwood, 0, 0.91, 0);
        for (const x of [-0.4, 0.4]) box(g, 0.11, 0.94, 0.19, palette.darkwood, x, 0.5, 0); break;
      case 'bin':
        cyl(g, 0.23, 0.62, palette.steelDark, 0, 0.32, 0, 10, 0.28); cyl(g, 0.285, 0.05, palette.black, 0, 0.65, 0, 10); cyl(g, 0.18, 0.012, palette.soil, 0, 0.682, 0, 10); break;
      case 'lamp':
        cyl(g, 0.22, 0.055, palette.black, 0, 0.045, 0, 12); cyl(g, 0.035, 1.4, palette.brass, 0, 0.74, 0, 8); cyl(g, 0.3, 0.32, palette.cream, 0, 1.52, 0, 8, 0.17);
        sphere(g, 0.09, material('#ffdd94', { emissive: '#d89e38', emissiveIntensity: 0.4 }), 0, 1.4, 0); break;
      case 'painting':
        box(g, 0.73, 0.69, 0.08, palette.darkwood, 0, 1.12, 0); box(g, 0.62, 0.58, 0.025, palette.cream, 0, 1.12, 0.055);
        box(g, 0.52, 0.28, 0.015, material('#7e9c93'), 0, 1.04, 0.073); sphere(g, 0.11, material('#d9a85d'), 0.14, 1.25, 0.09); box(g, 0.18, 0.2, 0.018, material('#596b68'), -0.1, 1.02, 0.09);
        for (const child of g.children) {child.position.z-=0.42;child.position.y+=0.55;} break;
      case 'clock':
        const clockFace = cyl(g, 0.28, 0.07, palette.darkwood, 0, 1.24, 0, 24); clockFace.rotation.x = Math.PI / 2;
        const face = cyl(g, 0.235, 0.012, palette.cream, 0, 1.24, 0.044, 24); face.rotation.x = Math.PI / 2;
        box(g, 0.024, 0.18, 0.02, palette.black, 0, 1.3, 0.06); const hand = box(g, 0.13, 0.022, 0.022, palette.black, 0.05, 1.24, 0.06); hand.rotation.z = -0.4;
        for (const child of g.children) {child.position.z-=0.42;child.position.y+=0.55;} break;
      default: cabinet(g);
    }
    if(['window','door'].includes(type))for(const connection of connections||[])if(connection.z)wallArm(g,type,connection.z);
    if(!modelBaseHeights.has(type))modelBaseHeights.set(type,new THREE.Box3().setFromObject(g).min.y);
    return g;
  }

  const releaseSky = daylight(scene, renderer, lightProfile);

  const world = new THREE.Group();
  const grass = painted('herb-lawn', 512, lawn, { roughness: 1 });
  for (const [size, level] of [[132, -0.19], [24, -0.054]]) {
    const meadow = box(world, size, 0.18, size, grass, 12, level, 12);
    const uv = meadow.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size / 6, uv.getY(i) * size / 6);
    meadow.castShadow = false;
  }
  box(world, 30, 0.16, 2, material('#b9b6a6'), 12, -0.015, -1);
  box(world, 34, 0.1, 5.5, material('#666f6b'), 12, -0.08, -4.75);
  box(world, 32, 0.015, 0.1, palette.cream, 12, -0.019, -2.5);
  for (let i = -3; i < 30; i += 3) box(world, 1.35, 0.015, 0.11, palette.cream, i, -0.019, -5.1);
  for (let i = -2; i < 28; i++) box(world, 0.015, 0.012, 1.92, material('#aaa99c'), i, 0.071, -1);
  box(world, 1.7, 0.05, 5, material('#b9b6a6'), 11.5, 0.015, 2.5);
  // A quiet street frames the plot without hiding the dining room.
  function tree(x, z, scale = 1) {
    const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(scale);
    cyl(t, 0.13, 1.6, palette.darkwood, 0, 0.8, 0, 7);
    for (let n = 0; n < 3; n++) { const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.94 - n * 0.14, 1.45, 7), n % 2 ? palette.leafLight : palette.leaf); geometries.add(canopy.geometry); canopy.position.y = 1.35 + n * 0.57; canopy.castShadow = true; t.add(canopy); }
    world.add(t);
  }
  for (const [x,z,s] of [[-2,1,1.1],[-3,8,1],[-2,17,1.15],[2,-2,1.05],[9,-3,1.2],[19,-2,1.15],[26,1,1.05],[27,9,1.1],[27,18,1],[-4,23,1.1]]) tree(x,z,s);
  function car(x,z,color) {
    const carGroup = new THREE.Group(); carGroup.position.set(x,0,z);
    box(carGroup, 2.3, 0.45, 1.05, material(color), 0, 0.46, 0); box(carGroup, 1.26, 0.4, 0.94, material(color), -0.06, 0.86, 0);
    box(carGroup, 1.06, 0.26, 0.96, material('#728b8d'), -0.06, 0.93, 0);
    for (const px of [-0.75,0.75]) for (const pz of [-0.52,0.52]) { const tire = cyl(carGroup,0.21,0.1,palette.black,px,0.26,pz,12); tire.rotation.x = Math.PI/2; }
    for (const pz of [-0.32,0.32]) box(carGroup,0.04,0.12,0.18,palette.cream,1.16,0.5,pz);
    world.add(carGroup); return carGroup;
  }
  car(3,-3.6,'#bc735d'); car(24,-6.1,'#c4c6b2');
  batches.replace('street', [world]);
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
    batches.replace('lot', [ownership]);
  }
  function clearChildren(group) {
    const owned = new Set();
    group.traverse(node => {
      if (node.userData.disposeCharacter) {
        // Service props belong to the scene and are rebuilt/reparented by the
        // supply sync after an actor is replaced or removed.
        for(const ware of [...node.userData.carried.children])node.userData.carried.remove(ware);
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
  function floorTile(tile, structure = new Set(), mode = view, inRoom = false) {
    const group=new THREE.Group();group.position.set(tile.x+0.5,0,tile.z+0.5);group.userData={tile:{x:tile.x,z:tile.z}};
    const west=structure.has(cellKey(tile.x-1,tile.z))?0.5:0,east=structure.has(cellKey(tile.x+1,tile.z))?0.5:0;
    const north=structure.has(cellKey(tile.x,tile.z-1))?0.5:0,south=structure.has(cellKey(tile.x,tile.z+1))?0.5:0;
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
    if((tile.style==='wood'||!tile.style)&&mode!=='decor'&&mode!=='hygiene'){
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
    const signature = `${view}:${view === 'hygiene' && game?.stats?.cleanliness > 60}:${tiles.map(t=>`${t.x},${t.z},${t.style}`).join(';')}:${[...structure].join(';')}`;
    if(signature===floorSignature) return; floorSignature=signature;
    clearChildren(floorLayer); floorMeshes.clear(); floorGrid.fill(0);
    // Only extend under bare walls. Overlapping floor tiles flicker at shallow angles.
    for (const tile of tiles) structure.delete(cellKey(tile.x, tile.z));
    for(const tile of tiles) {
      const group=floorTile(tile,structure,view,true);
      floorGrid[24 * tile.z + tile.x] = 1;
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
    const settings = new Map();
    const tables = game.objects.filter(item => item.type === 'table');
    for (const table of tables) settings.set(table.id, []);
    for (const chair of game.objects) if (chair.type === 'chair') {
      const table = tables.find(t => Math.abs(t.x - chair.x) + Math.abs(t.z - chair.z) === 1);
      if (table) settings.get(table.id).push(Math.atan2(chair.x - table.x, chair.z - table.z) - angle(table.rotation));
    }
    for(const data of [...(game?.objects||[])].sort((a,b)=>Boolean(a.parentId)-Boolean(b.parentId))) {
      const connections=architectural(data.type)?wallConnections(data,data.x,data.z,data.rotation,new Set(),structure):[],height=surfaceHeight(data.x,data.z);
      ids.add(data.id); const signature = [data.type,data.x,data.z,data.rotation,data.color,data.parentId,height,JSON.stringify(connections),settings.get(data.id)?.join('/')].join(':');
      let group=objects.get(data.id);
      if(group?.userData.signature===signature) { group.userData.data = data; continue; }
      furnishingsDirty = wallsDirty = appliancesDirty = suppliesDirty = true;
      if(group) { clearChildren(group); objectLayer.remove(group); }
      const seed = Number(data.id.split('-').at(-1)) || 0;
      group = model(data.type, data.color, connections, seed, settings.get(data.id));
      group.position.set(data.x+0.5,objectHeight(data.type,data.x,data.z),data.z+0.5); group.rotation.y=angle(data.rotation);
      group.userData={objectId:data.id,signature,data}; objectLayer.add(group); objects.set(data.id,group);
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
  function syncDishwashers() {
    const appliances=(game?.objects||[]).filter(data=>data.type==='dishwasher');
    const signature=JSON.stringify(appliances.map(data=>[data.id,data.washProgress,objects.get(data.id)?.userData.signature]));
    if(dishwasherGame===game&&dishwasherSignature===signature)return;
    dishwasherGame=game;dishwasherSignature=signature;appliancesDirty=true;
    if(!appliances.length)return;
    for(const machine of getSupplies(game).dishwashers||[]){
      const group=objects.get(machine.id),hood=group?.getObjectByName('dishwasher-hood'),progress=group?.getObjectByName('dishwasher-progress');
      if(hood)hood.position.y=machine.washing?0:0.52;
      if(progress){progress.visible=machine.washing>0;progress.scale.x=Math.max(0.001,machine.progress*0.58);progress.position.x=-0.29+machine.progress*0.29;}
    }
  }
  function personModel(data,isStaff=true) {
    const group=createCharacter(data,isStaff);characters.add(group);return group;
  }
  const utensils = createUtensils({ box, cyl, softBox, material, palette });
  const contacts = ambientContacts(scene);
  const hearth = createHearth(scene, { addMesh, cyl, box, softBox, material, palette, clearChildren });
  let actors = [];
  function makePerson(data, staff) {
    const group = personModel(data, staff);
    group.position.set(data.x + 0.5, personHeight(data, group), data.z + 0.5);
    utensils(group, staff);
    group.userData.stride = {};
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
    actors = [...people.values()];
  }
  const findObject = id => objects.get(id)?.userData.data;
  function findWare(id) {
    const ware = wareProps.get(id);
    if (!ware) return null;
    const p = ware.getWorldPosition(new THREE.Vector3());
    p.y -= groundAt(p.x, p.z);
    return p;
  }
  const chairs = [];
  let syncChairs;
  function syncService(reset) {
    hearth.update(game, objects, reset);
    const occupied = new Map();
    for (const group of actors) {
      const u = group.userData;
      u.plan = servicePlan(game, u.data, findObject, findWare);
      if (u.plan.seat && (u.plan.seated || u.data.state === 'arriving' ||
        (u.data.timer < 1 && !u.data.toiletReached))) {
        const { fx, fz } = u.plan.seat;
        occupied.set(u.data.seatId, { yaw: Math.atan2(fx, fz), owner: u });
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
    hearth.draw(time);
    // Compute paths first so every pair uses positions from the same frame.
    for (let i = 0; i < actors.length; i++) {
      const u = actors[i].userData, stride = sampleStride(u.track, fraction, u.stride);
      for (let j = 0; j < i; j++) passOnRight(stride, actors[j].userData.stride);
    }
    for (const group of actors) {
      const u = group.userData;
      const reset = Boolean(u.resetPlacement);
      const plan = choreograph(u, group.rotation.y, time, fraction, dt, reset);
      const { x, z, heading, moving, seated, tableDistance, service } = plan;
      const placement = updateCharacterPlacement(group, {
        x, y: groundAt(x, z), z, heading, dt, paused, reset, interpolated: true,
      });
      u.chairSlide = service.chairSlide || 0;
      u.resetPlacement = false;
      updateCharacter(group, { dt, ...placement, moving: placement.moving && (moving || !u.isStaff), seated, tableDistance, paused, support: groundAt, service });
      if (!u.isStaff && u.data.wareId) serveBite(group);
      u.indicator.visible = Boolean(u.data.blocked || u.data.exitBlocked);
      if (u.indicator.visible) {
        u.indicator.quaternion.copy(group.quaternion).invert().multiply(camera.quaternion);
      }
    }
    let moved = false;
    for (const seat of chairs) {
      const data = seat.parent.userData;
      const inset = chairInset - (data.owner?.chairSlide || 0);
      if (seat.position.z !== inset || data.moved) {
        seat.position.z = inset; data.moved = false;
        moved = true;
      }
    }
    if (moved) syncChairs();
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
  function syncSupplies(){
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
        crate.scale.setScalar(fridge?0.72:0.9);crate.position.set((index%4-1.5)*(fridge?0.17:0.22),fridge?0.265+level*0.46:0.225+level*(data.type==='shelf'?0.45:0.33),0);
        group.add(crate);index++;
      }
      group.userData={signature, supply:true};parent.add(group);stockProps.set(data.id,group);suppliesDirty=true;
    }
    for(const id of stockProps.keys())if(!storageIds.has(id))removeProp(stockProps,id);
    const wareIds=new Set(),cleanIndices=new Map(),locationIndices=new Map(),rackIndices=new Map();
    for(const unit of supplies.ware||[]){
      wareIds.add(unit.id);let parent=null,recipeId=null,position=new THREE.Vector3(),scale=1,tilt=0,portion=3;
      const dirty=['dirty','carriedDirty','washing','rackDirty','rackWashing'].includes(unit.state);
      if(unit.state==='clean'){
        parent=objects.get(unit.storageId);const index=cleanIndices.get(unit.storageId)||0;cleanIndices.set(unit.storageId,index+1);position.set(-0.15,0.19+index*0.022,0);scale=0.7;
      }else if(['carriedMeal','carriedDirty','carriedClean'].includes(unit.state)){
        parent=people.get(unit.staffId)?.userData.carried;scale=0.9;
        if(unit.state==='carriedMeal')recipeId=(game.orders||[]).find(order=>order.id===unit.orderId)?.recipeId||null;
      }else if(['rackDirty','rackWashing','rackClean'].includes(unit.state)){
        parent=objects.get(unit.dishwasherId);const index=rackIndices.get(unit.dishwasherId)||0;rackIndices.set(unit.dishwasherId,index+1);
        const upright=['plate','pan'].includes(unit.type);scale=unit.type==='pan'?0.5:upright?0.88:0.72;tilt=upright?Math.PI/2:0;
        position.set(-0.24+index*0.12,upright?1.01:0.87,index%2?0.11:-0.08);
      }else if(unit.state==='guest'){
        const guest=(game.guests||[]).find(actor=>actor.id===unit.guestId);parent=objects.get(guest?.tableId);
        const seat=objects.get(guest?.seatId)?.userData.data,table=parent?.userData.data,r=angle(table?.rotation);
        if (seat && table) placeSetting(seat, table, position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -r);
        scale = 0.9; recipeId = guest?.mealRecipeId || guest?.recipeId || null;
        if (guest) portion = mealCycle(guest).portion;
      }else{
        const order=unit.state==='order'?(game.orders||[]).find(entry=>entry.id===unit.orderId):null;
        const locationId=order?.sourceId||unit.locationId||unit.sinkId;parent=objects.get(locationId);
        const type=parent?.userData.data?.type,index=locationIndices.get(locationId)||0;locationIndices.set(locationId,index+1);
        position.set(unit.state==='washing'?0:0.18, type==='table'?0.845:type==='fryer'?1.22:0.95,unit.state==='washing'?0.04:0.2);position.y+=index*0.028;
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
        if (order) scale = 0.9;
      }
      if(!parent){removeProp(wareProps,unit.id);continue;}
      const signature=JSON.stringify([unit.type,unit.state,unit.storageId,unit.orderId,unit.staffId,unit.guestId,unit.locationId,unit.sinkId,unit.dishwasherId,recipeId,position.toArray(),scale,tilt,portion]);
      const previous=wareProps.get(unit.id);if(previous?.userData.signature===signature&&previous.parent===parent)continue;
      removeProp(wareProps,unit.id);const group=wareModel(unit.type,{dirty,recipeId,remaining:portion/3});group.position.copy(position);group.scale.setScalar(scale);group.rotation.z=tilt;
      if (unit.state === 'guest' && recipeId === 'burger') {
        const sandwich = group.getObjectByName('sandwich');
        if (sandwich) {
          sandwich.geometry.computeBoundingBox();
          sandwich.scale.setScalar(scale);
          propsLayer.add(sandwich);
          sandwiches.set(unit.id, sandwich);
        }
      }
      if(unit.state==='washing')for(let i=0;i<3;i++)sphere(group,0.035,palette.white,(i-1)*0.06,0.08,0.02);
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
      if (wallsDirty) batches.replace('architecture', walls, skipContents);
      if (furnishingsDirty) {
        chairs.length = 0;
        for (const items of upholstery.values()) chairs.push(...items);
        syncChairs = batches.repeat('seating', upholstery);
        contactField(occlusion.image, game.objects, objects);
        occlusion.needsUpdate = true;
        batches.replace('furnishings', furnishings, skipContents);
      }
      if (appliancesDirty) batches.replace('appliances', appliances, skipContents);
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
    group.traverse(node=>{if(node.geometry){node.geometry=node.geometry.clone();geometries.add(node.geometry);}});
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
        ghost.position.set(cell.x+0.5,height,cell.z+0.5);ghost.rotation.y=angle(doorHost?host.rotation:supportHost?supportHost.rotation:rotation);
        if(tool.type==='HIRE')updateCharacter(ghost,{snap:true,support:(x,z)=>surfaceHeight(x-0.5,z-0.5)});
        if(['painting','clock'].includes(tool.itemType)){
          positionWallArt(ghost,{type:tool.itemType,x:cell.x,z:cell.z,rotation});
          const wall=objects.get(ghost.userData.hostWallId);ghost.visible=ghost.visible&&(!wall||wall.scale.y>0.5);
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
    const pan=event.button===1||event.shiftKey||(event.pointerType==='touch'&&!tool),startCell=pick(event);
    const stroke=event.button===0&&!pan&&startCell&&(tool?.type==='FLOOR'||(tool?.type==='PLACE'&&['wall','window'].includes(tool.itemType)));
    drag={x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,button:event.button,pointerId:event.pointerId,moved:false,pan,stroke,startCell,endCell:startCell};
    canvas.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if(drag&&drag.pointerId!==event.pointerId)return;
    if(drag) {
      const dx = event.clientX - (drag.moved ? drag.lastX : drag.x), dy = event.clientY - (drag.moved ? drag.lastY : drag.y);
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>5)drag.moved=true;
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
    autoFrame = false;
    const old = zoomLevel, rect = canvas.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    zoomLevel = clamp(old * Math.exp(-delta * 0.001), 0.55, 7.5);
    if (following) updateCamera();
    else panByPixels(event.clientX - rect.left - width / 2, event.clientY - rect.top - height / 2, 25 / height * (1 / old - 1 / zoomLevel));
    onPointerMove(event);
  }
  function onDoubleClick(event) {
    if (tool || event.button || event.shiftKey) return;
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

  function follow(id) {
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
  function frameRoom() {
    follow(null);
    target.set(12, 0.81, 11.5);
    view = 'isometric'; wallMode = 'cutaway'; autoFrame = true;
    azimuth = home.azimuth; elevation = home.pitch;
    zoomLevel = Math.min(home.zoom, 1.36 * width / height);
    updateCamera(); updateHoverVisual();
  }
  function updateCamera() {
    needsRender = true;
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
      const normalX=Math.sin(angle(d.rotation)), normalZ=Math.cos(angle(d.rotation));
      const inFront=Math.abs(normalX)>0.7 ? (d.x+0.5-target.x)*(camera.position.x-target.x)>0 : (d.z+0.5-target.z)*(camera.position.z-target.z)>0;
      const scale = wallMode === 'low' || (wallMode === 'cutaway' && (view === 'top' || inFront)) ? 0.13 : 1;
      if (group.scale.y !== scale) { group.scale.y = scale; wallsDirty = true; }
    }
    for(const group of objects.values()) {
      if(!['painting','clock'].includes(group.userData.data.type)) continue;
      const host=objects.get(group.userData.hostWallId);
      const visible = !host || host.scale.y > 0.5;
      if (group.visible !== visible) { group.visible = visible; wallsDirty = true; }
    }
  }
  function resize() {
    ({ width, height } = resizeViewport(renderer, container, false));
    if (autoFrame) zoomLevel = Math.min(home.zoom, 1.36 * width / height);
    updateCamera();
  }
  const observer=new ResizeObserver(resize);observer.observe(container);resize();

  const thumbnailScene=new THREE.Scene();thumbnailScene.background=new THREE.Color('#dedfda');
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
    const asset=new THREE.Group(),size=160;let shadowMaterial=null;
    try{
      asset.add(createAsset());
      thumbnailScene.add(asset);asset.updateMatrixWorld(true);
      const framedAsset=portrait?asset.children[0].userData.body:asset;
      let bounds=portrait?characterBounds(asset.children[0]):new THREE.Box3().setFromObject(framedAsset);asset.position.y-=bounds.min.y;asset.updateMatrixWorld(true);bounds=portrait?characterBounds(asset.children[0]):new THREE.Box3().setFromObject(framedAsset);
      if(portrait)bounds.min.y=Math.max(bounds.min.y,bounds.max.y-0.60);
      const center=bounds.getCenter(new THREE.Vector3()),extent=bounds.getSize(new THREE.Vector3()),span=Math.max(extent.x,extent.y,extent.z,0.5);
      if(!portrait){shadowMaterial=new THREE.MeshBasicMaterial({color:'#6f746c',transparent:true,opacity:0.13,depthWrite:false});const shadow=addMesh(asset,new THREE.CircleGeometry(Math.max(extent.x,extent.z)*0.42,24),shadowMaterial,center.x,-asset.position.y-0.012,center.z);shadow.rotation.x=-Math.PI/2;}
      const iconCamera=new THREE.OrthographicCamera(-2,2,2,-2,0.1,100);iconCamera.position.copy(center).add((portrait?new THREE.Vector3(0.5,0.25,4.5):new THREE.Vector3(3.6,2.8,4.5)).multiplyScalar(span));iconCamera.lookAt(center);iconCamera.updateMatrixWorld(true);
      let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
      for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
        const point=new THREE.Vector3(x,y,z).applyMatrix4(iconCamera.matrixWorldInverse);minX=Math.min(minX,point.x);maxX=Math.max(maxX,point.x);minY=Math.min(minY,point.y);maxY=Math.max(maxY,point.y);
      }
      const half=Math.max(maxX-minX,maxY-minY)*0.62,cx=(minX+maxX)/2,cy=(minY+maxY)/2;
      iconCamera.left=cx-half;iconCamera.right=cx+half;iconCamera.top=cy+half;iconCamera.bottom=cy-half;iconCamera.updateProjectionMatrix();
      if(!thumbnailTarget){thumbnailTarget=new THREE.WebGLRenderTarget(size,size,{depthBuffer:true,samples:4});thumbnailTarget.texture.colorSpace=THREE.SRGBColorSpace;}
      renderer.autoClear=true;renderer.shadowMap.enabled=false;renderer.setRenderTarget(thumbnailTarget);renderer.setScissorTest(false);renderer.setClearColor('#dedfda',1);renderer.render(thumbnailScene,iconCamera);
      const pixels=new Uint8Array(size*size*4);renderer.readRenderTargetPixels(thumbnailTarget,0,0,size,size,pixels);
      const output=document.createElement('canvas');output.width=size;output.height=size;const context=output.getContext('2d');if(!context)throw new Error('A 2D canvas is unavailable for the catalog preview.');
      const image=context.createImageData(size,size);for(let row=0;row<size;row++)image.data.set(pixels.subarray((size-1-row)*size*4,(size-row)*size*4),row*size*4);context.putImageData(image,0,0);
      const url=output.toDataURL('image/png');thumbnailCache.set(key,url);return url;
    }catch(error){console.warn(`Catalog preview could not render ${key}.`,error);thumbnailCache.set(key,null);return null;}
    finally{
      thumbnailScene.remove(asset);clearChildren(asset);shadowMaterial?.dispose();
      renderer.autoClear=saved.autoClear;renderer.shadowMap.enabled=saved.shadows;renderer.setClearColor(saved.clear,saved.alpha);renderer.setViewport(saved.viewport);renderer.setScissor(saved.scissor);renderer.setScissorTest(saved.scissorTest);renderer.setRenderTarget(saved.target,saved.face,saved.mip);
    }
  }

  function draw(dt) {
    if (disposed || (!needsRender && !game?.speed)) return;
    refreshGeometry();
    needsRender = false;
    dt = Math.min(dt, 0.1);
    if (game) animateService(dt * game.speed);
    contacts.draw(actors, groundAt, chairs);
    if (following) {
      const person = people.get(following);
      if (!person) frameRoom();
      else if (Math.abs(target.x - person.position.x) + Math.abs(target.z - person.position.z) > 0.0001) {
        const blend = game.speed ? 1 - Math.exp(-dt * 14) : 1;
        target.x += (person.position.x - target.x) * blend;
        target.z += (person.position.z - target.z) * blend;
        updateCamera(); refreshGeometry();
      }
    }
    renderer.render(scene, camera);
  }

  return {
    draw, follow, frameRoom,
    update(nextGame, layout = true, stepping = false) {
      if(disposed)return;
      const replaced=game&&game!==nextGame;game=nextGame;
      needsRender = true;
      if (layout || replaced) {
        syncLand(); syncFloors(); syncObjects(); updateCutaway();
      } else if (view === 'hygiene') syncFloors();
      syncDishwashers(); syncPeople(replaced); syncTableProps(); syncSupplies(); syncService(replaced);
      if (stepping) {
        // Run the pose through the same arrival and turn as a playing quarter
        // second. Draw only the endpoint. The simulation stays paused.
        animateService(0.25, game.accumulator, false);
      }
      if (replaced) frameRoom();
      if (layout || replaced || tool || hoveredId) updateHoverVisual();
    },
    setTool(nextTool) { if (following && nextTool) follow(null); onCancel();tool=nextTool;rebuildGhost();canvas.style.cursor=tool?'crosshair':'default';updateHoverVisual(); },
    setRotation(value) { rotation=Number(value)||0;updateHoverVisual(); },
    setView(nextView) { view=['top','decor','hygiene'].includes(nextView)?nextView:'isometric';floorSignature='';syncFloors();updateCamera(); },
    setWallMode(nextMode){wallMode=['full','cutaway','low'].includes(nextMode)?nextMode:'full';updateCamera();updateHoverVisual();},
    pan(dx,dz){if(following)follow(null);target.x=clamp(target.x+(Number(dx)||0),-4,28);target.z=clamp(target.z+(Number(dz)||0),-4,28);updateCamera();},
    rotate(delta) { azimuth+=Number(delta)||0;updateCamera(); },
    zoom(delta) { autoFrame=false;zoomLevel=clamp(zoomLevel*Math.exp(Number(delta)||0),0.55,7.5);updateCamera(); },
    resize,
    thumbnail,
    personThumbnail,
    screenPosition(x,z) { const p=new THREE.Vector3(x+0.5,surfaceHeight(x,z),z+0.5).project(camera);return clientPoint(p, { left: 0, top: 0, width, height }); },
    dispose() {
      if(disposed)return;disposed=true;observer.disconnect();onCancel();batches.dispose();hearth.dispose();contacts.dispose();releaseSky();
      for(const[name,fn]of Object.entries(listeners))canvas.removeEventListener(name,fn);
      for(const character of characters)character.userData.disposeCharacter();characters.clear();
      for(const geometry of geometries)geometry.dispose();for(const mat of materials.values())mat.dispose();for(const texture of textures)texture.dispose();
      hoverOutline.geometry.dispose();hoverOutline.material.dispose();thumbnailTarget?.dispose();thumbnailCache.clear();renderer.dispose();renderer.forceContextLoss();canvas.remove();
      objects.clear();people.clear();floorMeshes.clear();tableProps.clear();stockProps.clear();wareProps.clear();sandwiches.clear();
    },
  };
}
