/** Ressources 3D partagées par la scène et ses structures : libérées avec le composant qui les demande. */
import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { RepeatWrapping, SRGBColorSpace, TextureLoader, type BufferGeometry, type Texture } from 'three';

export function useDisposable(build: () => BufferGeometry | null, key: string) {
  // La clé résume toutes les entrées de `build` : la géométrie ne se recalcule que si elle change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometry = useMemo(() => build(), [key]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry;
}

/** Sol photographié, répété ; `null` le temps du chargement. */
export function useGroundTexture(name: 'sand' | 'gravel' | 'forest') {
  const [loaded, setLoaded] = useState<{ name: string; texture: Texture } | null>(null);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    let active = true;
    const texture = new TextureLoader().load(`/textures/habitat/${name}.webp`, (image) => {
      image.wrapS = image.wrapT = RepeatWrapping;
      image.colorSpace = SRGBColorSpace;
      image.anisotropy = 4;
      image.needsUpdate = true;
      if (active) {
        setLoaded({ name, texture: image });
        invalidate();
      }
    });
    return () => {
      active = false;
      texture.dispose();
    };
  }, [name, invalidate]);
  return loaded?.name === name ? loaded.texture : null;
}
