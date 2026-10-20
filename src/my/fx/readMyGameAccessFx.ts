import { Effect } from "effect";
import { MyCatalog } from "../service/MyCatalog";

/** Profile and My Games share the document's cached runtime grants, never public catalogs. */
export const readMyGameAccessFx = Effect.flatMap(MyCatalog, (catalog) =>
	catalog.readEntitlementsFx.pipe(
		Effect.map((grants) => ({
			hasMini: grants.some(({ feature }) => feature === "mini"),
			hasSerakki: grants.some(({ feature }) => feature === "serakki"),
		})),
	),
);
