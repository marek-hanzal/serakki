import { Effect, Option } from "effect";
import { MyCatalog } from "../service/MyCatalog";

/** Read the admitted account projection without acquiring catalogs or product runtimes. */
export const readProductRouteAdmissionFx = (edition: "mini" | "serakki") =>
	Effect.map(
		Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
		(entitlements) =>
			entitlements.some(({ feature }) => feature === edition)
				? Option.some({
						entitlements,
					})
				: Option.none(),
	);
