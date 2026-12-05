export const globeVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

export const globeFragment = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform sampler2D uNight;
  uniform sampler2D uRelief;
  uniform sampler2D uElevation;
  uniform vec3 uSun;
  uniform vec3 uSurvivor;
  uniform float uReliefOn;
  uniform float uNightOn;
  uniform float uSolar;
  uniform float uLights;
  uniform float uIceLine;
  uniform float uSeaLevel;
  uniform float uSurvivorOn;

  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  void main() {
    vec3 n0 = normalize(vNormalW);
    vec3 up = abs(n0.y) > 0.995 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 east = normalize(cross(up, n0));
    vec3 north = cross(n0, east);

    // terrain normals, built in the local tangent frame
    vec4 rel = texture2D(uRelief, vUv);
    vec3 nTex = rel.xyz * 2.0 - 1.0;
    vec3 nRelief = normalize(east * nTex.x + north * nTex.y + n0 * nTex.z);
    vec3 n = normalize(mix(n0, nRelief, uReliefOn));
    float ocean = mix(0.0, rel.a, uReliefOn);

    vec3 albedo = texture2D(uAlbedo, vUv).rgb;

    // real elevation in metres drives the coastline of the chosen sea level
    float elevation = texture2D(uElevation, vUv).r;
    float flood = 1.0 - smoothstep(uSeaLevel - 4.0, uSeaLevel + 4.0, elevation);
    if (uSeaLevel < 1.0) flood = 0.0;

    // snow line: latitude threshold with a ragged, noisy edge
    float lat = degrees(asin(clamp(n0.y, -1.0, 1.0)));
    float jag = sin(vUv.x * 63.0) * 1.8 + sin(vUv.x * 151.0 + 2.1) * 1.1 + sin(vUv.x * 311.0 + 4.2) * 0.6;
    float band = 1.0 - smoothstep(uIceLine - 2.0, uIceLine + 2.0, abs(lat) + jag);
    band = max(band, 1.0 - step(0.5, uIceLine)); // snowball: no ragged hole at the equator
    if (uIceLine <= 0.6) band = 1.0;
    float snow = clamp(band, 0.0, 1.0);

    vec3 ground = mix(albedo, vec3(0.86, 0.91, 0.97), snow * 0.92);
    ground = mix(ground, vec3(0.012, 0.055, 0.085), flood * 0.9);

    vec3 sunDir = normalize(uSun);
    float solar = dot(n0, sunDir);
    float day = smoothstep(-0.06, 0.16, solar);
    float direct = max(dot(n, sunDir), 0.0) * uSolar;

    vec3 color = ground * (0.022 + direct * 1.2);
    color += vec3(0.012, 0.03, 0.055) * (1.0 - day);

    // city lights, dimmed by the surviving population
    float night = 1.0 - smoothstep(-0.22, 0.04, solar);
    vec3 lights = texture2D(uNight, vUv).rgb * uLights;
    color += lights * night * uNightOn * 1.7;

    // the last human: a single warm point on the night side
    float survivor = pow(max(dot(n0, normalize(uSurvivor)), 0.0), 4000.0) * uSurvivorOn;
    color += vec3(1.0, 0.62, 0.24) * survivor * 2.0;

    vec3 viewDir = normalize(cameraPosition - vWorld);
    vec3 halfVec = normalize(sunDir + viewDir);
    float spec = pow(max(dot(n, halfVec), 0.0), 120.0) * ocean * day * uSolar * (1.0 - snow);
    color += vec3(1.0, 0.9, 0.76) * spec * 1.5;

    float fresnel = pow(1.0 - max(dot(n0, viewDir), 0.0), 5.0);
    color += vec3(0.06, 0.26, 0.46) * fresnel * ocean * (0.12 + day * 0.7) * (1.0 - snow);

    float rim = pow(1.0 - max(dot(n0, viewDir), 0.0), 4.0);
    color += vec3(0.16, 0.42, 0.82) * rim * day * 0.7 * uSolar;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export const atmosphereVertex = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const atmosphereFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uIntensity;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p) * 1.55;
    float band = 1.0 - smoothstep(1.0, 1.52, d);
    float glow = pow(band, 3.0);
    if (glow <= 0.0005) discard;

    vec3 world = normalize(uRight * p.x + uUp * p.y);
    float day = smoothstep(-0.25, 0.55, dot(world, normalize(uSun)));
    vec3 color = mix(vec3(0.04, 0.13, 0.3), vec3(0.33, 0.62, 1.0), day);

    gl_FragColor = vec4(color * glow * uIntensity, glow * uIntensity);
  }
`
