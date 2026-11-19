import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { EditMaterialInputSchema } from "~studio/authoring-mcp/schema/EditMaterialInputSchema";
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
	it("writes only the selected Material and rejects a replayed token", async () => {
		const { ownership, port, repository } = await createMcpHarness();
		const base = studioTestPayload.config.materials[0]!;
		const other = {
			...base,
			uid: 6001,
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
				artworkUid: U.waterArtwork,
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
		expect(after?.config.materials).toEqual([
			other,
			expect.objectContaining(material),
		]);
		expect((await client.callTool(request)).isError).toBe(true);
		const unknown = await client.callTool({
			name: "edit_material",
			arguments: jsonToolInputFn({
				token,
				material: {
					...material,
					uid: 999991,
				},
			}),
		});
		expect(unknown.isError).toBe(true);
		expect(await readMcpProjectTokenFn(client)).toBe(token);
	});

	it("creates Materials in one commit, assigns the generated identity and rejects invalid batches without partial publication", async () => {
		const { ownership, port, repository } = await createMcpHarness();
		const projectId = "material-create";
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
				},
				resources: studioTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn(projectId);
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const token = await readMcpProjectTokenFn(client);
		const before = await Effect.runPromise(repository.readProjectFx(projectId));
		const materials = [
			{
				title: "First",
				artworkUid: U.waterArtwork,
				roughness: {
					factor: 0.5,
				},
			},
			{
				title: "Second",
				artworkUid: U.waterArtwork,
			},
		];
		const request = {
			name: "create_materials",
			arguments: jsonToolInputFn({
				token,
				materials,
			}),
		};
		const created = await client.callTool(request);
		const receipt = z
			.object({
				materialUids: z.array(IdSchema).length(2),
				token: z.string(),
			})
			.parse(created.structuredContent);
		expect(new Set(receipt.materialUids).size).toBe(2);
		const after = await Effect.runPromise(repository.readProjectFx(projectId));
		expect(after?.revision).not.toBe(before?.revision);
		expect(after?.config.materials.slice(0, before?.config.materials.length)).toEqual(
			before?.config.materials,
		);
		expect(after?.config.itemById).toEqual(before?.config.itemById);
		expect(after?.config.materials.slice(-2)).toMatchObject(
			materials.map((material, index) => ({
				...material,
				uid: receipt.materialUids[index],
				baked: expect.anything(),
			})),
		);
		expect(
			after?.resources.some(
				({ uid, type }) =>
					type === "material" &&
					Object.values(
						after.config.materials.find(
							(material) => material.uid === receipt.materialUids[0],
						)?.baked?.resources ?? {},
					).includes(uid),
			),
		).toBe(true);
		expect((await client.callTool(request)).isError).toBe(true);
		const invalid = await client.callTool({
			name: "create_materials",
			arguments: jsonToolInputFn({
				token: receipt.token,
				materials: [
					materials[0],
					{
						title: "Invalid",
						artworkUid: 999992,
					},
				],
			}),
		});
		expect(invalid.isError).toBe(true);
		expect(await readMcpProjectTokenFn(client)).toBe(receipt.token);
		expect(
			(await Effect.runPromise(repository.readProjectFx(projectId)))?.config.materials,
		).toEqual(after?.config.materials);
		const assigned = await client.callTool({
			name: "edit_item",
			arguments: jsonToolInputFn({
				token: receipt.token,
				itemUid: U.water,
				patch: {
					artwork: {
						...studioTestPayload.config.items[U.water]!.artwork,
						materialUid: receipt.materialUids[0],
					},
				},
			}),
		});
		expect(assigned.isError).not.toBe(true);
		const projected = await client.callTool({
			name: "item_read",
			arguments: {
				itemUid: U.water,
				format: "json",
				fields: [
					"uid",
					"artwork",
				],
			},
		});
		const block = projected.content[0];
		if (block?.type !== "text") throw new Error("Missing projected Item JSON.");
		expect(JSON.parse(block.text)).toEqual({
			token: readMcpReceiptTokenFn(assigned),
			fields: [
				"uid",
				"artwork",
			],
			item: {
				uid: U.water,
				artwork: {
					...studioTestPayload.config.items[U.water]!.artwork,
					materialUid: receipt.materialUids[0],
				},
			},
		});
		await Effect.runPromise(repository.awaitProjectIdleFx(projectId));
		const saved = await Effect.runPromise(repository.readProjectFx(projectId));
		expect(saved?.config.itemById.get(U.water)?.artwork.materialUid).toBe(
			receipt.materialUids[0],
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(projectId));
		if (root === null) throw new Error("Missing disposable project root.");
		const disk = JSON.parse(await readFile(join(root, "project.json"), "utf8"));
		expect(disk.config.materials.slice(-2)).toMatchObject(
			materials.map((material, index) => ({
				...material,
				uid: receipt.materialUids[index],
				baked: expect.anything(),
			})),
		);
		expect(disk.config.items[U.water].artwork.materialUid).toBe(receipt.materialUids[0]);
		const refreshed = await Effect.runPromise(repository.refreshProjectFx(projectId));
		expect(refreshed.project.config.itemById.get(U.water)?.artwork.materialUid).toBe(
			receipt.materialUids[0],
		);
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
