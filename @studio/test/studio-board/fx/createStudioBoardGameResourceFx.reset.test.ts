import { Effect, SubscriptionRef } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createFixtureFn } from "~test/studio-command/fx/createClientStudioCommandBridgeFx.board.test/fixture";
import { failedCreationProject } from "./createStudioBoardGameResourceFx.release.test/failedCreationProject";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("resets into an explicit Space without changing Project Start, and rejects an unknown Space before retiring the live game", async () => {
	const fixture = await createFixtureFn();
	const spaces = studioTestPayload.config.spaces ?? [];
	const template = spaces[0];
	if (template === undefined) throw new Error("Missing synthetic Space.");
	const spaceUid = 4000000001;
	const project = {
		...failedCreationProject,
		revision: failedCreationProject.revision + 1,
		config: prepareGameConfigFn({
			...studioTestPayload.config,
			spaces: [
				...spaces,
				{
					...template,
					uid: spaceUid,
				},
			],
		}),
	};
	const start = structuredClone(project.config.start);
	try {
		await Effect.runPromise(fixture.owner.syncFx(project));
		const selected = await Effect.runPromise(
			fixture.owner.runCommandsFx(project, [
				{
					id: "selected",
					type: "reset",
					data: {
						spaceUid,
					},
				},
			]),
		);
		expect(selected.status).toBe("success");
		const live = await Effect.runPromise(SubscriptionRef.get(fixture.owner.state));
		if (live.type !== "ready") throw new Error("Missing selected Board.");
		const snapshot = await live.resource.game.requestFn({
			op: "studio.inspectState",
			payload: {
				focus: {
					kind: "world",
				},
			},
		});
		if (snapshot.value.kind !== "world") throw new Error("Missing canonical world snapshot.");
		const world = snapshot.value.value;
		expect(world.spaces.find((space) => space.id === world.currentSpace)?.activeDef).toBe(
			spaceUid,
		);
		expect(project.config.start).toEqual(start);
		const rejected = await Effect.runPromise(
			fixture.owner.runCommandsFx(project, [
				{
					id: "invalid",
					type: "reset",
					data: {
						spaceUid: spaceUid + 1,
					},
				},
			]),
		);
		expect(rejected.status).toBe("failed");
		const retained = await Effect.runPromise(SubscriptionRef.get(fixture.owner.state));
		if (retained.type !== "ready") throw new Error("The failed reset retired the live Board.");
		expect(retained.resource.game).toBe(live.resource.game);
		await Effect.runPromise(
			fixture.owner.runCommandsFx(project, [
				{
					id: "default",
					type: "reset",
				},
			]),
		);
		const restored = await Effect.runPromise(SubscriptionRef.get(fixture.owner.state));
		if (restored.type !== "ready") throw new Error("Missing default Board.");
		expect(restored.resource.game.config.start.currentSpaceUid).toBe(start.currentSpaceUid);
		expect(project.config.start).toEqual(start);
	} finally {
		await fixture.closeFn();
	}
});
