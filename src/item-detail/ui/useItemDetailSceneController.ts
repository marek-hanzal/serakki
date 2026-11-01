import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { Effect, Equal, Exit, Result } from "effect";
import { useCallback } from "react";
import { match } from "ts-pattern";

import type { readItemDetailRemovalFn } from "~/item-detail-read/fn/readItemDetailRemovalFn";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useRetainedItemDetailProjection } from "~/item-detail-frame/ui/useRetainedItemDetailProjection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readLineBlockingHintFn } from "~/item-detail-read/fn/readLineBlockingHintFn";
import { isItemProductionAdmissionOpenFn } from "~/production-job/fn/isItemProductionAdmissionOpenFn";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { resolveInfluencedDurationFx } from "~/influence/fx/resolveInfluencedDurationFx";
import { readItemReactionsFx } from "~/item-detail-read/fx/readItemReactionsFx";

export namespace useItemDetailSceneController {
	export interface DetachedJob {
		readonly jobId: string;
		readonly executionUid: string;
		readonly line: LineSchema.Type;
		readonly durationMs: number;
		readonly ruleDisabled: boolean;
	}
	export interface Props {
		readonly target: ItemDetailControl.Target;
	}
	export interface Detail extends Pick<ItemSchema.Type, "description" | "ui"> {
		readonly reactions: readonly readItemReactionsFx.Reaction[];
		readonly counters?: readonly {
			readonly uid: string;
			readonly title: string;
			readonly value: number;
			readonly min?: number;
			readonly max?: number;
		}[];
		readonly itemUid: string;
		readonly lines: readonly Extract<
			ItemLineUse,
			{
				type: "production";
			}
		>[];
		readonly detachedJobs: readonly DetachedJob[];
		readonly canMake: boolean;
		readonly disabledLineUids: readonly string[];
		readonly lineRuntimeMs: Readonly<Record<string, TimeSchema.Type | undefined>>;
		readonly lineBlockingHints: Readonly<
			Record<string, readLineBlockingHintFn.Result | undefined>
		>;
		readonly materialVisualAvailableLineUids: readonly string[];
		readonly queueReadyLineUids: readonly string[];
		readonly playReadyLineUids: readonly string[];
		readonly defaultLine?: ItemLineUse;
		readonly defaultLineDisabled: boolean;
		readonly defaultLineBlockingHint?: readLineBlockingHintFn.Result;
		readonly defaultLinePlayReady: boolean;
		readonly title: string;
		readonly sourceUrl: MediaUrl;
		readonly lifetime?: {
			readonly remainingMs: number;
			readonly totalMs: number;
		};
		readonly interval?: {
			readonly remainingMs: number;
			readonly durationMs: number;
		};
		readonly activeJob?: {
			readonly remainingMs: number;
			readonly durationMs: number;
		};
	}
	export interface Output {
		readonly detail?: Detail;
		readonly stale: boolean;
		readonly removalReason?: readItemDetailRemovalFn.Snapshot["reason"];
	}
}

/** Projects one Line against the same snapshot; only a live Board owner supplies runtime admission. */
const readDetailLineStateFx = Effect.fn("readDetailLineStateFx")(function* ({
	line,
	runtime,
	owner,
}: {
	readonly line: Extract<
		ItemLineUse,
		{
			type: "production";
		}
	>;
	readonly runtime: RuntimeSchema.Type;
	readonly owner?: RuntimeItemSchema.Type;
}) {
	// A definition preview lists recipes without inventing a live origin or subject.
	if (owner === undefined)
		return {
			line,
			runtimeMs: line.runtimeMs,
			visible: true,
			enabled: false,
			blockingHint: undefined,
			materialVisualAvailable: false,
			queueReady: false,
			playReady: false,
		};
	const { origin } = yield* readItemPhysicalContextFx({
		item: owner,
		runtime,
	});
	const visibility = yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.show,
		veto: line.hide,
		origin,
		subjectItemId: owner.id,
		runtime,
	});
	const visible = visibility.active;
	if (owner.location.scope !== "board")
		return {
			line,
			runtimeMs: line.runtimeMs,
			visible,
			enabled: false,
			blockingHint: undefined,
			materialVisualAvailable: false,
			queueReady: false,
			playReady: false,
		};
	const availability = yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.enable,
		veto: line.disable,
		origin,
		subjectItemId: owner.id,
		runtime,
	});
	const runtimeMs = yield* resolveInfluencedDurationFx({
		definitions: owner.item,
		durationMs: line.runtimeMs,
		influenceUids: line.influences ?? [],
		runtime,
		origin,
		subjectItemId: owner.id,
	});
	const enabled = availability.active;
	const hasMaterialInput = line.input.length > 0;
	const inspectMaterials = visible && enabled && hasMaterialInput;
	const materialsAvailable = inspectMaterials
		? (yield* readLineInputAutofillCoverageFx({
				ownerItemId: owner.id,
				executionUid: line.uid,
				runtime,
			})).type === "complete"
		: false;
	const materialVisualAvailable =
		// Own outbound claims keep the tint stable; only settled material admits a start.
		materialsAvailable ||
		(inspectMaterials
			? (yield* planLineInputAutofillFx({
					ownerItemId: owner.id,
					executionUid: line.uid,
					runtime,
				})).remainingMissingQuantity === 0
			: false);
	let queueReady = false;
	let playReady = false;
	const productionAdmissionOpen = visible && enabled && isItemProductionAdmissionOpenFn(owner);
	if (productionAdmissionOpen) {
		const start = yield* resolveLineStartFx({
			ownerItemId: owner.id,
			executionUid: line.uid,
			runtime,
		});
		if (start.queue.available) {
			queueReady = Result.isSuccess(
				yield* Effect.result(
					assertLineEnqueueConditionsFx({
						resolution: start,
					}),
				),
			);
		}
		playReady = queueReady && (!hasMaterialInput || materialsAvailable);
	}
	return {
		line,
		runtimeMs,
		blockingHint: readLineBlockingHintFn({
			gate: availability,
			visible,
		}),
		visible,
		enabled,
		materialVisualAvailable,
		queueReady,
		playReady,
	};
});

/** Accepted Jobs retain their captured definition and time even after their admitting binding disappears. */
const readDetachedJobsFx = Effect.fn("readDetachedJobsFx")(function* ({
	owner,
	runtime,
	productionLines,
}: {
	readonly owner?: RuntimeItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly productionLines: readonly ItemLineUse[];
}) {
	const detachedJobs: useItemDetailSceneController.DetachedJob[] = [];
	if (owner === undefined || owner.item.ui !== "production") return detachedJobs;
	for (const job of runtime.jobs) {
		if (
			job.ownerItemId !== owner.id ||
			productionLines.some(
				(line) => line.uid === job.executionUid && line.lineUid === job.lineUid,
			)
		)
			continue;
		const line = owner.item.lines.find((definition) => definition.uid === job.lineUid);
		if (line === undefined) continue;
		let enabled = false;
		if (owner.location.scope === "board") {
			enabled = (yield* evaluateConditionGateFx({
				definitions: owner.item,
				allow: line.enable,
				veto: line.disable,
				origin: owner.location,
				subjectItemId: owner.id,
				runtime,
			})).active;
		}
		detachedJobs.push({
			jobId: job.id,
			executionUid: job.executionUid,
			line,
			durationMs: job.durationMs,
			ruleDisabled: !enabled,
		});
	}
	return detachedJobs;
});

/** Keeps identity and basic authored facts together for the exact visible item. */
export const useItemDetailSceneController = ({
	target,
}: useItemDetailSceneController.Props): useItemDetailSceneController.Output => {
	const game = useGameEngine();
	const { kind, itemId, itemUid, finalSnapshot } = match(target)
		.with(
			{
				kind: "runtime",
			},
			({ kind, itemId, removal }) => ({
				kind,
				itemId,
				itemUid: undefined,
				finalSnapshot: removal,
			}),
		)
		.with(
			{
				kind: "definition",
			},
			({ kind, itemUid }) => ({
				kind,
				itemId: undefined,
				itemUid,
				finalSnapshot: undefined,
			}),
		)
		.exhaustive();
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type): useItemDetailSceneController.Detail | undefined => {
			const runtimeItem =
				kind === "runtime"
					? (runtime.items.find((candidate) => candidate.id === itemId) ??
						finalSnapshot?.snapshot)
					: undefined;
			const item =
				itemUid === undefined ? runtimeItem?.item : game.config.itemById.get(itemUid);
			if (item === undefined) return undefined;
			const material = readArtworkMaterialFn({
				materials: game.config.materials,
				uid: item.artwork.materialUid,
			});
			if (material === undefined)
				throw new ArtworkMaterialNotFoundError({
					materialUid: item.artwork.materialUid,
				});

			const productionLines = readItemLineUsesFn({
				item,
			})
				.filter((line) => line.type === "production")
				.filter(() => item.ui === "production" || item.ui === "simple-production");
			const lineStates = game.readFn(
				Effect.forEach(productionLines, (line) =>
					readDetailLineStateFx({
						line,
						runtime,
						owner: finalSnapshot === undefined ? runtimeItem : undefined,
					}),
				).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtime),
					}),
				),
			);
			if (Exit.isFailure(lineStates)) throw lineStates.cause;
			const visibleLines = lineStates.value
				.filter((state) => state.visible)
				.sort((a, b) => Number(b.enabled) - Number(a.enabled));
			const defaultLine =
				runtimeItem === undefined
					? productionLines.find((line) => line.default)
					: readEffectiveLineFn({
							ownerItemId: runtimeItem.id,
							ownerItem: item,
							runtime,
						});
			const defaultLineState = lineStates.value.find(
				(state) => state.line.uid === defaultLine?.uid,
			);
			const displayedLines =
				item.ui === "production"
					? visibleLines
					: visibleLines.filter((state) => state.line.uid === defaultLine?.uid);
			let canMake = false;
			if (
				runtimeItem?.location.scope === "board" &&
				finalSnapshot === undefined &&
				displayedLines.length > 0
			) {
				const queue = game.readFn(
					resolveJobQueueFx({
						runtime,
						owner: runtimeItem,
					}),
				);
				if (Exit.isFailure(queue)) throw queue.cause;
				canMake = queue.value.available;
			}
			const lifetimeDurationMs = item.lifetime?.durationMs;
			const activeJob = runtime.jobs.find((job) => job.ownerItemId === runtimeItem?.id);
			const detachedJobs = game.readFn(
				readDetachedJobsFx({
					owner: finalSnapshot === undefined ? runtimeItem : undefined,
					runtime,
					productionLines,
				}),
			);
			if (Exit.isFailure(detachedJobs)) throw detachedJobs.cause;
			const reactions = game.readFn(
				item.ui !== "reaction"
					? Effect.succeed([])
					: readItemReactionsFx({
							item,
							owner: finalSnapshot === undefined ? runtimeItem : undefined,
							runtime,
						}),
			);
			if (Exit.isFailure(reactions)) throw reactions.cause;
			return {
				reactions: reactions.value,
				itemUid: item.uid,
				counters: (item.counters ?? []).flatMap((counter) => {
					const state =
						runtimeItem === undefined
							? {
									value: counter.initial,
									min: counter.min,
									max: counter.max,
								}
							: runtimeItem.counters?.[counter.uid];
					return state === undefined
						? []
						: [
								{
									uid: counter.uid,
									title: counter.title,
									...state,
								},
							];
				}),
				defaultLine,
				defaultLineDisabled:
					defaultLineState === undefined ||
					!defaultLineState.visible ||
					!defaultLineState.enabled,
				defaultLineBlockingHint: defaultLineState?.blockingHint,
				defaultLinePlayReady: defaultLineState?.playReady ?? false,
				lines: displayedLines.map((state) => state.line),
				detachedJobs: detachedJobs.value,
				lineRuntimeMs: Object.fromEntries(
					displayedLines.map((state) => [
						state.line.uid,
						state.runtimeMs,
					]),
				),
				lineBlockingHints: Object.fromEntries(
					displayedLines.map((state) => [
						state.line.uid,
						state.blockingHint,
					]),
				),
				materialVisualAvailableLineUids: displayedLines
					.filter((state) => state.materialVisualAvailable)
					.map((state) => state.line.uid),
				queueReadyLineUids: displayedLines
					.filter((state) => state.queueReady)
					.map((state) => state.line.uid),
				playReadyLineUids: displayedLines
					.filter((state) => state.playReady && activeJob === undefined)
					.map((state) => state.line.uid),
				disabledLineUids: displayedLines
					.filter((state) => !state.enabled)
					.map((state) => state.line.uid),
				canMake,
				ui: item.ui,
				title: item.title,
				sourceUrl: game.getResourceUrlFn(material.artworkUid),
				description: item.description,
				lifetime:
					lifetimeDurationMs === undefined
						? undefined
						: {
								remainingMs:
									runtimeItem?.schedule?.remainingDurationMs ??
									lifetimeDurationMs,
								totalMs: lifetimeDurationMs,
							},
				interval:
					runtimeItem === undefined ||
					finalSnapshot !== undefined ||
					item.interval === undefined
						? undefined
						: {
								remainingMs:
									runtimeItem.schedule?.remainingIntervalMs ??
									item.interval.intervalMs,
								durationMs: item.interval.intervalMs,
							},
				activeJob:
					activeJob === undefined
						? undefined
						: {
								remainingMs: activeJob.remainingMs,
								durationMs: activeJob.durationMs,
							},
			};
		},
		[
			game,
			kind,
			itemId,
			itemUid,
			finalSnapshot,
		],
	);
	const detail = useRuntimeSelector(game, selectorFn, Equal.equals);
	const retained = useRetainedItemDetailProjection({
		available: detail !== undefined,
		targetKey: `${kind}:${itemId ?? itemUid}`,
		value: detail,
	});
	return {
		detail: retained.value,
		stale: finalSnapshot !== undefined || retained.stale,
		removalReason: finalSnapshot?.reason,
	};
};
