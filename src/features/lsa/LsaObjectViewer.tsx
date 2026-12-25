import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildLsaModel } from './buildLsaModel';
import { lsaModels, type LsaModel } from './lsaModels';

function createViewer(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, .001, 50);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minDistance = .7;
  orbit.maxDistance = 6;
  const sun = new T.DirectionalLight(0xfff2df, .85);
  sun.position.set(-3, 5, 4);
  const rim = new T.DirectionalLight(0xaccfff, .53);
  rim.position.set(-4, 3, -3);
  scene.add(sun, rim, new T.HemisphereLight(0xfffaff, 0xb9cbe8, .45));
  let mesh: ReturnType<typeof buildLsaModel> | undefined;
  const paint = () => renderer.render(scene, camera);
  function reset() {
    camera.position.set(.9, .53, 2.45);
    orbit.update();
    paint();
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.zoom = Math.min(1, camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    paint();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  orbit.addEventListener('change', paint);
  function clear() {
    if (mesh) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return {
    show(kind: LsaModel) {
      clear();
      mesh = buildLsaModel(kind);
      const size = mesh.geometry.boundingBox!.getSize(new T.Vector3());
      const scale = 1 / Math.max(size.x,size.y,size.z);
      mesh.scale.setScalar(scale);
      mesh.position.y = -size.y * scale / 2;
      scene.add(mesh);
      reset();
    },
    reset,
    zoom(factor: number) { camera.position.multiplyScalar(factor); orbit.update(); },
    turn(angle: number) { camera.position.applyAxisAngle(new T.Vector3(0,1,0), angle); orbit.update(); },
    dispose() {
      observer.disconnect();
      orbit.removeEventListener('change', paint);
      orbit.dispose();
      clear();
      renderer.dispose();
      // StrictMode can reattach the viewer to this same live canvas.
      if (!canvas.isConnected) renderer.forceContextLoss();
    },
  };
}

export default function LsaObjectViewer({ kind }: { kind: LsaModel }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | undefined>(undefined);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    try {
      if (!window.WebGLRenderingContext) { setUnavailable(true); return; }
      viewer.current = createViewer(canvas.current!);
    } catch { setUnavailable(true); }
    return () => { viewer.current?.dispose(); viewer.current = undefined; };
  }, []);
  useEffect(() => { viewer.current?.show(kind); }, [kind]);
  if (unavailable) return <p role="status">Vue 3D indisponible sur cet appareil. {lsaModels[kind]}</p>;
  return <div className="qhse-ship-stage lsa-object-view">
    <canvas ref={canvas} tabIndex={0} aria-label={'Modèle 3D · ' + lsaModels[kind]}
      onKeyDown={event => {
        switch (event.key) {
          case 'ArrowLeft': viewer.current?.turn(-Math.PI/8); break;
          case 'ArrowRight': viewer.current?.turn(Math.PI/8); break;
          case 'Home': viewer.current?.reset(); break;
          default: return;
        }
        event.preventDefault();
      }} />
    <div className="qhse-ship-tools">
      <button type="button" aria-label="Zoom avant" onClick={() => viewer.current?.zoom(.8)}><Plus size={18}/></button>
      <button type="button" aria-label="Zoom arrière" onClick={() => viewer.current?.zoom(1.25)}><Minus size={18}/></button>
      <button type="button" aria-label="Réinitialiser la vue" onClick={() => viewer.current?.reset()}><RotateCcw size={18}/></button>
    </div>
  </div>;
}
