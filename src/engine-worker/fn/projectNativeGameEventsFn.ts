import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { fromRuntimeItemFn } from "~/game-persistence/fn/fromRuntimeItemFn";

/** Native facts retain terminal dynamic state; the host catalog owns authored Item definitions. */
export const projectNativeGameEventsFn = (events: readonly GameEventSchema.Type[]) =>
	events.map((event) =>
		event.type === "item:removed"
			? {
					...event,
					snapshot: fromRuntimeItemFn(event.snapshot),
				}
			: event,
	);
