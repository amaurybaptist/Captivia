'use client';

import { NativeWelcome } from '@/components/guest/NativeWelcome';
import { NativeBridgeEffects } from './NativeBridge';

/** App installée : premier lancement sans session (essai proposé), liens universels, rappels, bouton retour. */
export default function NativeParts() {
  return (
    <>
      <NativeWelcome />
      <NativeBridgeEffects />
    </>
  );
}
