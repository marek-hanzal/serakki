import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Cause, Clock, Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { writeDiagnosticRecordFx } from "~/application-diagnostics/fx/writeDiagnosticRecordFx";

import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { saveWithRepositoryFx } from "~studio/item-authoring/fx/saveWithRepositoryFx";
import type { GameConfig } from "~/game-config/type/GameConfig";

export namespace saveFx {
	export interface Props {
		readonly config: GameConfig;
		readonly expectedRevision: number;
		readonly createOnly?: boolean;
		readonly onCommittedFn?: () => void;
		readonly item: ItemSchema.Type;
		readonly projectId: string;
	}
}

/** Saves only the current Item under one publication boundary. */
export const saveFx = Effect.fn("saveStudioItemFx")(function* ({
	config,
	expectedRevision,
	createOnly,
	onCommittedFn,
	item: candidate,
	projectId,
}: saveFx.Props) {
	const admission = yield* ProjectWriteAdmission;
	const startedAtMs = yield* Clock.currentTimeMillis;
	const context = {
		projectId,
		itemUid: candidate.uid,
		expectedRevision,
		startedAtMs,
	};
	const before = yield* Atom.get(StudioProjectAtom(projectId));
	yield* writeDiagnosticRecordFx({
		level: "info",
		category: [
			"studio",
			"item-save",
		],
		event: "item-save-started",
		data: {
			...context,
			visibleRevision: before?.revision ?? null,
			previousItemUid: config.itemById.get(candidate.uid)?.uid ?? null,
			lineCount: readItemLineEntriesFn({
				item: candidate,
				itemUid: candidate.uid,
			}).length,
		},
	});
	yield* Effect.yieldNow;
	return yield* admission
		.admitWriteFx(
			"upsert-item",
			Effect.uninterruptible(
				Effect.gen(function* () {
					const { commit, item } = yield* saveWithRepositoryFx({
						config,
						expectedRevision,
						createOnly,
						item: candidate,
						projectId,
					});
					try {
						onCommittedFn?.();
					} catch {
						// Optional form acknowledgement cannot stop publication of accepted source.
					}
					yield* writeDiagnosticRecordFx({
						level: "info",
						category: [
							"studio",
							"item-save",
						],
						event: "item-save-committed",
						data: {
							...context,
							commitProjectId: commit.projectId,
							previousRevision: commit.previousRevision,
							committedRevision: commit.revision,
							committedItemUid: commit.config.itemById.get(item.uid)?.uid ?? null,
						},
					});
					yield* publishStudioProjectFx(projectId, {
						commit,
					});
					const published = yield* Atom.get(StudioProjectAtom(projectId));
					const publishedItem =
						published === undefined
							? undefined
							: published.config.itemById.get(item.uid);
					yield* writeDiagnosticRecordFx({
						level: publishedItem === undefined ? "warning" : "info",
						category: [
							"studio",
							"item-save",
						],
						event: "item-save-published",
						data: {
							...context,
							committedRevision: commit.revision,
							visibleRevision: published?.revision ?? null,
							visibleItemUid: publishedItem?.uid ?? null,
						},
					});
					return item;
				}),
			),
		)
		.pipe(
			Effect.onExit((exit) =>
				Exit.isFailure(exit)
					? writeDiagnosticRecordFx({
							level: "error",
							category: [
								"studio",
								"item-save",
							],
							event: "item-save-failed",
							data: {
								...context,
								cause: Cause.pretty(exit.cause).slice(0, 8192),
							},
						})
					: Effect.void,
			),
		);
});
