import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useMemo } from "react";
import { match } from "ts-pattern";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

type StartPayload = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op: "production.start";
	}
>["payload"];

export namespace useItemProductionStart {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly selection: StartPayload["selection"];
	}

	export interface Output {
		readonly startFn: (origin: StartPayload["origin"]) => void;
		readonly pending: boolean;
	}
}

/** Owns one start settlement; presentation retirement cannot cancel an admitted mutation. */
export const useItemProductionStart = ({
	ownerItemId,
	selection,
}: useItemProductionStart.Props): useItemProductionStart.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	// Default retains one owner-level settlement when its projected execution changes.
	const productionUid = match(selection)
		.with(
			{
				kind: "production",
			},
			(selection) => selection.productionUid,
		)
		.otherwise(() => undefined);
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
			selection.kind,
			productionUid,
		],
	);
	const [result, submitFn] = useAtom(commandAtom);
	// A typed admission rejection is ordinary; defects still reach the mounted error boundary.
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	const startFn = useCallback(
		(origin: StartPayload["origin"]) => {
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
		startFn,
		pending: result.waiting,
	};
};
