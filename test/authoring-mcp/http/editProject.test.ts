import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { z } from "zod";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("editor MCP project configuration", () => {
	it("reads JSON config and replaces only supplied complete sections", async () => {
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
					...editorTestPayload.config,
					meta: {
						...editorTestPayload.config.meta,
						id: "project-json",
					},
				},
				resources: editorTestPayload.resources,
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
		expect(config).toMatchObject({
			projectId: "project-json",
			revision: created.revision,
			version: "1.0",
			config: {
				meta: {
					...editorTestPayload.config.meta,
					id: "project-json",
				},
				resources: editorTestPayload.config.resources,
				start: editorTestPayload.config.start,
			},
		});
		expect(config.config).not.toHaveProperty("items");

		const edited = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				revision: config.revision,
				patch: {
					meta: {
						title: "Renamed game",
						runtime: "mini",
						board: {
							width: 3,
							height: 2,
						},
					},
				},
			}),
		});
		expect(edited.content).toMatchObject([
			{
				text: expect.stringContaining("Replaced: meta"),
			},
		]);
		const project = await Effect.runPromise(repository.readProjectFx("project-json"));
		if (project === null) throw new Error("Expected the edited project.");
		expect(project?.config.meta).toEqual({
			...editorTestPayload.config.meta,
			id: "project-json",
			title: "Renamed game",
			board: {
				width: 3,
				height: 2,
			},
		});
		expect(project?.config.start).toEqual(editorTestPayload.config.start);
		expect(project?.config.itemById).toEqual(
			new Map(Object.entries(editorTestPayload.config.items)),
		);
		expect(notifyProjectChanged).toHaveBeenCalledExactlyOnceWith("project-json");

		const stale = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				revision: created.revision,
				patch: {
					resources: editorTestPayload.config.resources,
				},
			}),
		});
		expect(stale.isError).toBe(true);
		expect(notifyProjectChanged).toHaveBeenCalledOnce();

		const misspelled = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				patch: {
					resources: editorTestPayload.config.resources,
					starts: editorTestPayload.config.start,
				},
			}),
		});
		expect(misspelled.isError).toBe(true);
		expect(notifyProjectChanged).toHaveBeenCalledOnce();
		for (const [name, args, reason] of [
			[
				"edit_project",
				jsonToolInputFn({
					patch: {
						meta: {
							title: "Unpinned",
							board: {
								width: 3,
								height: 2,
							},
						},
					},
				}),
				"revision",
			],
			[
				"edit_project",
				jsonToolInputFn({
					revision: project.revision,
					patch: {
						resources: {
							hero: "item-water",
						},
					},
				}),
				"resources.hero",
			],
			[
				"edit_project",
				jsonToolInputFn({
					revision: project.revision,
					patch: {
						resources: {
							hero: "hero",
							"avatar-01": "hero",
							"avatar-02": "hero",
						},
					},
				}),
				"resources.avatar-02",
			],
			[
				"edit_project_layout",
				{
					revision: project.revision,
					board: {
						width: 43,
						height: 2,
					},
				},
				"42",
			],
		] as const) {
			const rejected = await client.callTool({
				name,
				arguments: args,
			});
			expect(rejected.isError, name).toBe(true);
			expect(rejected.content[0], name).toMatchObject({
				text: expect.stringContaining(reason),
			});
		}
		expect(notifyProjectChanged).toHaveBeenCalledOnce();
		expect((await Effect.runPromise(repository.readProjectFx("project-json")))?.revision).toBe(
			project.revision,
		);

		const unfinished = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: "project-json",
				expectedRevision: project.revision,
				config: serializeGameConfigFn({
					...project.config,
					start: {
						...project.config.start,
						spaces: [
							{
								space: 0,
								templateUid: "missing-template",
							},
						],
					},
				}),
			}),
		);
		const unrelatedEdit = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				revision: unfinished.revision,
				patch: {
					meta: {
						title: "Keep working",
						runtime: "mini",
						board: project.config.meta.board,
					},
				},
			}),
		});
		expect(unrelatedEdit.isError).not.toBe(true);
		expect(
			(await Effect.runPromise(repository.readProjectFx("project-json")))?.config.meta.title,
		).toBe("Keep working");
	});
});
