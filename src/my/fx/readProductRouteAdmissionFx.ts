import { Effect, Option } from "effect";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";

/** Cloud entry reads current SQL grants, independently of the account's display cache. */
export const readProductRouteAdmissionFx = (edition: "mini" | "serakki", fetchFn: typeof fetch) =>
	Effect.map(readHttpEntitlementsFx(fetchFn), (entitlements) =>
		entitlements.some(({ feature }) => feature === edition)
			? Option.some({
					entitlements,
				})
			: Option.none(),
	);
