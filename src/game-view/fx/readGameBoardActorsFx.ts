import { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { isMatching } from "ts-pattern";

import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { readGameItemMaterialFx } from "~/game-view/fx/readGameItemMaterialFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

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
	return undefined;
};

/** Projects compact canonical actors for one exact Space; media and animation remain host-owned. */
export const readGameBoardActorsFx = Effect.fnUntraced(function* ({
	runtime,
	space = runtime.currentSpace,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly space?: string;
}) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const gridItems =
		index === undefined
			? runtime.items.filter((item) => item.location.space === space)
			: index
					.readSpaceOrdinalsFn(runtime.items, space)
					.map((ordinal) => runtime.items[ordinal]);

	if (gridItems.length === 0) return [];

	const snapshot = yield* createLineAdmissionSnapshotFx(runtime);
	const jobSnapshot = yield* createJobRunnableSnapshotFx(runtime);

	return yield* Effect.forEach(gridItems, (item) =>
		Effect.gen(function* () {
			const jobs = yield* snapshot.readJobsFx({
				ownerItemId: item.id,
				runtime,
			});
			const activeJob = jobs.at(-1);
			const activeJobStatus =
				activeJob === undefined
					? undefined
					: yield* resolveActiveJobStatusFx({
							snapshot: jobSnapshot,
							job: activeJob,
							runtime,
						});
			const materialUid = yield* readGameItemMaterialFx({
				item: item.item,
				subject: {
					runtime,
					item,
				},
			});
			const running = activeJobStatus === JobStatusEnumSchema.enum.Running;
			const progressRatio = readProgressRatioFn({
				activeJob,
				item,
			});

			const primaryAction = yield* readRuntimeItemPrimaryActionFx({
				snapshot,
				item,
				runtime,
			});
			return {
				itemUid: item.item.uid,
				materialUid,
				id: item.id,
				position: item.location.position,
				running: running && activeJob !== undefined && activeJob.durationMs > 0,
				...(progressRatio === undefined
					? {}
					: {
							progressRatio,
						}),
				shortcutAvailable: isMatching(
					{
						kind: "start-default-line",
						canStart: true,
					},
					primaryAction,
				),
			} satisfies GameViewSchema.Actor;
		}),
	);
});
