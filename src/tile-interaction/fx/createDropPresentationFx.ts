import type { DropPresentation } from "~/tile-interaction/type/DropPresentation";
import { Effect } from "effect";

interface Props {
	readonly onPendingChangeFn?: (pending: boolean) => void;
}

/** Each released command keeps only its source identity until that Promise settles. */
export const createDropPresentationFx = Effect.fn("createDropPresentationFx")(
	({ onPendingChangeFn }: Props = {}) =>
		Effect.sync((): DropPresentation => {
			const pending = new Map<number, string>();
			let nextGeneration = 0;
			let closed = false;

			return {
				beginFx: Effect.fn("DropPresentation.beginFx")((sourceActorId) =>
					Effect.sync(() => {
						if (closed)
							throw new Error(
								"Cannot begin a drop after presentation ownership closed.",
							);
						const generation = ++nextGeneration;
						pending.set(generation, sourceActorId);
						if (pending.size === 1) onPendingChangeFn?.(true);
						return generation;
					}),
				),
				settleFx: Effect.fn("DropPresentation.settleFx")((generation) =>
					Effect.sync(() => {
						if (pending.delete(generation) && pending.size === 0)
							onPendingChangeFn?.(false);
					}),
				),
				isPendingActorFx: Effect.fn("DropPresentation.isPendingActorFx")((actorId) =>
					Effect.sync(() => {
						for (const pendingActorId of pending.values()) {
							if (pendingActorId === actorId) return true;
						}
						return false;
					}),
				),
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
