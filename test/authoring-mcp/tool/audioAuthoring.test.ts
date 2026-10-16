import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { registerGameplayDesignToolsFx } from "~/authoring-mcp/tool/registerGameplayDesignToolsFx";
import { EditItemInputSchema } from "~/authoring-mcp/tool/EditItemInputSchema";
import { editItemFx } from "~/authoring-mcp/tool/editItemFx";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

const textFn = (response: CallToolResult) =>
	response.content
		.flatMap((part) =>
			part.type === "text"
				? [
						part.text,
					]
				: [],
		)
		.join("\n");

it("acquires audio tools lazily and persists exact playlist/SFX replacements and removals", async () => {
	const harness = await createProjectTestHarness("serakki-mcp-audio-");
	const server = new McpServer({
		name: "audio-test",
		version: "1.0.0",
	});
	const client = new Client({
		name: "audio-test",
		version: "1.0.0",
	});
	try {
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: editorTestPayload.config,
				resources: [
					...editorTestPayload.resources,
					{
						uid: "music-ambient",
						type: "music",
						bytes: createTestOggOpusBytesFn(),
					},
					{
						uid: "music-other",
						type: "music",
						bytes: createTestOggOpusBytesFn(),
					},
					{
						uid: "sfx-step",
						type: "sfx",
						bytes: createTestOggOpusBytesFn(),
					},
				],
			}),
		);
		// Resource identities are raw filename stems, not URI-style names.
		expect(project.resources.map(({ uid }) => uid)).toEqual(
			expect.arrayContaining([
				"music-ambient",
				"music-other",
				"sfx-step",
			]),
		);
		await Effect.runPromise(
			repository.saveResourceMetadataFx({
				expectedRevision: project.revision,
				projectId: project.projectId,
				resourceUid: "music-ambient",
				title: "Mystic Forest",
			}),
		);
		const readFx = () =>
			repository
				.readProjectFx(project.projectId)
				.pipe(
					Effect.flatMap((current) =>
						current === null
							? Effect.fail(new Error("Missing project."))
							: Effect.succeed(current),
					),
				);
		const notifyProjectChangedFn = vi.fn();
		const acquireToolsFx = registerGameplayDesignToolsFx({
			server,
			repository,
			notifyProjectChangedFn,
			readProjectFx: readFx,
			runToolFn: async (effect) => {
				try {
					const result = await Effect.runPromise(
						effect.pipe(Effect.provideService(ProjectRepository, repository)),
					);
					return typeof result === "string"
						? {
								content: [
									{
										type: "text",
										text: result,
									},
								],
							}
						: result;
				} catch (cause) {
					return {
						isError: true,
						content: [
							{
								type: "text",
								text: String(cause),
							},
						],
					};
				}
			},
		});
		expect(server.toolInputSchemaJson("audio_collection")).toBeUndefined();
		await Effect.runPromise(acquireToolsFx);
		const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
		await server.connect(serverTransport);
		await client.connect(clientTransport);
		const callFn = (name: string, args: Record<string, unknown> = {}) =>
			client.callTool({
				name,
				arguments: args,
			});
		const tools = await client.listTools();
		expect(tools.tools.map((tool) => tool.name)).toEqual(
			expect.arrayContaining([
				"audio_collection",
			]),
		);
		const music = textFn(
			await callFn("audio_collection", {
				type: "music",
				query: "Mystic Forest",
			}),
		);
		expect(music).toContain("UID: music-ambient");
		expect(music).not.toContain("UID: sfx-step");
		const first = textFn(
			await callFn("audio_collection", {
				type: "music",
				limit: 1,
			}),
		);
		const second = textFn(
			await callFn("audio_collection", {
				type: "music",
				page: 2,
				limit: 1,
			}),
		);
		expect(first).toContain("Has next page: true");
		expect(second).toContain("UID: music-other");
		expect(
			textFn(
				await callFn("audio_collection", {
					type: "sfx",
				}),
			),
		).toContain("UID: sfx-step");
		expect(
			textFn(
				await callFn("audio_collection", {
					type: "sfx",
					page: 2,
				}),
			),
		).toContain("Returned resources: 0");
		const initial = await Effect.runPromise(readFx());
		const patch = {
			music: {
				playlist: [
					"music-ambient",
					"music-other",
				],
			},
			sfx: {
				events: {
					"item:moved": "sfx-step",
				},
			},
		};
		const edit = await callFn("edit_project", {
			input: JSON.stringify({
				revision: initial.revision,
				patch,
			}),
		});
		expect(edit.isError).not.toBe(true);
		const saved = await Effect.runPromise(readFx());
		expect(saved.config.music).toEqual(patch.music);
		expect(saved.config.sfx).toEqual(patch.sfx);
		const projected = JSON.parse(textFn(await callFn("project_json")));
		expect(projected.revision).toBe(saved.revision);
		expect(projected.config.music).toEqual(patch.music);
		expect(projected.config.sfx).toEqual(patch.sfx);
		expect(projected.config).not.toHaveProperty("items");
		expect(projected.config).not.toHaveProperty("$schema");
		const stale = await callFn("edit_project", {
			input: JSON.stringify({
				revision: initial.revision,
				patch: {
					music: null,
				},
			}),
		});
		expect(stale.isError).toBe(true);
		const invalid = await callFn("edit_project", {
			input: JSON.stringify({
				revision: saved.revision,
				patch: {
					sfx: {
						events: {
							invented: "sfx-step",
						},
					},
				},
			}),
		});
		expect(invalid.isError).toBe(true);
		expect((await Effect.runPromise(readFx())).revision).toBe(saved.revision);
		expect(notifyProjectChangedFn).toHaveBeenCalledTimes(1);
		// A discovered Music UID also remains usable on one Item, independently of the playlist.
		await Effect.runPromise(
			editItemFx({
				input: EditItemInputSchema.parse({
					itemUid: "water",
					revision: saved.revision,
					patch: {
						music: "music-ambient",
					},
				}),
				project: saved,
				notifyProjectChangedFn,
			}).pipe(Effect.provideService(ProjectRepository, repository)),
		);
		const assigned = await Effect.runPromise(readFx());
		expect(requireConfigItem(assigned.config, "water").music).toBe("music-ambient");
		expect(
			(
				await callFn("edit_project", {
					input: JSON.stringify({
						revision: assigned.revision,
						patch: {
							music: null,
						},
					}),
				})
			).isError,
		).not.toBe(true);
		const clearedMusic = await Effect.runPromise(readFx());
		expect(clearedMusic.config).not.toHaveProperty("music");
		expect(clearedMusic.config.sfx).toEqual(patch.sfx);
		expect(requireConfigItem(clearedMusic.config, "water").music).toBe("music-ambient");
		expect(
			(
				await callFn("edit_project", {
					input: JSON.stringify({
						revision: clearedMusic.revision,
						patch: {
							sfx: null,
						},
					}),
				})
			).isError,
		).not.toBe(true);
		const final = await Effect.runPromise(readFx());
		expect(final.config).not.toHaveProperty("sfx");
		expect(final.config).not.toHaveProperty("music");
		expect(final.config.meta).toEqual(initial.config.meta);
		expect(final.config.templates).toEqual(initial.config.templates);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(
			(await Effect.runPromise(reopened.readProjectFx(project.projectId)))?.config,
		).toEqual(final.config);
	} finally {
		await client.close();
		await server.close();
		await harness.close();
	}
});
