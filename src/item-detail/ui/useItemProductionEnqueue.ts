import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

type EnqueuePayload = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op: "production.enqueue";
	}
>["payload"];

export namespace useItemProductionEnqueue {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly selection: EnqueuePayload["selection"];
	}

	export interface Output {
		readonly enqueueFn: (origin: EnqueuePayload["origin"]) => void;
		readonly pending: boolean;
	}
}

/** Owns one enqueue settlement; presentation retirement cannot cancel an admitted mutation. */
export const useItemProductionEnqueue = ({
	ownerItemId,
	selection,
}: useItemProductionEnqueue.Props): useItemProductionEnqueue.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	// Default retains one owner-level settlement when its projected execution changes.
	const productionUid = selection.kind === "production" ? selection.productionUid : undefined;
	const commandAtom = useMemo(
		() =>
			Atom.fn((payload: EnqueuePayload) =>
				requestGameWorkerFx({
					game,
					request: {
						op: "production.enqueue",
						payload,
					},
				}).pipe(Effect.uninterruptible),
			),
		[
			game.sessionId,
			ownerItemId,
			selection.kind,
			productionUid,
		],
	);
	const [result, submitFn] = useAtom(commandAtom);
	// A typed admission rejection is ordinary; defects still reach the mounted error boundary.
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	const enqueueFn = useCallback(
		(origin: EnqueuePayload["origin"]) => {
			// Read the Atom before React publishes the first click's waiting result.
			if (ownerItemId === undefined || registry.get(commandAtom).waiting) return;
			submitFn({
				origin,
				ownerItemId,
				selection,
			});
		},
		[
			commandAtom,
			registry,
			submitFn,
			ownerItemId,
			selection.kind,
			productionUid,
		],
	);
	return {
		enqueueFn,
		pending: result.waiting,
	};
};
