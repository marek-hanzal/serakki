/** Marks Studio's backend in the shared process slot; registry identity survives separate main and Start bundles. */
export const StudioLocalBackendBrand: unique symbol = Symbol.for("serakki.studio-local-backend");
