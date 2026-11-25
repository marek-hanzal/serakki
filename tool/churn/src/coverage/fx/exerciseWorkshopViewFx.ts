import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];
type Job = State["jobs"][number];

/** Watches the exact workshop through payment, its hold, Swap and a later reuse of its cell. */
export const exerciseWorkshopViewFx = ({ view, player, spawnFn }: Session) =>
	Effect.sync(() => {
		let watchId = 0;
		const liveFn = (item: Item, previousBoard?: GameViewSchema.Board) => {
			const publication = view.readFn(previousBoard);
			const { detail } = publication.view;
			assert.ok(detail);
			assert.equal(detail.watchId, watchId);
			assert.deepEqual(detail.target, {
				kind: "live",
				itemId: item.id,
				itemUid: item.itemUid,
				location: item.location,
			});
			const [line] = detail.lines;
			assert.ok(line && detail.lines.length === 1);
			assert.equal(line.productionUid, Uids.holdWork);
			assert.equal(detail.actionLine, null);
			return {
				publication,
				detail,
				line,
			};
		};
		return {
			watchFn: (item: Item) => {
				watchId = view.watchFn(item.id);
				const { publication, detail, line } = liveFn(item);
				assert.ok(publication.reset && publication.view.board);
				assert.ok(detail.canMake && line.playReady && line.enabled);
				assert.equal(detail.activeJob, undefined);
				assert.deepEqual(line.work, {
					status: "idle",
				});
				assert.deepEqual(line.inputs, [
					{
						inputIndex: 0,
						paid: false,
						ready: true,
						availableQuantity: 1,
					},
				]);
				view.consumeFn(publication);
				return publication.view.board;
			},
			paidFn: ({
				item,
				job,
				ore,
				previousBoard,
				withoutOre,
			}: {
				item: Item;
				job: Job;
				ore: Item;
				previousBoard: GameViewSchema.Board;
				withoutOre: GameViewSchema.Board;
			}) => {
				const { publication, detail, line } = liveFn(item, previousBoard);
				assert.ok(line.enabled && line.controls.canCancel && !detail.canMake && !line.playReady);
				assert.deepEqual(line.inputs, [
					{
						inputIndex: 0,
						paid: true,
						ready: true,
					},
				]);
				assert.deepEqual(line.work, {
					status: "running",
					jobId: job.id,
					remainingMs: job.remainingMs,
					durationMs: job.durationMs,
				});
				const { readSequence: sequence } = publication;
				const space = item.location.space;
				const start = {
					kind: "production-started",
					sequence,
					space,
					ownerItemId: item.id,
					productionUid: job.productionUid,
				};
				assert.deepEqual(
					publication.view.hints.filter(({ kind }) => kind !== "audio"),
					[
						start,
						{
							kind: "material-consumed",
							sequence,
							space,
							sourceItemId: ore.id,
							ownerItemId: item.id,
						},
					],
				);
				const unseen = view.readFn(withoutOre);
				assert.equal(withoutOre.boardEpoch, previousBoard.boardEpoch);
				assert.equal(unseen.readSequence, sequence);
				assert.deepEqual(
					unseen.view.hints.filter(({ kind }) => kind !== "audio"),
					[
						start,
					],
				);
				view.consumeFn(publication);
			},
			waitingFn: (item: Item, job: Job, held: boolean) => {
				const { detail, line } = liveFn(item);
				assert.equal(line.controls.canCancel, !held);
				assert.equal(line.enabled, !held);
				assert.equal(detail.canMake, false);
				const work = {
					jobId: job.id,
					remainingMs: 0,
					durationMs: job.durationMs,
				};
				assert.deepEqual(detail.activeJob, work);
				assert.deepEqual(line.work, {
					status: "awaiting-outcome",
					...work,
				});
				assert.deepEqual(line.inputs, [
					{
						inputIndex: 0,
						paid: true,
						ready: true,
					},
				]);
			},
			retiredFn: (item: Item, removedAtSequence: number) => {
				const { detail } = view.readFn().view;
				assert.ok(detail && !detail.canMake);
				assert.equal(detail.watchId, watchId);
				assert.deepEqual(detail.target, {
					kind: "removed",
					itemId: item.id,
					itemUid: item.itemUid,
					removedAtSequence,
				});
				assert.equal(detail.activeJob, undefined);
				assert.deepEqual(
					detail.counters,
					Object.entries(item.counters ?? {}).map(([uid, counter]) => ({
						uid: Number(uid),
						...counter,
					})),
				);
				const freshWatch = view.watchFn(item.id);
				const missing = view.readFn().view.detail;
				assert.ok(missing && missing.watchId === freshWatch);
				assert.deepEqual(missing.target, {
					kind: "unavailable",
				});
				view.watchFn(null);
				assert.equal(view.readFn().view.detail, null);
			},
			cancelFn: (item: Item, completedJobId: number) => {
				const ore = spawnFn(Uids.ore, {
					space: item.location.space,
					position: {
						x: 2,
						y: 0,
					},
				});
				const job = player.startJobFn(item, Uids.holdWork);
				const before = view.contextFn();
				const paid = liveFn(item).detail;
				assert.deepEqual(paid.activeJob, {
					jobId: job.id,
					remainingMs: job.remainingMs,
					durationMs: job.durationMs,
				});
				assert.equal(player.cancelJobFn(item, completedJobId), false);
				assert.deepEqual(view.contextFn(), before);
				assert.deepEqual(liveFn(item).detail, paid);
				assert.equal(player.cancelJobFn(item, job.id), true);
				const cancelled = view.contextFn();
				assert.equal(cancelled.population.jobs, before.population.jobs - 1);
				assert.equal(cancelled.population.items, before.population.items);
				assert.equal(player.cancelJobFn(item, job.id), false);
				assert.deepEqual(view.contextFn(), cancelled);
				const { publication, detail, line } = liveFn(item);
				assert.equal(detail.activeJob, undefined);
				assert.deepEqual(detail.counters, paid.counters);
				assert.deepEqual(line.work, {
					status: "idle",
				});
				assert.deepEqual(line.inputs, [
					{
						inputIndex: 0,
						paid: false,
						ready: false,
						availableQuantity: 0,
					},
				]);
				assert.ok(publication.view.board?.actors.every(({ id }) => id !== ore.id));
			},
		} as const;
	});
