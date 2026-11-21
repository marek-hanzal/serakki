import { Effect } from "effect";
import { expect, it } from "vitest";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/engine-worker/support/createSessionFixtureFx";

it("keeps interleaved work attached to its exact owner across Spaces", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn(1000);
				config.spaces.push({
					...config.spaces[0]!,
					uid: 11,
					title: "Remote",
					board: [],
				});
				config.start.initialSpaceUids.push(11);
				const checkpoint = CheckpointSchema.parse({
					sequence: 0,
					identityCursor: 10,
					random: [
						1,
						2,
						3,
						4,
					],
					state: {
						timeOfDayMs: 43_200_000,
						currentSpace: 1,
						cheats: {
							everEnabled: true,
							speedUpGameplay: false,
						},
						spaces: [
							{
								id: 1,
								ownerId: 0,
								creatingDef: 10,
								activeDef: 10,
							},
							{
								id: 2,
								ownerId: 0,
								creatingDef: 11,
								activeDef: 11,
							},
						],
						items: [
							{
								id: 3,
								revision: 4,
								itemUid: 1,
								location: {
									space: 1,
									position: {
										x: 0,
										y: 0,
									},
								},
							},
							{
								id: 5,
								revision: 6,
								itemUid: 1,
								location: {
									space: 2,
									position: {
										x: 0,
										y: 0,
									},
								},
							},
							{
								id: 7,
								revision: 8,
								itemUid: 1,
								location: {
									space: 1,
									position: {
										x: 1,
										y: 0,
									},
								},
							},
						],
						jobs: [
							{
								id: 9,
								ownerItemId: 5,
								productionUid: 30,
								durationMs: 1000,
								remainingMs: 800,
							},
							{
								id: 10,
								ownerItemId: 3,
								productionUid: 30,
								durationMs: 1000,
								remainingMs: 500,
							},
						],
					},
				});
				const fixture = yield* createSessionFixtureFx({
					open: {
						...createSessionOpenFn(config),
						initial: {
							kind: "restore",
							checkpoint,
						},
					},
				});
				fixture.execution.setSelectionFn({
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: null,
				});
				const before = yield* fixture.inspectFx;
				const home = yield* fixture.execution.readProjectionFx(null);
				expect(home?.view.board?.actors.map(({ id }) => id)).toEqual([
					3,
					7,
				]);
				expect(home?.view.board?.actors[0]).toMatchObject({
					running: true,
					jobProgress: {
						remainingMs: 500,
						durationMs: 1_000,
					},
				});
				expect(home?.view.board?.actors[1]?.running).toBe(false);
				expect(yield* fixture.inspectFx).toEqual(before);
				yield* fixture.commandFx({
					op: "studio.showSpace",
					payload: {
						space: 2,
					},
				});
				const remote = yield* fixture.execution.readProjectionFx(null);
				expect(remote?.view.board?.actors.map(({ id }) => id)).toEqual([
					5,
				]);
				expect(remote?.view.board?.actors[0]).toMatchObject({
					running: true,
					jobProgress: {
						remainingMs: 800,
						durationMs: 1_000,
					},
				});
				expect((yield* fixture.inspectFx).state.jobs).toEqual(before.state.jobs);
			}),
		),
	);
});
