import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { EditMaterialInputSchema } from "~/authoring-mcp/schema/EditMaterialInputSchema";
import { z } from "zod";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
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
	it("writes only the selected Material and rejects a replayed token", async () => {
		const { ownership, port, repository } = await createMcpHarness();
		const base = studioTestPayload.config.materials[0]!;
		const other = {
			...base,
			uid: "other-material",
			title: "Other Material",
		};
		const projectId = "material-edit";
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
						id: projectId,
					},
					materials: [
						other,
						base,
					],
				},
				resources: studioTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn(projectId);
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const read = await client.callTool({
			name: "material_read",
			arguments: {
				materialUid: base.uid,
			},
		});
		const input = EditMaterialInputSchema.parse(read.structuredContent);
		expect(input.material).toEqual(base);
		const material = {
			...input.material,
			title: "Water surface",
			normal: {
				artworkUid: "item-water",
				strength: 1,
				influence: 1,
			},
		};
		const request = {
			name: "edit_material",
			arguments: jsonToolInputFn({
				token: input.token,
				material,
			}),
		};
		const result = await client.callTool(request);
		const token = readMcpReceiptTokenFn(result);
		expect(token).not.toBe(input.token);
		expect(result.structuredContent).toMatchObject({
			materialUid: material.uid,
		});
		const after = await Effect.runPromise(repository.readProjectFx(projectId));
		expect(after?.config.materials).toMatchObject([
			other,
			material,
		]);
		expect(after?.config.materials).toHaveLength(2);
		expect(after?.config.materials[0]).toEqual(other);
		expect((await client.callTool(request)).isError).toBe(true);
		const unknown = await client.callTool({
			name: "edit_material",
			arguments: jsonToolInputFn({
				token,
				material: {
					...material,
					uid: "missing-material",
				},
			}),
		});
		expect(unknown.isError).toBe(true);
		expect(await readMcpProjectTokenFn(client)).toBe(token);
	});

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
		await Effect.runPromise(ownership.startLocalFx);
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
				artworkUid: "item-water",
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
								type: "off",
								maxBrightness: 0.9,
								shadowCapacity: 1,
							},
							uid: "atmosphere:default",
							title: "Default",
						},
					],
					cursors: {
						back: {
							artwork: "item-water",
							hotspotX: 33,
							hotspotY: 24,
						},
						queue: {
							artwork: "item-water",
							hotspotX: 50,
							hotspotY: 50,
						},
						default: {
							artwork: "item-water",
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
			back: {
				artwork: "item-water",
				hotspotX: 33,
				hotspotY: 24,
			},
			queue: {
				artwork: "item-water",
				hotspotX: 50,
				hotspotY: 50,
			},
			default: {
				artwork: "item-water",
				hotspotX: 8,
				hotspotY: 4,
			},
		});
		expect(project?.config.itemById).toEqual(
			new Map(Object.entries(studioTestPayload.config.items)),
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
							"missing-template",
						],
					},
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
								type: "off",
								maxBrightness: 0.9,
								shadowCapacity: 1,
							},
							uid: "atmosphere:default",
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
