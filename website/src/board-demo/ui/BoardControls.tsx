import { useAtom } from "@effect/atom-react";
import { useEffect, useLayoutEffect, useState } from "react";
import type { RefObject } from "react";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { ItemDetailScene } from "~/item-detail/ui/ItemDetailScene";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { TileDefaultLineCommandAtom } from "~/tile-interaction/atom/TileDefaultLineCommandAtom";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";

const translator = createTranslatorFn({
	translations: {},
});

/** Browser frame for canonical Item Detail and Default queue commands. */
export const BoardControls = ({
	game,
	activationRef,
}: {
	readonly game: GameEngine;
	readonly activationRef: RefObject<
		| ((item: TileActorItem, intent: MainActivationIntent, origin: HTMLElement) => void)
		| undefined
	>;
}) => {
	const [commandState, commandFn] = useAtom(TileDefaultLineCommandAtom(game));
	const [selection, setSelection] = useState<{
		readonly itemId: string;
		readonly exiting: boolean;
	}>();
	useLayoutEffect(() => {
		activationRef.current = (item, intent) => {
			if (
				intent !== "detail" &&
				item.location.scope === "board" &&
				item.primaryAction.kind === "enqueue-default-line" &&
				item.primaryAction.canEnqueue
			) {
				commandFn({
					kind: intent === "fill-default-line-queue" ? "fill" : "enqueue",
					ownerItemId: item.id,
				});
				return;
			}
			setSelection({
				itemId: item.id,
				exiting: false,
			});
		};
		return () => {
			activationRef.current = undefined;
		};
	}, [
		activationRef,
		commandFn,
	]);
	useEffect(() => {
		if (commandState.kind === "error")
			commandFn({
				kind: "reset",
			});
	}, [
		commandState,
		commandFn,
	]);
	useLayoutEffect(() => {
		let observedSpace = game.getSnapshotFn().currentSpace;
		return game.subscribeTransitionsFn((transition) => {
			const space = transition.runtime.currentSpace;
			const changed =
				observedSpace !== space ||
				transition.events.some(
					(event) => event.type === "board:template-applied" && event.space === space,
				);
			observedSpace = space;
			if (changed)
				setSelection((current) =>
					current === undefined
						? undefined
						: {
								...current,
								exiting: true,
							},
				);
		});
	}, [
		game,
	]);
	useEffect(() => {
		if (!selection?.exiting) return;
		// Keep Detail disabled across the canonical Board's exit and arrival.
		const timeout = setTimeout(() => setSelection(undefined), 360);
		return () => clearTimeout(timeout);
	}, [
		selection,
	]);
	if (selection === undefined) return null;
	return (
		<GameEngineProvider game={game}>
			<TranslationContext value={translator}>
				<div
					className="demo-board-detail"
					data-ui="BoardDemoDetail"
				>
					<button
						type="button"
						className="demo-board-detail-close"
						onClick={() => setSelection(undefined)}
					>
						Back to board
					</button>
					<ItemDetailScene
						disabled={selection.exiting}
						target={{
							kind: "runtime",
							itemId: selection.itemId,
							origin: null,
						}}
					/>
				</div>
			</TranslationContext>
		</GameEngineProvider>
	);
};
