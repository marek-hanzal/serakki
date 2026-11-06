import type { DropPresentation } from "~/tile-interaction/type/DropPresentation";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { Effect } from "effect";

interface Props {
	readonly onPendingChangeFn?: (pending: boolean) => void;
}

/** A released command keeps its source identity and any lifted target until its receipt. */
export const createDropPresentationFx = Effect.fn("createDropPresentationFx")(
	({ onPendingChangeFn }: Props = {}) =>
		Effect.sync((): DropPresentation => {
			const pending = new Map<
				number,
				{
					readonly sourceActorId: string;
					swap: DropPresentation.Swap | undefined;
				}
			>();
			let nextGeneration = 0;
			let closed = false;
			const readSwapEntryFn = (actor: TileActor) => {
				for (const entry of pending.values()) {
					if (entry.swap?.actor === actor) return entry;
				}
			};

			return {
				isSettledFx: Effect.sync(() => pending.size === 0),
				beginFx: Effect.fn("DropPresentation.beginFx")((sourceActorId, swap) =>
					Effect.sync(() => {
						if (closed)
							throw new Error(
								"Cannot begin a drop after presentation ownership closed.",
							);
						const generation = ++nextGeneration;
						pending.set(generation, {
							sourceActorId,
							swap,
						});
						if (pending.size === 1) onPendingChangeFn?.(true);
						return generation;
					}),
				),
				settleFx: Effect.fn("DropPresentation.settleFx")((generation) =>
					Effect.sync(() => {
						const swap = pending.get(generation)?.swap;
						if (pending.delete(generation) && pending.size === 0)
							onPendingChangeFn?.(false);
						return swap;
					}),
				),
				isPendingActorFx: Effect.fn("DropPresentation.isPendingActorFx")((actorId) =>
					Effect.sync(() => {
						for (const entry of pending.values()) {
							if (entry.sourceActorId === actorId) return true;
						}
						return false;
					}),
				),
				readSwapFx: (actor) => Effect.sync(() => readSwapEntryFn(actor)?.swap),
				cancelSwapFx: (actor) =>
					Effect.sync(() => {
						const entry = readSwapEntryFn(actor);
						if (entry === undefined) return false;
						entry.swap = undefined;
						return true;
					}),
				closeFx: Effect.sync(() => {
					if (closed) return;
					closed = true;
					const hadPending = pending.size > 0;
					pending.clear();
					if (hadPending) onPendingChangeFn?.(false);
				}),
			};
		}),
);
