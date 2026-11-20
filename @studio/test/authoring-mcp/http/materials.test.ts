// long-file: 267 lines; one Material tool surface: token-replay edit isolation and atomic batch creation through assignment, save and refresh.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { EditMaterialInputSchema } from "~studio/authoring-mcp/schema/EditMaterialInputSchema";
import { z } from "zod";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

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

describe("Studio MCP Materials", () => {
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
			name: "edit_items",
			arguments: jsonToolInputFn({
				token: receipt.token,
				items: [
					{
						itemUid: U.water,
						patch: {
							artwork: {
								...studioTestPayload.config.items[U.water]!.artwork,
								materialUid: receipt.materialUids[0],
							},
						},
					},
				],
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
});
