// AssetLoader.js — envoltura de GLTFLoader con caché (dueño: core)
// No se usa en el prototipo; queda lista para cargar modelos .glb (p. ej. exportados de Meshy).
//   const loader = new AssetLoader();
//   const estatua = await loader.load('assets/models/estatua.glb'); scene.add(estatua);

export class AssetLoader {
  constructor() {
    this.cache = new Map();
    this._loader = null;
  }

  async _getLoader() {
    if (!this._loader) {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      this._loader = new GLTFLoader();
    }
    return this._loader;
  }

  /** Devuelve un clon de la escena del .glb (las geometrías/materiales se comparten entre clones). */
  async load(url, { shadows = true } = {}) {
    if (!this.cache.has(url)) {
      this.cache.set(url, (async () => {
        const loader = await this._getLoader();
        const gltf = await loader.loadAsync(url);
        gltf.scene.traverse((o) => {
          if (o.isMesh) { o.castShadow = shadows; o.receiveShadow = shadows; }
        });
        return gltf;
      })());
    }
    const gltf = await this.cache.get(url);
    const obj = gltf.scene.clone(true);
    obj.userData.animations = gltf.animations;
    return obj;
  }
}
