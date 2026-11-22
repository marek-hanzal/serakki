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
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";
import { toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

describe("Studio MCP Materials", () => {
	it("writes only the selected Material and rejects an unknown one", async () => {
		const base = studioTestPayload.config.materials[0]!;
		const other = {
			...base,
			uid: 6001,
			title: "Other Material",
		};
		const { client, project, repository } = await createMcpHarness({
			project: {
				config: {
					...studioTestPayload.config,
					materials: [
						other,
						base,
					],
				},
				resources: studioTestPayload.resources,
			},
		});
		const read = await client.callTool({
			name: "material_read",
			arguments: {
				materialUid: base.uid,
			},
		});
		const input = EditMaterialInputSchema.parse(toolJsonFn(read));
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
		const result = await client.callTool({
			name: "edit_material",
			arguments: jsonToolInputFn({
				token: input.token,
				material,
			}),
		});
		const token = readMcpReceiptTokenFn(result);
		expect(token).not.toBe(input.token);
		expect(toolJsonFn(result)).toEqual({
			materialUid: material.uid,
			token,
		});
		const after = await Effect.runPromise(repository.readProjectFx(project.projectId));
		expect(after?.config.materials).toEqual([
			other,
			expect.objectContaining(material),
		]);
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
		const {
			client,
			project: before,
			repository,
			token,
		} = await createMcpHarness({
			project: studioTestPayload,
		});
		const projectId = before.projectId;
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
		const created = await client.callTool({
			name: "create_materials",
			arguments: jsonToolInputFn({
				token,
				materials,
			}),
		});
		const receipt = z
			.object({
				materialUids: z.array(IdSchema).length(2),
				token: z.string(),
			})
			.parse(toolJsonFn(created));
		expect(new Set(receipt.materialUids).size).toBe(2);
		const after = await Effect.runPromise(repository.readProjectFx(projectId));
		expect(after?.revision).not.toBe(before.revision);
		expect(after?.config.materials.slice(0, before.config.materials.length)).toEqual(
			before.config.materials,
		);
		expect(after?.config.itemById).toEqual(before.config.itemById);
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
				fields: [
					"uid",
					"artwork",
				],
			},
		});
		expect(toolJsonFn(projected)).toEqual({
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
	});
});
