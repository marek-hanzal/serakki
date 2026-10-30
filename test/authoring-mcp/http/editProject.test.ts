import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { z } from "zod";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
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
		const created = await Effect.runPromise(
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
			arguments: {},
		});
		const content = read.content[0];
		if (content?.type !== "text") throw new Error("Missing project_json text.");
		const config = z
			.object({
				revision: z.number(),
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
		const materials = studioTestPayload.config.materials.map((material) => ({
			...material,
			title: "Water surface",
			roughness: {
				factor: 0.2,
				artworkUid: "item-water",
			},
		}));
		const logic = {
			ruleSets: [
				{
					uid: "always",
					title: "Always",
					rules: [
						{
							type: "constant",
							value: true,
							not: false,
							hintTrue: "Ready.",
						},
					],
				},
			],
			conditions: [
				{
					uid: "available",
					title: "Available",
					ruleSets: [
						{
							ruleSetUid: "always",
							not: true,
						},
					],
				},
			],
			influences: [
				{
					uid: "warmth",
					title: "Warmth",
					conditionUid: "available",
					modifier: {
						type: "duration-adjustment",
						adjustMs: -500,
					},
				},
			],
		};
		const edited = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				revision: config.revision,
				patch: {
					...logic,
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
						board: {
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
			board: {
				width: 3,
				height: 2,
			},
		});
		expect(project?.config.start).toEqual(studioTestPayload.config.start);
		expect(project.config.materials).toEqual(materials);
		for (const field of [
			"ruleSets",
			"conditions",
			"influences",
		] as const)
			expect(project.config[field]).toEqual(logic[field]);
		for (const [name, field] of [
			[
				"ruleset",
				"ruleSets",
			],
			[
				"condition",
				"conditions",
			],
			[
				"influence",
				"influences",
			],
		] as const) {
			const definition = logic[field][0];
			const collection = await client.callTool({
				name: `${name}_collection`,
				arguments: {
					query: definition.uid,
				},
			});
			expect(collection.isError).not.toBe(true);
			expect(collection.content).toEqual([
				expect.objectContaining({
					type: "text",
					text: expect.stringContaining(definition.title),
				}),
			]);
			const read = await client.callTool({
				name: `${name}_read`,
				arguments: {
					uid: definition.uid,
				},
			});
			expect(read.isError).not.toBe(true);
			const text = read.content[0];
			if (text?.type !== "text") throw new Error("Missing catalog definition.");
			expect(JSON.parse(text.text)).toEqual({
				revision: project.revision,
				[name]: definition,
			});
		}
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
				revision: created.revision,
				patch: {
					resources: studioTestPayload.config.resources,
				},
			}),
		});
		expect(stale.isError).toBe(true);
		expect(notifyProjectChanged).toHaveBeenCalledOnce();

		const unfinished = await Effect.runPromise(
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
				revision: unfinished.revision,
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
						board: project.config.meta.board,
					},
				},
			}),
		});
		expect(unrelatedEdit.isError).not.toBe(true);
		const afterUnrelated = await Effect.runPromise(
			repository.readProjectFx("project-unfinished"),
		);
		for (const field of [
			"ruleSets",
			"conditions",
			"influences",
		] as const)
			expect(afterUnrelated?.config[field]).toEqual(logic[field]);
		const emptyPatch = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				revision: afterUnrelated?.revision,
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
