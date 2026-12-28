import { RotateCcw, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AmbientLight, Box3, DirectionalLight, Mesh, OrthographicCamera, Scene, Vector3 } from 'three';
import { SVGRenderer } from 'three/examples/jsm/renderers/SVGRenderer.js';
import { createEquipmentSchematic } from './equipmentSchematic';
import './schematicPreview.css';

export const schematicOptions = [
  { value: 'pump', label: 'Pompe' },
  { value: 'valve', label: 'Vanne' },
  { value: 'engine', label: 'Moteur' },
  { value: 'generator', label: 'Groupe électrogène' },
  { value: 'tank', label: 'Réservoir' },
  { value: 'winch', label: 'Treuil' },
  { value: 'crane', label: 'Grue' },
  { value: 'switchboard', label: 'Tableau électrique' },
  { value: 'propeller', label: 'Hélice' },
  { value: 'rudder', label: 'Gouvernail' },
  { value: 'anchor', label: 'Ancre' },
  { value: 'light', label: 'Feu' },
  { value: 'antenna', label: 'Antenne' },
  { value: 'alarm', label: 'Alarme' },
  { value: 'ventilation', label: 'Ventilation' },
  { value: 'cooler', label: 'Échangeur' },
  { value: 'bollard', label: 'Bollard' },
  { value: 'shaft', label: 'Arbre de transmission' },
  { value: 'piping', label: 'Tuyauterie' },
  { value: 'cylinder', label: 'Vérin' },
  { value: 'battery', label: 'Batterie' },
  { value: 'filter', label: 'Filtre' },
  { value: 'liferaft', label: 'Radeau de sauvetage' },
  { value: 'gearbox', label: 'Réducteur-inverseur' },
  { value: 'horn', label: 'Avertisseur sonore' },
  { value: 'sensor', label: 'Pressostat' },
  { value: 'anode', label: 'Anode' },
  { value: 'hook', label: 'Crochet de remorquage' },
  { value: 'steering', label: 'Appareil à gouverner' },
  { value: 'nozzle', label: 'Tuyère' },
  { value: 'display', label: 'Afficheur de navigation' },
  { value: 'radio', label: 'Radio VHF' },
  { value: 'anemometer', label: 'Anémomètre' },
  { value: 'compass', label: 'Compas GPS' },
  { value: 'other', label: 'Autre équipement' },
] as const;

export type SchematicType = (typeof schematicOptions)[number]['value'];

// Render on demand. A second WebGL context is unnecessary while the ship is visible.
export function SchematicPreview({ type, name }: { type: string; name: string }) {
  const view = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const variant = schematicOptions.find(option => option.value === type);
  useEffect(() => {
    const host = view.current;
    if (!host) return;
    const scene = new Scene();
    const model = createEquipmentSchematic(variant?.value ?? 'other');
    const light = new DirectionalLight(0xffffff, 0.77);
    light.position.set(3, 5, 2);
    scene.add(model, new AmbientLight(0xffffff, 0.62), light);
    const bounds = new Box3().setFromObject(model);
    model.position.sub(bounds.getCenter(new Vector3()));
    const radius = bounds.getSize(new Vector3()).length() * 0.49;
    const camera = new OrthographicCamera(-1.5 * radius, 1.5 * radius, radius, -radius, 0.1, 40);
    const angle = 0.66 + step * Math.PI / 6;
    camera.position.set(8 * Math.sin(angle), 4, 8 * Math.cos(angle));
    camera.lookAt(0, 0, 0);
    const renderer = new SVGRenderer();
    renderer.setSize(300, 200);
    renderer.setPrecision(2);
    renderer.render(scene, camera);
    renderer.domElement.style.backgroundColor = 'transparent';
    host.replaceChildren(renderer.domElement);
    return () => {
      host.replaceChildren();
      model.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          node.material.dispose();
        }
      });
    };
  }, [variant, step]);
  return <figure className="hv-equipment-preview">
    <div>
      <button type="button" className="sp-button" aria-label="Tourner à gauche" onClick={() => setStep(s => s - 1)}>
        <RotateCcw size={16} aria-hidden />
      </button>
      <div ref={view} role="img" aria-label={'Schéma indicatif de ' + name} />
      <button type="button" className="sp-button" aria-label="Tourner à droite" onClick={() => setStep(s => s + 1)}>
        <RotateCw size={16} aria-hidden />
      </button>
    </div>
    <figcaption>{variant?.label ?? 'Équipement'} · Schéma indicatif, sans échelle ni emplacement confirmé.</figcaption>
  </figure>;
}
