/** Marks Game's backend in the shared process slot; registry identity survives separate main and Start bundles. */
export const GameLocalBackendBrand: unique symbol = Symbol.for("serakki.game-local-backend");
