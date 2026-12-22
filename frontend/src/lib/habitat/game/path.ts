/** Adresse du jeu, sans rien importer : le composant d'entrée du quiz reste léger. */
export const GAME_PATH = '/jeu/habitat';
/** La partie ouverte est dans l'adresse : recharger la page y revient, « Précédent » en sort. */
export const PLAY_HREF = { daily: `${GAME_PATH}?partie=jour`, free: `${GAME_PATH}?partie=libre` } as const;
