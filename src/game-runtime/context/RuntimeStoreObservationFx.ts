import { Context, type Cause, type Effect } from "effect";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";

/** Optional comparison at the original write boundary; it has no authority over TS commits. */
export const RuntimeStoreObservationFx = Context.Reference<
	RuntimeStoreObservationFx.Service | undefined
>("RuntimeStoreObservationFx", {
	defaultValue: () => undefined,
});

export namespace RuntimeStoreObservationFx {
	export type Attempt =
		| {
				readonly kind: "inactive";
		  }
		| {
				readonly kind: "active";
				readonly committedFn: (
					next: CommittedTransitionSchema.Type,
					result: unknown,
					identityCursor: number,
				) => void;
				readonly failedFn: (cause: Cause.Cause<unknown>, identityCursor: number) => void;
		  };
	export interface Service {
		readonly beginFx: (
			before: CommittedTransitionSchema.Type,
			identityCursor: number,
		) => Effect.Effect<Attempt>;
	}
}
