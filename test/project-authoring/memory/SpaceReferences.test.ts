import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { createRootSource } from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

const spaceFn = (uid: string, target?: string) =>
	SpaceSchema.parse({
		uid,
		title: uid,
		atmosphereUid: "atmosphere:default",
		width: 2,
		height: 2,
		board: [],
		...(target === undefined
			? {}
			: {
					interval: [
						{
							uid: "interval",
							intervalMs: 1000,
							lines: [
								{
									uid: `reset:${uid}`,
									title: "Reset",
									input: [],
									outcome: {
										type: "sequence",
										outcome: [
											{
												type: "space-reset",
												spaceUid: target,
											},
										],
									},
								},
							],
						},
					],
				}),
	});

it("guards Space-owned timer references without blocking unchanged unfinished Spaces", async () => {
	const onChangeFx = vi.fn(() => Effect.void);
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
			onChangeFx,
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: createRootSource({
				spaces: [
					spaceFn("initial", "remote"),
					spaceFn("remote"),
				],
			}).value,
			resources: studioTestPayload.resources.filter(({ uid }) => uid === "hero"),
		}),
	);
	const replaceSpacesFx = (current: ProjectPayloadSchema.Type, spaces: SpaceSchema.Type[]) =>
		repository.replaceConfigFx({
			projectId: current.projectId,
			expectedRevision: current.revision,
			config: {
				...serializeGameConfigFn(current.config),
				spaces,
			},
		});
	expect(
		validateConfigReferencesFn({
			config: project.config,
			provenance: {
				itemSourceById: new Map(),
			},
		}),
	).toEqual([]);
	onChangeFx.mockClear();
	const path = JSON.stringify([
		"spaces",
		0,
		"interval",
		0,
		"lines",
		0,
		"outcome",
		"outcome",
		0,
		"spaceUid",
	]);
	await expect(
		Effect.runPromise(
			replaceSpacesFx(
				project,
				project.config.spaces.filter(({ uid }) => uid !== "remote"),
			),
		),
	).rejects.toThrow(path);
	await expect(
		Effect.runPromise(
			replaceSpacesFx(project, [
				spaceFn("initial", "missing"),
				spaceFn("remote"),
			]),
		),
	).rejects.toThrow(path);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(onChangeFx).not.toHaveBeenCalled();
	const repaired = await Effect.runPromise(
		replaceSpacesFx(project, [
			spaceFn("initial", "initial"),
		]),
	);
	expect(repaired.revision).toBeGreaterThan(project.revision);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toMatchObject({
		revision: repaired.revision,
		config: repaired.config,
	});
	expect(onChangeFx).toHaveBeenCalledOnce();
	expect(
		validateConfigReferencesFn({
			config: repaired.config,
			provenance: {
				itemSourceById: new Map(),
			},
		}),
	).toEqual([]);

	// Shape-valid unfinished sources remain editable; array order does not change an owner.
	const unfinished = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...serializeGameConfigFn(project.config),
				meta: {
					...project.config.meta,
					id: "unfinished",
				},
				spaces: [
					spaceFn("initial", "missing"),
					spaceFn("remote"),
				],
			},
			resources: studioTestPayload.resources.filter(({ uid }) => uid === "hero"),
		}),
	);
	const reordered = await Effect.runPromise(
		replaceSpacesFx(
			unfinished,
			[
				...unfinished.config.spaces,
			].reverse(),
		),
	);
	const unchangedOwner = reordered.config.spaces.find(({ uid }) => uid === "initial");
	if (unchangedOwner === undefined) throw new Error("Missing unfinished Space.");
	const removedUnrelated = await Effect.runPromise(
		replaceSpacesFx(reordered, [
			unchangedOwner,
		]),
	);
	onChangeFx.mockClear();
	await expect(
		Effect.runPromise(
			replaceSpacesFx(removedUnrelated, [
				{
					...unchangedOwner,
					title: "Changed unfinished",
				},
			]),
		),
	).rejects.toThrow(path);
	expect(await Effect.runPromise(repository.readProjectFx(unfinished.projectId))).toMatchObject({
		revision: removedUnrelated.revision,
		config: removedUnrelated.config,
	});
	expect(onChangeFx).not.toHaveBeenCalled();
});
