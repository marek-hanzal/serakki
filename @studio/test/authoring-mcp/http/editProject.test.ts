import { z } from "zod";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("Studio MCP project configuration", () => {
	it("replaces only supplied Project sections while preserving identity", async () => {
		const notifyProjectChanged = vi.fn();
		const { client, repository } = await createMcpHarness({
			notifyProjectChangedFn: notifyProjectChanged,
			project: {
				config: {
					...studioTestPayload.config,
					meta: {
						...studioTestPayload.config.meta,
						id: "project-json",
					},
				},
				resources: studioTestPayload.resources,
			},
		});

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
	});
});
