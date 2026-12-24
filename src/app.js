import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const canvas = document.querySelector('canvas.webgl');
let mixer;
let sunsetMesh = null;
let pendingUpdate = false;
const clock = new THREE.Clock();

// scene
const scene = new THREE.Scene();

// light
const ambients = new THREE.AmbientLight(0xffffff, 2);
const dLight = new THREE.DirectionalLight(0xffffff, 3);
dLight.position.set(0.1, 5, 0);
dLight.castShadow = true;

scene.add(ambients, dLight);
dLight.shadow.camera.left = -10;
dLight.shadow.camera.right = 10;
dLight.shadow.camera.top = 10;
dLight.shadow.camera.bottom = -10;
dLight.shadow.camera.near = 0.5;
dLight.shadow.camera.far = 100;
dLight.shadow.camera.updateProjectionMatrix();

const site = "https://bradorabstractart.com";
const textureLoader = new THREE.TextureLoader();
textureLoader.setCrossOrigin('anonymous');

async function applyVisitorPicture() {
  if (!sunsetMesh) {
    pendingUpdate = true;
    return;
  }
  pendingUpdate = false;

  try {
    // 1. Get the newest museum entry (cache-busted with timestamp)
    const entries = await fetch(`${site}/wp-json/wp/v2/museum?per_page=1&_=${Date.now()}`, {
      cache: 'no-store'
    }).then(r => r.json());
    if (!entries.length) return;

    const imageField = entries[0].acf?.image;
    if (!imageField) return; // Safely exit if null or empty (prevents null.ID crash)

    let imageUrl;
    if (typeof imageField === 'string' && imageField.startsWith('http')) {
      // Guest / Mobile upload saved as a direct URL
      const separator = imageField.includes('?') ? '&' : '?';
      imageUrl = `${imageField}${separator}_=${Date.now()}`;
    } else {
      // Logged-in upload saved as an Attachment ID or object
      const imageId = typeof imageField === 'object' ? imageField.ID : imageField;
      if (!imageId) return;
      imageUrl = `${site}/wp-json/artgallery/v1/image/${imageId}?_=${Date.now()}`;
    }

    // 2. Put it on the mesh called pPlane1 (mobile-safe WebGL settings)
    textureLoader.load(
      imageUrl,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.flipY = false;
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;

        sunsetMesh.traverse((child) => {
          if (child.isMesh && child.name === "pPlane1") {
            const oldMap = child.material.map;

            texture.repeat.set(1, oldMap ? oldMap.repeat.y : 1);
            texture.offset.set(0, oldMap ? oldMap.offset.y : 0);
            texture.needsUpdate = true;

            if (oldMap) oldMap.dispose();
            child.material = child.material.clone();
            child.material.map = texture;
            child.material.needsUpdate = true;
          }
        });
      },
      undefined,
      (err) => console.error("TextureLoader failed:", err)
    );

  } catch (err) {
    console.error("Visitor picture failed:", err);
  }
}

// 3D museum
const loader = new GLTFLoader();
loader.load(
  import.meta.env.BASE_URL + '12345.glb',
  (gltf) => {
    const model = gltf.scene;
    scene.add(model);
    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(gltf.animations[0]).play();
    }
  },
  undefined,
  (error) => console.error('An error happened', error)
);

loader.load(
  import.meta.env.BASE_URL + 'uploadmesh.glb',
  (gltf) => {
    sunsetMesh = gltf.scene;
    scene.add(sunsetMesh);
    applyVisitorPicture(); // Load latest on startup
  },
  undefined,
  (error) => console.error('An error happened', error)
);

// Listen for upload notification from the parent WordPress page
window.addEventListener('message', (event) => {
  if (event.data === 'update-painting') {
    applyVisitorPicture();
  }
});

// camera
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.z = 7;
scene.add(camera);

// renderer
const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

// resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// controls
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

// animate
const animate = () => {
  const delta = clock.getDelta();
  if (mixer) mixer.update(delta);

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
};
animate();
