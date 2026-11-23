import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace useItemLineMakeController {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly disabled: boolean;
		/** An Action's sole recipe runs one Job at a time; the live projection re-checks it at submit. */
		readonly exclusive?: boolean;
	}
	export interface Output {
		readonly makeFn: () => void;
		readonly pending: boolean;
	}
}

type StartPayload = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op: "production.start";
	}
>["payload"];

/**
 * Attempts one exact line start; admission remains an engine decision. Owns one start
 * settlement; presentation retirement cannot cancel an admitted mutation.
 */
export const useItemLineMakeController = ({
	ownerItemId,
	productionUid,
	disabled,
	exclusive = false,
}: useItemLineMakeController.Props): useItemLineMakeController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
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
	// Input retirement never changes the accepted exact-line command's settlement owner.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			commandAtom,
			disabled,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	return {
		makeFn: () => {
			if (!admission.active || disabled) return;
			if (exclusive && game.getViewFn().view.detail?.activeJob !== undefined) return;
			const owner = intent?.owner;
			if (
				intent === undefined ||
				owner?.itemId !== ownerItemId ||
				!intent.canSubmitFn({
					ownerItemId,
					productionUid,
				}) ||
				// Read the Atom before React publishes the first click's waiting result.
				registry.get(commandAtom).waiting
			)
				return;
			submitFn({
				origin: intent.origin,
				ownerItemId,
				ownerIdentity: {
					itemUid: owner.itemUid,
					location: owner.location,
				},
				productionUid,
			});
		},
		pending: result.waiting,
	};
};
