import { Effect, Option } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeStackMaxDepth } from "~/game-runtime/constant/RuntimeStackMaxDepth";
import { readRuntimeStackFn } from "~/game-runtime/fn/readRuntimeStackFn";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { createRuntimeItemIdFx } from "~/game-runtime/fx/createRuntimeItemIdFx";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readBoardLocationsFn } from "~/item-placement/fn/readBoardLocationsFn";
import { readEmptyLocationsFn } from "~/item-placement/fn/readEmptyLocationsFn";
import { readNearestGridLocationFn } from "~/item-placement/fn/readNearestGridLocationFn";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import { releaseOwnerInputsFx } from "~/production-input/fx/releaseOwnerInputsFx";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { match, P } from "ts-pattern";

/** Board transformations keep their cell; held transformations use the ordinary nearest-free drop. */
const readActivationLocationFx = Effect.fn("readActivationLocationFx")(function* ({
	item,
	origin,
	runtime,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const locations = readEmptyLocationsFn({
		locations: readBoardLocationsFn({
			geometry: yield* readBoardGeometryFx({
				runtime,
				space: origin.space,
			}),
			space: origin.space,
		}),
		runtime: {
			...runtime,
			items: runtime.items.filter((candidate) => candidate.id !== item.id),
		},
	});
	const location = readNearestGridLocationFn({
		locations,
		origin: origin.position,
	});
	if (location !== undefined) return location;
	return yield* new PlacementUnavailableError({
		itemUid: item.item.uid,
		placement: "drop",
		quantity: 1,
		remainingQuantity: 1,
		reason: "board:full",
	});
});

const applyStackFx = Effect.fn("applyStackFx")(function* (
	props: Extract<
		ItemStackFx.Props,
		{
			type: "stack";
		}
	>,
	item: RuntimeItemSchema.Type,
	origin: BoardLocationSchema.Type,
) {
	const forms = readRuntimeStackFn({
		itemId: item.id,
		runtime: props.runtime,
	});
	if (forms.length >= RuntimeStackMaxDepth) {
		const pinned = yield* (yield* RuntimeFx).read;
		return yield* new ItemStackDepthExceededError({
			itemId: item.id,
			itemUid: item.item.uid,
			depth: forms.length + 1,
			limit: RuntimeStackMaxDepth,
			lineUid:
				props.lineUid ?? pinned.jobs.find((job) => job.ownerItemId === item.id)?.lineUid,
			mergeActionId: props.mergeActionId,
		});
	}
	const definition = yield* resolveItemFx({
		itemUid: props.itemUid,
	});
	const location = yield* readActivationLocationFx({
		item,
		origin,
		runtime: props.runtime,
	});
	const active = yield* createRuntimeItemFx({
		id: yield* createRuntimeItemIdFx(),
		item: definition,
		location,
	});
	const { movementHoldId: _, ...preserved } = item;
	const sleeping = yield* reviseRuntimeItemFx({
		item: {
			...preserved,
			location: {
				scope: "stack" as const,
				ownerItemId: active.id,
			},
		},
	});
	return {
		runtime: {
			...props.runtime,
			items: [
				...props.runtime.items.map((candidate) =>
					candidate.id === item.id ? sleeping : candidate,
				),
				active,
			],
		},
		facts: [
			{
				type: "item:spawned",
				itemId: active.id,
				itemUid: active.item.uid,
				originItemId: item.id,
				location,
			},
		],
		activatedItemId: active.id,
	} satisfies ItemStackFx.Result;
});

const applyRestoreFx = Effect.fn("applyRestoreFx")(function* (
	props: ItemStackFx.Props,
	item: RuntimeItemSchema.Type,
	origin: BoardLocationSchema.Type,
) {
	const predecessor = readRuntimeStackFn({
		itemId: item.id,
		runtime: props.runtime,
	})[1];
	const location =
		predecessor === undefined
			? undefined
			: yield* readActivationLocationFx({
					item,
					origin,
					runtime: props.runtime,
				});
	const awakened =
		predecessor === undefined || location === undefined
			? undefined
			: yield* reviseRuntimeItemFx({
					item: {
						...predecessor,
						location,
						// A wake is an activation boundary, including when it happens inside a fixed step.
						schedule:
							predecessor.schedule === undefined
								? undefined
								: {
										...predecessor.schedule,
									},
					},
				});
	// Detach the predecessor before ordinary outgoing-owner cleanup can destroy its stack.
	// Terminal retains the outgoing work's physical origin without claiming the restored cell.
	let draft: RuntimeSchema.Type = {
		...props.runtime,
		items: props.runtime.items.map((candidate) => {
			if (candidate.id === awakened?.id) return awakened;
			if (candidate.id !== item.id) return candidate;
			return {
				...candidate,
				location: {
					scope: "terminal",
					origin,
				},
			};
		}),
		jobQueue: props.runtime.jobQueue.filter((request) => request.ownerItemId !== item.id),
	};
	const facts: EngineFact[] = [];
	const job = draft.jobs.find((candidate) => candidate.ownerItemId === item.id);
	if (job !== undefined) {
		const aborted = yield* abortJobRuntimeFx({
			jobId: job.id,
			reason: "owner-removed",
			overflow: props.overflow,
			runtime: draft,
		});
		draft = aborted.runtime;
		facts.push(...aborted.facts);
	}
	if (draft.items.some((candidate) => candidate.id === item.id)) {
		const removed = yield* removeRuntimeItemIdentityFx({
			item,
			runtime: draft,
			ownershipRuntime: props.runtime,
		});
		const released = yield* releaseOwnerInputsFx({
			owner: item,
			origin,
			runtime: removed.runtime,
			overflow: props.overflow,
		});
		draft = released.runtime;
		facts.push(...removed.events, ...released.events);
	}
	if (
		awakened !== undefined &&
		predecessor?.location.scope === "stack" &&
		draft.items.some((candidate) => candidate.id === awakened.id)
	) {
		facts.push({
			type: "item:placed",
			itemId: awakened.id,
			itemUid: awakened.item.uid,
			originItemId: item.id,
			previousLocation: predecessor.location,
			location: awakened.location,
		});
	}
	return {
		runtime: draft,
		facts,
		activatedItemId: awakened?.id,
	} satisfies ItemStackFx.Result;
});

/** One session capability owns recursive settlement and a bounded rejection diagnostic ledger. */
export const createItemStackRuntimeFx = Effect.fn("createItemStackRuntimeFx")(function* () {
	const reported = new Set<string>();
	let reportedOverflow = false;
	const applyFx = Effect.fn("ItemStack.applyFx")(function* (props: ItemStackFx.Props) {
		const item = props.runtime.items.find((candidate) => candidate.id === props.ownerItemId);
		if (item === undefined || item.location.scope === "stack")
			return {
				runtime: props.runtime,
				facts: [],
			} satisfies ItemStackFx.Result;
		const { origin } = yield* readItemPhysicalContextFx({
			item,
			runtime: props.runtime,
		});
		// A held material leaves its slot before its parent Job aborts. The unpublished
		// origin keeps this exact form alive until Stack/Restore owns its next location.
		const held = item.location.scope !== "board" && item.location.scope !== "terminal";
		let prepared = held
			? {
					...props.runtime,
					items: props.runtime.items.map((candidate) =>
						candidate.id === item.id
							? {
									...candidate,
									location: {
										scope: "terminal" as const,
										origin,
									},
								}
							: candidate,
					),
				}
			: props.runtime;
		const facts: EngineFact[] = [];
		const parentJobId = match(item.location)
			.with(
				{
					scope: P.union("job", "reserved"),
				},
				(location) => location.jobId,
			)
			.otherwise(() => undefined);
		if (parentJobId !== undefined && prepared.jobs.some((job) => job.id === parentJobId)) {
			const aborted = yield* abortJobRuntimeFx({
				jobId: parentJobId,
				reason: "material-transformed",
				overflow: props.overflow,
				runtime: prepared,
			});
			prepared = aborted.runtime;
			facts.push(...aborted.facts);
		}
		const candidateProps = {
			...props,
			runtime: prepared,
		};
		return yield* Effect.gen(function* () {
			const result = yield* match(candidateProps)
				.with(
					{
						type: "stack",
					},
					(operation) => applyStackFx(operation, item, origin),
				)
				.with(
					{
						type: "restore",
					},
					(operation) => applyRestoreFx(operation, item, origin),
				)
				.exhaustive();
			return {
				...result,
				facts: [
					...facts,
					...result.facts,
				],
			};
		}).pipe(
			Effect.catchTag("ItemStackDepthExceededError", (error) =>
				Effect.gen(function* () {
					const key = [
						error.itemId,
						error.lineUid ?? error.mergeActionId ?? "outcome",
					].join(":");
					if (!reported.has(key) && (reported.size < 256 || !reportedOverflow)) {
						const suppressed = reported.size >= 256;
						if (suppressed) reportedOverflow = true;
						else reported.add(key);
						const diagnostics = yield* Effect.serviceOption(ApplicationDiagnostics);
						if (Option.isSome(diagnostics))
							yield* diagnostics.value.writeDiagnosticRecordFx({
								level: "warning",
								category: [
									"game",
									"stack",
								],
								event: suppressed
									? "stack-rejection-report-limit"
									: "stack-depth-rejected",
								data: {
									itemId: error.itemId,
									itemUid: error.itemUid,
									depth: error.depth,
									limit: error.limit,
									lineUid: error.lineUid ?? null,
									mergeActionId: error.mergeActionId ?? null,
								},
							});
						else yield* Effect.logWarning(error);
					}
					return yield* error;
				}),
			),
		);
	});
	return {
		applyFx,
	};
});
