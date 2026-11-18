import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailArtworkContext } from "~/item-detail/context/ItemDetailArtworkContext";
import { createItemDetailArtworkFx } from "~/item-detail/fx/createItemDetailArtworkFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";

/** The dialog shares one lazy GPU owner across its retained hero, header and input icons. */
export const ItemDetailArtworkProvider = ({ children }: PropsWithChildren) => {
	const game = useGameEngine();
	const hostRef = useRef<HTMLDivElement>(null);
	const [ready, setReadyFn] = useState<{
		readonly game: GameEngine;
		readonly owner: createItemDetailArtworkFx.Owner;
	}>();
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const owner = yield* Effect.acquireRelease(
						createItemDetailArtworkFx({
							game,
							host,
						}),
						(value) => value.closeFx,
					);
					const unregisterFn = yield* game.presentation.registerFx(owner.closeFx);
					if (unregisterFn === null || controller.signal.aborted) return;
					// Game retirement must still join cleanup already begun by React unmount.
					yield* Effect.addFinalizer(() =>
						owner.closeFx.pipe(Effect.ensuring(Effect.sync(unregisterFn))),
					);
					setReadyFn({
						game,
						owner,
					});
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				game.reportCriticalFailureFn("game-presentation", exit.cause);
		});
		return () => controller.abort();
	}, [
		game,
	]);
	return (
		<ItemDetailArtworkContext value={ready?.game === game ? ready.owner : null}>
			<div
				ref={hostRef}
				className="pointer-events-none absolute top-0 left-0 -z-10 size-[512px] overflow-hidden opacity-0"
				data-ui="ItemDetailArtworkRenderer"
			/>
			{children}
		</ItemDetailArtworkContext>
	);
};
