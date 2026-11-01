import { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import { readJobQueueIndexFn } from "~/production-job/fn/readJobQueueIndexFn";
import { Array, Effect, Result } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { readTileActorVisualFx } from "~/tile-presentation/fx/readTileActorVisualFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

const readQueueBadgeCountFx = Effect.fnUntraced(function* ({
	item,
	runtime,
	jobs,
	requests,
	snapshot,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly jobs: readJobQueueIndexFn.Work["jobs"];
	readonly requests: readJobQueueIndexFn.Work["requests"];
	readonly snapshot: createLineAdmissionSnapshotFx.Result;
}) {
	let count = jobs.filter((job) => job.durationMs > 0).length;
	for (const [index, request] of requests.entries()) {
		// Only the immediately startable instant request is a one-frame x1 artifact.
		// A request waiting for inputs, delivery, or an earlier job remains real queue work.
		if (jobs.length > 0 || index > 0) {
			count += 1;
			continue;
		}
		const resolved = yield* Effect.result(
			resolveLineRunFx({
				snapshot,
				ownerItemId: item.id,
				executionUid: request.executionUid,
				runtime,
			}),
		);
		if (Result.isFailure(resolved)) {
			count += 1;
			continue;
		}
		const run = resolved.success;
		if (run.runtimeMs !== 0 || !run.ready) {
			count += 1;
			continue;
		}
		const claims = yield* snapshot.readClaimsFx({
			ownerItemId: item.id,
			executionUid: request.executionUid,
			runtime,
		});
		if (claims.length > 0) count += 1;
	}
	return count > 0 ? count : undefined;
});

const clampRatioFn = (ratio: number) => Math.max(0, Math.min(1, ratio));

const readProgressRatioFn = ({
	activeJob,
	item,
}: {
	readonly activeJob?: JobSchema.Type;
	readonly item: RuntimeItemSchema.Type;
}) => {
	if (item.item.progress === "hidden") return undefined;
	if (activeJob !== undefined && activeJob.durationMs > 0)
		return clampRatioFn(1 - activeJob.remainingMs / activeJob.durationMs);
	const durationMs = item.item.lifetime?.durationMs;
	if (durationMs === undefined) return undefined;
	const remainingMs = item.schedule?.remainingDurationMs ?? durationMs;
	// A dormant conditional Lifetime is not a countdown until it actually advances.
	if (remainingMs >= durationMs) return undefined;
	return durationMs <= 0 ? 0 : clampRatioFn(remainingMs / durationMs);
};

/** Projects only exact live grid identities visible to one Pixi scene. */
export const readTileActorsFx = Effect.fnUntraced(function* ({
	game,
	runtime,
}: {
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	readonly runtime: RuntimeSchema.Type;
}) {
	const gridItems = Array.getSomes(runtime.items.map(narrowBoardRuntimeItemFn)).filter(
		(item) => item.location.space === runtime.currentSpace,
	);

	if (gridItems.length === 0) return [];

	const queueIndex = readJobQueueIndexFn({
		runtime,
		ownerItemIds: gridItems.map((item) => item.id),
	});

	const snapshot = yield* createLineAdmissionSnapshotFx(runtime);
	const jobSnapshot = yield* createJobRunnableSnapshotFx(runtime);

	return yield* Effect.forEach(gridItems, (item) =>
		Effect.gen(function* () {
			const { jobs, requests } = queueIndex.get(item.id) ?? {
				jobs: [],
				requests: [],
			};
			const activeJob = jobs.at(-1);
			const activeJobStatus =
				activeJob === undefined
					? undefined
					: yield* resolveActiveJobStatusFx({
							snapshot: jobSnapshot,
							job: activeJob,
							runtime,
						});
			const visual = yield* readTileActorVisualFx({
				game,
				item: item.item,
				subject: {
					runtime,
					item,
				},
			});
			const running = activeJobStatus === JobStatusEnumSchema.enum.Running;
			const queueBadgeCount = yield* readQueueBadgeCountFx({
				snapshot,
				jobs,
				requests,
				item,
				runtime,
			});
			const progressRatio = readProgressRatioFn({
				activeJob,
				item,
			});

			return {
				...visual,
				...(queueBadgeCount === undefined
					? {}
					: {
							badgeCount: queueBadgeCount,
						}),
				id: item.id,
				revision: item.revision,
				location: item.location,
				running: running && activeJob !== undefined && activeJob.durationMs > 0,
				...(progressRatio === undefined
					? {}
					: {
							progressRatio,
						}),
				primaryAction: yield* readRuntimeItemPrimaryActionFx({
					snapshot,
					queueIndex,
					item,
					runtime,
				}),
			} satisfies TileActorItem;
		}),
	);
});
