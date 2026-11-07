import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** Canonical reads include identity; focused create/replace authoring values deliberately do not. */
export const readLineAuthoringFn = ({ uid: _uid, ...line }: ProductionLineSchema.Type) => line;
