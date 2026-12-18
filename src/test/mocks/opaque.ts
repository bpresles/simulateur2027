/**
 * Valeur factice opaque de type T pour les tests unitaires qui ne regardent que la circulation des données :
 * les fonctions du domaine sont simulées, le contenu n'est jamais lu.
 */
export const opaque = <T>(label: string): T => ({ __opaque: label }) as unknown as T
