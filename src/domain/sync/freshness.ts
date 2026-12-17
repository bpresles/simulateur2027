import { daysBetween } from '../shared/dates'

/** Ancienneté (jours) au-delà de laquelle les reports déclarés 2027 sont à revérifier. */
export const DECLARED_STALE_DAYS = 45

/** Âge en jours (arrondi) des matrices de reports déclarés, à la date du jour. */
export const declaredTransfersAgeDays = (updatedAt: string, today: string): number =>
  Math.round(daysBetween(updatedAt, today))
