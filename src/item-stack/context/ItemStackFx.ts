import type { MergeTransportUnavailableError } from "~/item-merge/error/MergeTransportUnavailableError";
import type { PreviousSpaceUnavailableError } from "~/item-merge/error/PreviousSpaceUnavailableError";
import { Context, type Effect } from "effect";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { MergeRuntimeFx, MergeRuntimeError } from "~/item-merge/context/MergeRuntimeFx";

export namespace ItemStackFx {
	/** Nested Move/positioned outcomes settle transport admission before this boundary. */
	export type Error = Exclude<
		MergeRuntimeError,
		MergeTransportUnavailableError | PreviousSpaceUnavailableError
	>;
	export type Props = {
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly overflow?: "discard";
		readonly lineUid?: IdSchema.Type;
		readonly mergeActionId?: string;
	} & (
		| {
				readonly type: "stack";
				readonly itemUid: IdSchema.Type;
		  }
		| {
				readonly type: "restore";
		  }
	);
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly facts: readonly EngineFact[];
		readonly activatedItemId?: IdSchema.Type;
	}
}

/** Binds recursive Outcome Stack/Restore requests to their canonical runtime operations. */
export class ItemStackFx extends Context.Service<
	ItemStackFx,
	{
		readonly applyFx: (
			props: ItemStackFx.Props,
		) => Effect.Effect<
			ItemStackFx.Result,
			ItemStackFx.Error,
			GameConfigFx | RuntimeFx | MergeRuntimeFx | ItemStackFx
		>;
	}
>()("ItemStackFx") {}
