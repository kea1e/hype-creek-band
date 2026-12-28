// Only the Three.js classes the sphere kit uses, so the click-loaded chunk tree-shakes the rest.
export {
  WebGLRenderer, Scene, PerspectiveCamera, AmbientLight, DirectionalLight, Group, BoxGeometry,
  BufferAttribute, MeshStandardMaterial, Mesh, Vector2, Vector3, Quaternion, Matrix4, Raycaster,
  Color, SRGBColorSpace, Texture, LinearMipmapLinearFilter, LinearFilter,
} from 'three';
