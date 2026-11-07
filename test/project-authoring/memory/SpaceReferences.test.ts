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
					conditions: [
						{
							uid: "condition",
							title: "Condition",
							root: {
								type: "atmosphere-point",
								space: {
									type: "space",
									spaceUid: target,
								},
								atmosphereUid: "atmosphere:default",
								pointUid: "point",
							},
						},
					],
				}),
	});

it("guards Space-owned Condition references without publishing failed edits", async () => {
	const onChangeFx = vi.fn(() => Effect.void);
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
			onChangeFx,
		}),
	);
	const source = createRootSource({
		spaces: [
			spaceFn("initial", "remote"),
			spaceFn("remote"),
		],
	}).value;
	source.atmospheres[0]!.lighting.frames = [
		{
			uid: "point",
			title: "Point",
			time: 0,
			blend: {
				duration: 0,
				angle: null,
				irregularity: 0,
			},
			frame: {
				maxBrightness: 1,
				bloom: 0,
				saturation: 1,
				board: {
					color: "#ffffff",
					intensity: 0,
				},
				items: {
					color: "#ffffff",
					intensity: 0,
				},
			},
		},
	];
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: source,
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
		"conditions",
		0,
		"root",
		"space",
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
});
