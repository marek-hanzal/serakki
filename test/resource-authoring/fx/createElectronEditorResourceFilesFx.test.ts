import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { createElectronEditorResourceFilesFx } from "~/resource-authoring/fx/createElectronEditorResourceFilesFx";

describe("selected resource transport admission", () => {
	it("rejects a source path failure before native import dispatch", async () => {
		const failure = new Error("Selected file has no native identity.");
		const importResourcesFn = vi.fn(async () => ({
			type: "failure" as const,
			error: {
				operation: "upsert-resource" as const,
				message: "Unexpected dispatch.",
			},
		}));
		const files = Effect.runSync(
			createElectronEditorResourceFilesFx(() => ({
				editor: {
					importResourcesFn,
				},
				file: {
					readPathFn: () => {
						throw failure;
					},
				},
			})),
		);
		const error = await Effect.runPromise(
			Effect.flip(
				files.importResourcesFx({
					files: [
						new File([], "artwork.png"),
					],
					projectId: "project",
					source: "files",
					type: "artwork",
				}),
			),
		);
		expect(error).toMatchObject({
			operation: "upsert-resource",
			cause: failure,
		});
		expect(importResourcesFn).not.toHaveBeenCalled();
	});

	it("rejects malformed resource publication before it leaves the native boundary", async () => {
		const importResourcesFn = vi.fn<SerakkiElectronApi.Api["editor"]["importResourcesFn"]>();
		importResourcesFn.mockResolvedValue({
			type: "success",
			value: {
				project: undefined,
				resourceUids: [],
			},
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: Inject a malformed native reply to verify resource publication admission.
		} as never);
		const files = Effect.runSync(
			createElectronEditorResourceFilesFx(() => ({
				editor: {
					importResourcesFn,
				},
				file: {
					readPathFn: () => "/selected/artwork.png",
				},
			})),
		);
		const error = await Effect.runPromise(
			Effect.flip(
				files.importResourcesFx({
					files: [],
					projectId: "project",
					source: "files",
					type: "artwork",
				}),
			),
		);
		expect(error).toMatchObject({
			operation: "upsert-resource",
			message: "The imported artwork response is invalid.",
		});
	});
});
