import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { readProjectFx } from "~studio/project-authoring/fx/readProjectFx";

/** Rereads and publishes ordinary source without discarding drafts or retiring their generation. */
export const readStudioProjectSourceFx = Effect.fn("readStudioProjectSourceFx")(function* (
	projectId: string,
) {
	const registry = yield* AtomRegistry.AtomRegistry;
	const board = yield* StudioBoardGameResource;
	const projectAtom = StudioProjectAtom(projectId);
	return yield* Effect.scoped(
		Effect.gen(function* () {
			yield* AtomRegistry.mount(registry, projectAtom);
			return yield* Effect.uninterruptibleMask((restoreFx) =>
				Effect.gen(function* () {
					while (true) {
						const before = registry.get(projectAtom);
						const source = yield* restoreFx(
							readProjectFx({
								projectId,
							}),
						);
						// Same-revision Build metadata also changes identity. Check and publish without yielding.
						const accepted = yield* Effect.sync(() => {
							if (registry.get(projectAtom) !== before) return undefined;
							registry.set(projectAtom, {
								project: source,
							});
							return registry.get(projectAtom);
						});
						// Reread instead of losing the only invalidation for a newer native revision.
						if (accepted === undefined) continue;
						yield* board.publishFx(accepted);
						return accepted;
					}
				}),
			);
		}),
	);
});
