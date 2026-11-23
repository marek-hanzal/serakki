import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";

it("advertises the Action shortcut exactly while payable close material remains", async () => {
	const config = createJobTestConfig(100);
	const forge = config.items[U.forge]!;
	const line = forge.production!.lines[0]!;
	forge.trigger = "action";
	line.runWhile = undefined;
	line.input = [
		{
			type: "materials",
			quantity: 1,
			query: {
				distance: "close",
				selector: {
					type: "item",
					itemUid: U.water,
				},
			},
		},
	];
	// Two Close neighbors pay two starts; the far Water never pays.
	config.spaces.find(({ uid }) => uid === U.home)!.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.water,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.water,
			x: 3,
			y: 0,
		},
		{
			itemUid: U.water,
			x: 1,
			y: 1,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDropFixtureFx(config);
				const owner = fixture
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("The shortcut fixture lost its owner.");
				fixture.controlFn("view.set", {
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: null,
				});
				const shortcutFn = () =>
					fixture.viewFn().board?.actors.find(({ id }) => id === owner.id)
						?.shortcutAvailable;
				const startFn = () =>
					fixture.resultFn(
						fixture.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: U.line,
							},
						}),
					);
				expect(shortcutFn()).toBe(true);
				startFn();
				const [job] = fixture.readCheckpointFn().state.jobs;
				if (job === undefined) throw new Error("The paid start created no Job.");
				fixture.resultFn(
					fixture.commandFn({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							jobId: job.id,
						},
					}),
				);
				expect(shortcutFn()).toBe(true);
				startFn();
				fixture.resultFn(
					fixture.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}),
				);
				const idle = fixture.readCheckpointFn().state;
				expect(idle.jobs).toEqual([]);
				expect(idle.items.filter(({ itemUid }) => itemUid === U.water)).toHaveLength(1);
				expect(shortcutFn()).toBe(false);
			}),
		),
	);
});
