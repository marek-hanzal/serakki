import { Context, type Effect, type Result } from "effect";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import type { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { StripeError } from "~/stripe/error/StripeError";
import type { CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";

/** One admitted document's presentation reads; this capability grants no product access. */
export interface MyCatalog {
	readonly readFx: Effect.Effect<MyCatalog.Snapshot>;
	/** Shares the existing account projection without acquiring public catalogs. */
	readonly readEntitlementsFx: Effect.Effect<readonly EntitlementSchema.Type[], EntitlementError>;
	/** Reconciles ownership and clears public projections; the reader/Atom owns pending cancellation. */
	readonly refreshFx: Effect.Effect<void, EntitlementError>;
	readonly invalidateFx: Effect.Effect<void>;
	readonly createCheckoutFx: (
		input: CheckoutRequestSchema.Type,
	) => Effect.Effect<CheckoutSchema.Type, StripeError>;
}

export namespace MyCatalog {
	export type Source =
		| {
				readonly url: string;
				readonly status: "ready";
				readonly catalog: PackCatalogSchema.Type;
		  }
		| {
				readonly url: string;
				readonly status: "error";
		  };

	export interface Snapshot {
		readonly sources: readonly Source[];
		readonly products: Result.Result<readonly ProductSchema.Type[], StripeError>;
		readonly entitlements: Result.Result<readonly EntitlementSchema.Type[], EntitlementError>;
	}
}

export const MyCatalog = Context.Service<MyCatalog>("serakki/MyCatalog");
