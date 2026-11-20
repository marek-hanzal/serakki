import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { z } from "zod";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("Studio MCP project configuration", () => {
	it("replaces only supplied Project sections while preserving identity and unrelated unfinished authoring", async () => {
		const notifyProjectChanged = vi.fn();
		const { ownership, port, repository } = await createMcpHarness(
			Effect.runPromise,
			notifyProjectChanged,
		);
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...studioTestPayload.config,
					meta: {
						...studioTestPayload.config.meta,
						id: "project-json",
					},
				},
				resources: studioTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn("project-json");
		const client = await connectMcpClient(port);

		const read = await client.callTool({
			name: "project_json",
			arguments: {
				section: "meta",
			},
		});
		const content = read.content[0];
		if (content?.type !== "text") throw new Error("Missing project_json text.");
		const config = z
			.object({
				token: z.string(),
				config: z
					.object({
						meta: z
							.object({
								id: z.string(),
							})
							.passthrough(),
					})
					.passthrough(),
			})
			.passthrough()
			.parse(JSON.parse(content.text));
		expect(config.config).toEqual({
			meta: {
				...studioTestPayload.config.meta,
				id: "project-json",
			},
		});
		const materials = studioTestPayload.config.materials.map((material) => ({
			...material,
			title: "Water surface",
			roughness: {
				factor: 0.2,
				artworkUid: U.waterArtwork,
			},
		}));

		const edited = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				token: config.token,
				patch: {
					materials,
					atmospheres: [
						{
							lighting: {
								shadowCapacity: 1,
								phases: [],
							},
							uid: U.atmosphere,
							title: "Default",
						},
					],
					cursors: {
						default: {
							artwork: U.waterArtwork,
							hotspotX: 8,
							hotspotY: 4,
						},
					},
					meta: {
						title: "Renamed game",
						defaultSpaceSize: {
							width: 3,
							height: 2,
						},
					},
				},
			}),
		});
		expect(edited.isError).not.toBe(true);
		const project = await Effect.runPromise(repository.readProjectFx("project-json"));
		if (project === null) throw new Error("Expected the edited project.");
		expect(project?.config.meta).toEqual({
			...studioTestPayload.config.meta,
			id: "project-json",
			title: "Renamed game",
			defaultSpaceSize: {
				width: 3,
				height: 2,
			},
		});
		expect(project?.config.start).toEqual(studioTestPayload.config.start);
		expect(project.config.materials).toMatchObject(materials);

		expect(project.config.cursors).toEqual({
			default: {
				artwork: U.waterArtwork,
				hotspotX: 8,
				hotspotY: 4,
			},
		});
		expect(project?.config.itemById).toEqual(
			new Map(
				Object.entries(studioTestPayload.config.items).map(([uid, item]) => [
					Number(uid),
					item,
				]),
			),
		);
		expect(notifyProjectChanged).toHaveBeenCalledExactlyOnceWith("project-json");

		const stale = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				token: config.token,
				patch: {
					resources: studioTestPayload.config.resources,
				},
			}),
		});
		expect(stale.isError).toBe(true);
		expect(notifyProjectChanged).toHaveBeenCalledOnce();

		await Effect.runPromise(
			repository.createProjectFx({
				version: project.version,
				resources: studioTestPayload.resources,
				config: serializeGameConfigFn({
					...project.config,
					meta: {
						...project.config.meta,
						id: "project-unfinished",
					},
					start: {
						...project.config.start,
						initialSpaceUids: [
							U.initial,
							999991,
						],
					},
					groups: [],
				}),
			}),
		);
		ownership.setProjectContextFn("project-unfinished");
		const unrelatedEdit = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				token: await readMcpProjectTokenFn(client),
				patch: {
					atmospheres: [
						{
							lighting: {
								shadowCapacity: 1,
								phases: [],
							},
							uid: U.atmosphere,
							title: "Default",
						},
					],
					cursors: {},
					meta: {
						title: "Keep working",
						defaultSpaceSize: project.config.meta.defaultSpaceSize,
					},
				},
			}),
		});
		expect(unrelatedEdit.isError).not.toBe(true);
		const afterUnrelated = await Effect.runPromise(
			repository.readProjectFx("project-unfinished"),
		);
		expect(afterUnrelated?.config.itemById).toEqual(project.config.itemById);
		const emptyPatch = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				token: readMcpReceiptTokenFn(unrelatedEdit),
				patch: {},
			}),
		});
		expect(emptyPatch.isError).toBe(true);
		expect(
			(await Effect.runPromise(repository.readProjectFx("project-unfinished")))?.revision,
		).toBe(afterUnrelated?.revision);
		expect(
			(await Effect.runPromise(repository.readProjectFx("project-unfinished")))?.config
				.cursors,
		).toEqual({});
		expect(
			(await Effect.runPromise(repository.readProjectFx("project-unfinished")))?.config.meta
				.title,
		).toBe("Keep working");
	});
});
