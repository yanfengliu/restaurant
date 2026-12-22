import * as THREE from 'three';

// Resolve the multisampled HDR room once. Estimate nearby light blocked by
// the scene at half resolution, then reject samples across silhouettes while
// gathering the result back at native resolution. No history, jitter in
// time or motion vectors. Stopping and cutting the camera are instantaneous.
const vertexShader = `
  void main() { gl_Position = vec4(position.xy, 0., 1.); }
`;

const common = `
  uniform highp sampler2D depth;
  uniform vec2 size;
  uniform vec2 pixel;
  uniform vec2 lens;
  uniform bool perspective;

  // Positive camera-space distance in metres. Recover it using the actual
  // projection rather than inferring a near/far range from scene geometry.
  float distanceAt(vec2 p) {
    ivec2 t = ivec2(clamp(p, vec2(0.), size - 1.));
    float d = 2. * texelFetch(depth, t, 0).r - 1.;
    return perspective ? lens.y / (d + lens.x) : (lens.y - d) / lens.x;
  }
  float origin() { return perspective ? 0. : 42.; }
  float scaleAt(float z) { return perspective ? z * pixel.y : pixel.y; }
`;

const gather = common + `
  vec3 point(vec2 p, float distance) {
    return vec3((p + .5 - .5 * size) * pixel * (perspective ? distance : 1.), -distance);
  }
  // Choose a one-sided derivative on the same object at depth edges.
  vec3 edge(vec2 p, vec2 stepBy, vec3 pos) {
    float a = distanceAt(p + stepBy), b = distanceAt(p - stepBy);
    return abs(a + pos.z) < abs(b + pos.z)
      ? point(p + stepBy, a) - pos : pos - point(p - stepBy, b);
  }

  void main() {
    vec2 p = floor(gl_FragCoord.xy) * 2.;
    float d = distanceAt(p);
    if (d > (perspective ? 30. : 74.)) {
      gl_FragColor = vec4(0., d - origin(), 0., 0.);
      return;
    }
    vec3 pos = point(p, d);
    vec3 x = edge(p, vec2(1.,0.), pos);
    vec3 y = edge(p, vec2(0.,1.), pos);
    vec3 n = cross(x, y);
    n /= max(1.e-10, length(n));
    float pixelSize = scaleAt(d);
    float range = min(.39, pixelSize * 94.);
    float radius = max(3., range / pixelSize);
    float bias = max(.00066, .236 * pixelSize);
    // Stable screen pattern. A ray contributes only its highest weighted
    // horizon. The metric falloff suppresses distant faces behind edges.
    float seed = fract(52.982 * fract(dot(p, vec2(.033555, .002919))));
    float arc = .785398 * seed;
    vec2 ray = vec2(cos(arc), sin(arc));
    float result = 0.;
    for (int i = 0; i < 8; ++i) {
      float horizon = .0;
      for (int j = 0; j < 3; ++j) {
        float t = (float(j) + .48 + .48 * seed) / 3.;
        vec2 q = p + round(ray * (1.1 + radius * t * t));
        vec3 delta = point(q, distanceAt(q)) - pos;
        float sq = dot(delta, delta);
        float influence = max(0., 1. - sq / (range * range));
        float shadow = (dot(n, delta) - bias) * inversesqrt(max(sq, 1.e-10));
        horizon = max(horizon, (shadow - .069) * influence);
      }
      result += horizon * (1.16 - .16 * horizon);
      ray = mat2(.707107, .707107, -.707107, .707107) * ray;
    }
    vec2 slope = clamp(-vec2(x.z, y.z), -pixelSize * 3., pixelSize * 3.);
    gl_FragColor = vec4(result * .125, d - origin(), slope);
  }
`;

const present = common + `
  uniform highp sampler2D image;
  uniform highp sampler2D lobes;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    float d = distanceAt(vec2(p));
    vec3 radiance = texelFetch(image, p, 0).rgb;
    float sum = 0., weight = .017;
    ivec2 extent = textureSize(lobes, 0) - 1;
    float tolerance = .0039 + scaleAt(d) * 1.52;
    for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
      ivec2 coord = clamp(p / 2 + ivec2(i,j), ivec2(0), extent);
      vec4 data = texelFetch(lobes, coord, 0);
      vec2 offset = vec2(p - coord * 2);
      float depthGap = abs(d - origin() - data.g - dot(data.ba, offset));
      float profile = max(0., 1. - depthGap / tolerance);
      float w = profile * profile * max(0., 1. - .082 * dot(offset, offset));
      sum += data.r * w;
      weight += w;
    }
    float ao = clamp(sum / weight, 0., .78);
    vec3 light = exp(-ao * vec3(1.36, 1.55, 1.78));
    // Keep the energy of lamps, the blue flame and bright metal glints.
    vec3 keep = smoothstep(vec3(1.04), vec3(3.), radiance);
    gl_FragColor = vec4(radiance * mix(light, vec3(1.), keep), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function supportsHDR(renderer) {
  const gl = renderer.getContext();
  if (!renderer.extensions.has('EXT_color_buffer_float')) return false;
  const modes = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  return modes?.includes(4);
}

export function contactLight(renderer) {
  if (!supportsHDR(renderer)) return null;
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4, depthTexture: depth,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  const half = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: false,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  const uniforms = {
    size: { value: new THREE.Vector2() }, pixel: { value: new THREE.Vector2() },
    lens: { value: new THREE.Vector2() }, perspective: { value: false },
    depth: { value: depth }, image: { value: target.texture }, lobes: { value: half.texture },
  };
  const primitive = new THREE.BufferGeometry();
  primitive.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const identity = new THREE.Camera();
  function pass(fragmentShader) {
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
      depthTest: false, depthWrite: false, toneMapped: fragmentShader === present });
    const drawable = new THREE.Mesh(primitive, material);
    drawable.frustumCulled = false;
    return drawable;
  }
  const estimate = pass(gather), resolve = pass(present);

  function begin(camera) {
    const { x, y } = renderer.getDrawingBufferSize(uniforms.size.value);
    if (x !== target.width || y !== target.height) {
      target.setSize(x, y);
      half.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    }
    const p = camera.projectionMatrix.elements;
    uniforms.pixel.value.set(2 / (x * p[0]), 2 / (y * p[5]));
    uniforms.lens.value.set(p[10], p[14]);
    uniforms.perspective.value = !!camera.isPerspectiveCamera;
    renderer.setRenderTarget(target);
  }
  function finish() {
    renderer.setRenderTarget(half);
    renderer.render(estimate, identity);
    renderer.setRenderTarget(null);
    renderer.render(resolve, identity);
  }
  function dispose() {
    estimate.material.dispose(); resolve.material.dispose(); primitive.dispose();
    target.dispose(); half.dispose();
  }
  return { begin, finish, dispose };
}
