import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";

/** Rereads and publishes ordinary source without discarding drafts or retiring their generation. */
export const readEditorProjectSourceFx = Effect.fn("readEditorProjectSourceFx")(function* (
	projectId: string,
) {
	const registry = yield* AtomRegistry.AtomRegistry;
	const board = yield* EditorBoardGameResource;
	const projectAtom = EditorProjectAtom(projectId);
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
