import "~test/application-backend/serverfn/mockStartServerFunctions";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Deferred, Effect, FileSystem } from "effect";
import { expect, it, vi } from "vitest";
import type { LocalBackend } from "~/application-backend/service/LocalBackend";
import { handleResourceImportFn } from "~/resource-authoring/handler/handleResourceImportFn";
import { handleResourceReplaceFn } from "~/resource-authoring/handler/handleResourceReplaceFn";
import { createProjectApiFixtureFn } from "./ProjectApi.test/fixture";
import { studioProjectIpcProject } from "~test/electron/studio-project/ipc/support/createStudioProjectIpcRepository";

const createMultipartSourceFn = () => {
	let source: ReadableStreamDefaultController<Uint8Array> | undefined;
	let finished = false;
	const readFn = vi.fn();
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>(
		{
			start(controller) {
				source = controller;
			},
			pull(controller) {
				readFn();
				if (readFn.mock.calls.length === 1)
					controller.enqueue(
						encoder.encode(
							'--boundary\r\nContent-Disposition: form-data; name="files"; filename="track.ogg"\r\nContent-Type: application/octet-stream\r\n\r\npartial',
						),
					);
			},
		},
		// Disable the Web stream's own prefetch so every pull represents consumer admission.
		{
			highWaterMark: 0,
		},
	);
	return {
		body,
		readFn,
		finishFn: () => {
			if (source === undefined) throw new Error("Missing multipart source.");
			finished = true;
			source.enqueue(encoder.encode("\r\n--boundary--\r\n"));
			source.close();
		},
		failFn: () => {
			if (!finished) source?.error(new Error("Upload test retired."));
		},
	};
};

const observeStagingFn = (backend: LocalBackend) => {
	const native = Effect.runSync(FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)));
	const roots: string[] = [];
	const fileSystem = FileSystem.make({
		...native,
		makeTempDirectoryScoped: (options) =>
			native
				.makeTempDirectoryScoped(options)
				.pipe(Effect.tap((root) => Effect.sync(() => roots.push(root)))),
	});
	const runPromiseFn: LocalBackend["runPromiseFn"] = (operation, options) =>
		Effect.runPromise(
			operation.pipe(
				Effect.provideService(FileSystem.FileSystem, fileSystem),
				Effect.provide(NodeServices.layer),
			),
			options,
		);
	return {
		roots,
		local: {
			...backend,
			runPromiseFn,
		},
	};
};

it.each([
	"import",
	"replace",
] as const)(
	"admits raw %s bytes under the transfer permit and retains staging until an accepted mutation settles after caller abort",
	async (kind) => {
		const fixture = createProjectApiFixtureFn();
		const probe = observeStagingFn(fixture.app.backend);
		const source = createMultipartSourceFn();
		const mutationStarted = Effect.runSync(Deferred.make<void>());
		const finishMutation = Effect.runSync(Deferred.make<void>());
		const committedFn = vi.fn();
		let stagedPath = "";
		const mutateFx = (path: string) =>
			Effect.gen(function* () {
				stagedPath = path;
				yield* Deferred.succeed(mutationStarted, undefined);
				yield* Deferred.await(finishMutation);
				committedFn();
				return studioProjectIpcProject;
			});
		vi.mocked(fixture.backend.importResourcesFx).mockImplementation(({ files }) => {
			const file = files[0];
			if (file === undefined) return Effect.die("Expected one staged import.");
			return mutateFx(file.path).pipe(
				Effect.map((project) => ({
					project,
					resourceUids: [
						"imported",
					],
				})),
			);
		});
		vi.mocked(fixture.repository.replaceResourceFx).mockImplementation(({ resource }) =>
			"path" in resource
				? mutateFx(resource.path)
				: Effect.die("Expected one staged replacement."),
		);
		const metadata =
			kind === "import"
				? {
						projectId: studioProjectIpcProject.projectId,
						type: "music",
					}
				: {
						projectId: studioProjectIpcProject.projectId,
						resourceUid: "resource-one",
						expectedRevision: 1,
						title: "Updated",
						type: "image",
					};
		const url = new URL(`http://localhost/api/studio/resources/${kind}`);
		url.searchParams.set("metadata", JSON.stringify(metadata));
		const abort = new AbortController();
		const init = {
			method: "POST",
			headers: {
				"content-type": "multipart/form-data; boundary=boundary",
				"x-serakki-client": "client-one",
				"x-serakki-generation": fixture.client.generation,
			},
			body: source.body,
			duplex: "half",
			signal: abort.signal,
		};
		const request = new Request(url, init);
		const transfers = fixture.backend.sourceTransfers;
		await Effect.runPromise(transfers.take(1));
		let holdingPermit = true;
		const admissionFn = vi.spyOn(transfers, "withPermits");
		const uploading = (kind === "import" ? handleResourceImportFn : handleResourceReplaceFn)({
			local: probe.local,
			request,
		});
		// A cancelled HTTP caller may lose its response; canonical mutation settlement remains required.
		const completed = Promise.allSettled([
			uploading,
		]);
		try {
			await vi.waitFor(() => expect(admissionFn).toHaveBeenCalledWith(1));
			expect(source.readFn).not.toHaveBeenCalled();
			expect(probe.roots).toEqual([]);
			await Effect.runPromise(transfers.release(1));
			holdingPermit = false;
			await vi.waitFor(async () => {
				const root = probe.roots[0];
				if (root === undefined) throw new Error("Multipart staging has not started.");
				expect(await readFile(join(root, "track.ogg"), "utf8")).toBe("partial");
			});
			expect(fixture.backend.importResourcesFx).not.toHaveBeenCalled();
			expect(fixture.repository.replaceResourceFx).not.toHaveBeenCalled();
			source.finishFn();
			await Effect.runPromise(Deferred.await(mutationStarted));
			expect(await readFile(stagedPath, "utf8")).toBe("partial");
			abort.abort();
			expect(await Effect.runPromise(transfers.takeIfAvailable(1))).toBe(false);
			expect(committedFn).not.toHaveBeenCalled();
			Effect.runSync(Deferred.succeed(finishMutation, undefined));
			await completed;
			expect(committedFn).toHaveBeenCalledOnce();
			expect(fixture.backend.notifyProjectChangedFn).toHaveBeenCalledExactlyOnceWith(
				studioProjectIpcProject.projectId,
				"client-one",
				fixture.client.generation,
			);
			await expect(stat(stagedPath)).rejects.toMatchObject({
				code: "ENOENT",
			});
			expect(
				await Effect.runPromise(transfers.withPermits(1)(Effect.succeed("released"))),
			).toBe("released");
		} finally {
			source.failFn();
			if (holdingPermit) await Effect.runPromise(transfers.release(1));
			Effect.runSync(Deferred.succeed(finishMutation, undefined));
			await completed;
			fixture.app.backend.clients.closeFn();
		}
	},
);

it("rejects generated Material imports before admitting their upload body", async () => {
	const fixture = createProjectApiFixtureFn();
	const source = createMultipartSourceFn();
	const url = new URL("http://localhost/api/studio/resources/import");
	url.searchParams.set(
		"metadata",
		JSON.stringify({
			projectId: studioProjectIpcProject.projectId,
			type: "material",
		}),
	);
	const admission = vi.spyOn(fixture.backend.sourceTransfers, "withPermits");
	const init = {
		method: "POST",
		body: source.body,
		duplex: "half",
	};
	const request = new Request(url, init);
	try {
		const response = await handleResourceImportFn({
			local: fixture.app.backend,
			request,
		});
		expect(response.status).toBe(400);
		expect(source.readFn).not.toHaveBeenCalled();
		expect(admission).not.toHaveBeenCalled();
		expect(fixture.backend.importResourcesFx).not.toHaveBeenCalled();
	} finally {
		await request.body?.cancel();
	}
});
