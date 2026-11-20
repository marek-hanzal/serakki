import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

type StartPayload = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op: "production.start";
	}
>["payload"];

type DetailOrigin = Extract<
	GameWorkerProtocolSchema.Origin,
	{
		kind: "detail";
	}
>;

export namespace useItemProductionStart {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
	}

	export interface Output {
		readonly startFn: (origin: DetailOrigin, owner: BoardItemReference) => void;
		readonly pending: boolean;
	}
}

/** Owns one start settlement; presentation retirement cannot cancel an admitted mutation. */
export const useItemProductionStart = ({
	ownerItemId,
	productionUid,
}: useItemProductionStart.Props): useItemProductionStart.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const commandAtom = useMemo(
		() =>
			Atom.fn((payload: StartPayload) =>
				requestGameWorkerFx({
					game,
					request: {
						op: "production.start",
						payload,
					},
				}).pipe(Effect.uninterruptible),
			),
		[
			game.sessionId,
			ownerItemId,
			productionUid,
		],
	);
	const [result, submitFn] = useAtom(commandAtom);
	// A typed admission rejection is ordinary; defects still reach the mounted error boundary.
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	const startFn = useCallback(
		(origin: DetailOrigin, owner: BoardItemReference) => {
			// Read the Atom before React publishes the first click's waiting result.
			if (owner.itemId !== ownerItemId || registry.get(commandAtom).waiting) return;
			submitFn({
				origin,
				ownerItemId,
				ownerIdentity: {
					itemUid: owner.itemUid,
					location: owner.location,
				},
				productionUid,
			});
		},
		[
			commandAtom,
			registry,
			submitFn,
			ownerItemId,
			productionUid,
		],
	);
	return {
		startFn,
		pending: result.waiting,
	};
};
