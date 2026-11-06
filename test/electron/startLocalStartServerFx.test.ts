import { createServer } from "node:net";
import { get } from "node:http";
import { connect } from "node:net";
import { access, mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Console, Deferred, Effect, FileSystem } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Command } from "effect/cli";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	startLocalStartServerFx,
	type LocalStartServer,
} from "~electron/main/startLocalStartServerFx";
import { requestStudioCliResourceFx } from "~/resource-authoring/fx/requestStudioCliResourceFx";
import { StudioCliImportResultSchema } from "~/resource-authoring/schema/StudioCliImportResultSchema";
import { importLocalCliRequestFx } from "~/resource-authoring/fx/importLocalCliRequestFx";
import { readLocalServerAdmissionFx } from "~/application-backend/fx/readLocalServerAdmissionFx";
import { StudioRuntimeMetadataSchema } from "~/application-runtime/schema/StudioRuntimeMetadataSchema";
import { importStudioSelectedResourceFilesFx } from "~/resource-authoring/fx/importStudioSelectedResourceFilesFx";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import { replaceStudioCliArtworkFx } from "~/resource-authoring/fx/replaceStudioCliArtworkFx";
import { StudioCliReplaceArtworkResultSchema } from "~/resource-authoring/schema/StudioCliReplaceArtworkResultSchema";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createTestImage } from "~test/image-processing/testImage";
import { StudioReplaceCommand } from "~/serakki-cli/command/StudioReplaceCommand";

const electronState = vi.hoisted(
	(): {
		cookie:
			| {
					readonly name: string;
					readonly value: string;
					readonly httpOnly: boolean;
					readonly sameSite: string;
			  }
			| undefined;
		exit: ReturnType<typeof vi.fn>;
	} => ({
		cookie: undefined,
		exit: vi.fn(),
	}),
);

vi.mock("electron", () => ({
	app: {
		exit: electronState.exit,
	},
	session: {
		defaultSession: {
			cookies: {
				set: async (cookie: NonNullable<typeof electronState.cookie>) => {
					electronState.cookie = cookie;
				},
			},
		},
	},
}));

let root: string | undefined;
let server: LocalStartServer | undefined;
let harness: ProjectTestHarness | undefined;
const cliFetchKey = Symbol.for("serakki.test.cli-import-fetch");
const requestFetchKey = Symbol.for("serakki.test.request-lifetime-fetch");

const reservePort = () =>
	new Promise<number>((resolveFn, rejectFn) => {
		const probe = createServer();
		probe.once("error", rejectFn);
		probe.listen(0, "127.0.0.1", () => {
			const address = probe.address();
			if (address === null || typeof address === "string") {
				rejectFn(new Error("Expected TCP port."));
				return;
			}
			probe.close(() => resolveFn(address.port));
		});
	});

afterEach(async () => {
	server?.closeFn();
	server = undefined;
	await harness?.close();
	harness = undefined;
	if (root !== undefined)
		await rm(root, {
			recursive: true,
			force: true,
		});
	root = undefined;
	electronState.cookie = undefined;
	electronState.exit.mockClear();
	Reflect.deleteProperty(globalThis, cliFetchKey);
	Reflect.deleteProperty(globalThis, requestFetchKey);
});

describe("packaged local Start server", () => {
	it("keeps gameplay HTTP available when Studio runtime metadata cannot be written", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-unavailable-studio-runtime-"));
		await mkdir(join(root, "server"));
		await writeFile(
			join(root, "server/index.mjs"),
			'export default { fetch: ({ context: { serverHost } }) => Response.json({ host: serverHost.type, cloud: "cloudHost" in serverHost, backend: serverHost.local !== undefined }) };',
		);
		const blockedParent = join(root, "blocked-studio");
		await writeFile(blockedParent, "not a directory");
		const report = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			server = await Effect.runPromise(
				startLocalStartServerFx({
					argv: [
						"--port",
						String(await reservePort()),
					],
					root,
					runtimeMetadataPath: join(blockedParent, "runtime.json"),
					pathRoots: [
						{
							path: root,
							placeholder: "<data-root>",
						},
					],
				}),
			);
			const health = await fetch(`${server.origin}/api/health`);
			expect(health.status).toBe(200);
			expect(await health.json()).toEqual({
				host: "local",
				cloud: false,
				backend: false,
			});
			const evidence = report.mock.calls.map((call) => call.join("\n")).join("\n");
			expect(evidence).not.toContain(root);
			expect(evidence).toContain("<data-root>");
		} finally {
			report.mockRestore();
		}
	});

	it("admits live Artwork import and token-guarded replacement through the local CLI listener", async () => {
		harness = await createProjectTestHarness("serakki-live-cli-import-");
		let activeProjectId: string | undefined;
		let switchDuringMaterialStaging = false;
		const rejectedStagingPaths: string[] = [];
		const native = Effect.runSync(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const repository = await harness.openRepository({
			...native,
			copyFile: (source, target) =>
				native.copyFile(source, target).pipe(
					Effect.tap(() =>
						Effect.sync(() => {
							if (
								switchDuringMaterialStaging &&
								basename(source) === "replacement.avif"
							)
								rejectedStagingPaths.push(target);
						}),
					),
				),
			writeFile: (target, bytes, options) =>
				native.writeFile(target, bytes, options).pipe(
					Effect.tap(() =>
						Effect.sync(() => {
							if (
								switchDuringMaterialStaging &&
								/\.material\.(shadow|occlusion)$/u.test(basename(target))
							) {
								rejectedStagingPaths.push(target);
								activeProjectId = undefined;
							}
						}),
					),
				),
		});
		const project = await harness.createProject(repository);
		activeProjectId = project.projectId;
		root = harness.temporaryDirectory;
		await mkdir(join(root, "server"));
		Reflect.set(globalThis, cliFetchKey, async (request: Request) => {
			try {
				return await Effect.runPromise(importLocalCliRequestFx(request));
			} catch (cause) {
				return new Response(cause instanceof Error ? cause.message : String(cause), {
					status: 500,
				});
			}
		});
		await writeFile(
			join(root, "server/index.mjs"),
			'export default { fetch: (request) => globalThis[Symbol.for("serakki.test.cli-import-fetch")](request) };',
		);
		const source = join(root, "test-crystal.png");
		await writeFile(source, createTestPngBytes());
		const runtimeMetadataPath = join(root, "studio", "runtime.json");
		const published = vi.fn();
		const importFn = vi.fn(async (request) => {
			const result = await Effect.runPromise(
				importStudioSelectedResourceFilesFx({
					...request,
					repository,
				}),
			);
			published(result.project.projectId);
			return {
				resources: result.resources.map(({ uid, title }) => ({
					uid,
					title,
				})),
			};
		});
		server = await Effect.runPromise(
			startLocalStartServerFx({
				argv: [
					"--port",
					String(await reservePort()),
				],
				root,
				runtimeMetadataPath,
				cliImport: {
					importFn,
					replaceArtworkFn: (input) =>
						Effect.runPromise(
							replaceStudioCliArtworkFx({
								input,
								repository,
								readProjectIdFn: () => activeProjectId,
							}).pipe(Effect.result),
						),
				},
			}),
		);
		const request = {
			files: [
				{
					name: "test-crystal.png",
					path: source,
				},
			],
			projectId: project.projectId,
			type: "artwork" as const,
		};
		const url = `${server.origin}/api/studio/cli-import`;
		expect(
			(
				await fetch(url, {
					method: "POST",
					body: JSON.stringify(request),
				})
			).status,
		).toBe(404);
		const endpoint = StudioRuntimeMetadataSchema.parse(
			JSON.parse(await readFile(runtimeMetadataPath, "utf8")),
		);
		expect(endpoint.token).not.toBe(electronState.cookie?.value);
		if (process.platform !== "win32")
			expect((await stat(runtimeMetadataPath)).mode & 0o777).toBe(0o600);
		expect(
			(
				await fetch(url, {
					method: "POST",
					headers: {
						authorization: `Bearer ${endpoint.token}`,
						origin: "https://foreign.example",
					},
					body: JSON.stringify(request),
				})
			).status,
		).toBe(404);
		expect(
			(
				await fetch(url, {
					method: "POST",
					headers: {
						authorization: `Bearer ${endpoint.token}`,
					},
					body: " ".repeat(1024 * 1024 + 1),
				})
			).status,
		).toBe(413);
		expect(importFn).not.toHaveBeenCalled();
		const result = await Effect.runPromise(
			requestStudioCliResourceFx({
				runtimeMetadataPath,
				request,
				resultSchema: StudioCliImportResultSchema,
			}),
		);
		expect(result?.resources).toHaveLength(1);
		expect(importFn).toHaveBeenCalledExactlyOnceWith(request);
		const fresh = await Effect.runPromise(repository.readProjectFx(project.projectId));
		expect(fresh?.revision).toBeGreaterThan(project.revision);
		expect(fresh?.resources).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					uid: result?.resources[0]?.uid,
				}),
			]),
		);
		expect(published).toHaveBeenCalledExactlyOnceWith(project.projectId);
		importFn.mockRejectedValueOnce(new Error("Uncertain settlement"));
		await expect(
			Effect.runPromise(
				requestStudioCliResourceFx({
					runtimeMetadataPath,
					request,
					resultSchema: StudioCliImportResultSchema,
				}),
			),
		).rejects.toThrow();
		expect(importFn).toHaveBeenCalledTimes(2);

		const normalUid = result?.resources[0]?.uid;
		if (normalUid === undefined || fresh === null) throw new Error("Missing imported Artwork.");
		const [material] = fresh.config.materials;
		if (material === undefined) throw new Error("Missing fixture Material.");
		await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: fresh.revision,
				config: {
					...serializeGameConfigFn(fresh.config),
					materials: [
						{
							...material,
							normal: {
								artworkUid: normalUid,
								strength: 1,
								influence: 1,
							},
						},
					],
				},
			}),
		);
		const readSnapshot = async () => {
			const snapshot = await Effect.runPromise(
				repository.readProjectSnapshotFx(project.projectId),
			);
			if (snapshot?.status !== "changed") throw new Error("Missing project publication.");
			return snapshot;
		};
		const replace = (artworkId: string, path: string, token: string) =>
			Effect.runPromise(
				requestStudioCliResourceFx({
					runtimeMetadataPath,
					request: {
						operation: "replace-artwork",
						projectId: project.projectId,
						artworkId,
						path,
						token,
					},
					resultSchema: StudioCliReplaceArtworkResultSchema,
				}),
			);
		const albedoPath = join(root, "albedo.avif");
		await writeFile(
			albedoPath,
			await createTestImage({
				width: 16,
				height: 16,
			}),
		);
		const initial = await readSnapshot();
		await replace(material.artworkUid, albedoPath, initial.authoringToken);
		const opaque = await readSnapshot();
		const maskUids = (
			[
				"shadow",
				"occlusion",
			] as const
		).map((channel) => readMaterialBakeResourceUidFn(material.uid, channel));
		const masks = async (projectRoot: string) =>
			Promise.all(
				maskUids.map((uid) => readFile(join(projectRoot, "material", `${uid}.avif`))),
			);
		await Effect.runPromise(repository.awaitIdleFx);
		const opaqueMasks = await masks(opaque.root);
		const originalPath = join(opaque.root, "artwork", `${material.artworkUid}.avif`);
		const packPath = join(opaque.root, "artwork", `${material.artworkUid}.pack.avif`);
		const opaqueOriginal = await readFile(originalPath);
		const opaquePack = await readFile(packPath);
		const cutout = await createTestImage({
			width: 16,
			height: 16,
			pixels: Uint8Array.from(
				{
					length: 16 * 16 * 4,
				},
				(_, i) => (i % 4 === 3 && Math.floor(i / 4) % 16 < 8 ? 0 : 255),
			),
		});
		await writeFile(albedoPath, cutout);
		activeProjectId = undefined;
		await expect(
			replace(material.artworkUid, albedoPath, opaque.authoringToken),
		).rejects.toThrow("(409)");
		activeProjectId = project.projectId;
		switchDuringMaterialStaging = true;
		await expect(
			replace(material.artworkUid, albedoPath, opaque.authoringToken),
		).rejects.toThrow("(409)");
		switchDuringMaterialStaging = false;
		activeProjectId = project.projectId;
		expect(rejectedStagingPaths.map((target) => basename(target)).sort()).toEqual(
			[
				"replacement.avif",
				...maskUids,
			].sort(),
		);
		for (const target of rejectedStagingPaths)
			await expect(access(dirname(target))).rejects.toMatchObject({
				code: "ENOENT",
			});
		await Effect.runPromise(repository.awaitIdleFx);
		const rejected = await readSnapshot();
		expect(rejected.authoringToken).toBe(opaque.authoringToken);
		expect(rejected.project).toEqual(opaque.project);
		expect(await masks(opaque.root)).toEqual(opaqueMasks);
		await expect(readFile(originalPath)).resolves.toEqual(opaqueOriginal);
		await expect(readFile(packPath)).resolves.toEqual(opaquePack);
		const albedo = await replace(material.artworkUid, albedoPath, opaque.authoringToken);
		const trimmed = await readSnapshot();
		expect(albedo).toEqual({
			artworkId: material.artworkUid,
			token: trimmed.authoringToken,
		});
		expect(trimmed.authoringToken).not.toBe(opaque.authoringToken);
		await expect(
			replace(material.artworkUid, albedoPath, opaque.authoringToken),
		).rejects.toThrow("(409)");
		await Effect.runPromise(repository.awaitIdleFx);
		const trimmedMasks = await masks(trimmed.root);
		for (const [index, mask] of trimmedMasks.entries())
			expect(mask).not.toEqual(opaqueMasks[index]);
		expect(trimmed.project.config.materials[0]?.baked).not.toEqual(
			opaque.project.config.materials[0]?.baked,
		);
		expect(
			await readFile(join(trimmed.root, "artwork", `${material.artworkUid}.avif`)),
		).toEqual(cutout);

		const normalPath = join(root, "normal.avif");
		const normalBytes = await createTestImage({
			width: 16,
			height: 16,
			color: [
				100,
				140,
				255,
				255,
			],
		});
		await writeFile(
			normalPath,
			await createTestImage({
				width: 16,
				height: 8,
			}),
		);
		await expect(replace(normalUid, normalPath, trimmed.authoringToken)).rejects.toThrow(
			"(400)",
		);
		expect((await readSnapshot()).authoringToken).toBe(trimmed.authoringToken);
		await writeFile(normalPath, normalBytes);
		const log = vi.fn<(message: string) => void>();
		const argv = process.argv;
		try {
			process.argv = [
				...argv,
				"--data",
				root,
			];
			await Effect.runPromise(
				Command.runWith(StudioReplaceCommand, {
					version: "1.0",
				})([
					"artwork",
					"--artwork-id",
					normalUid,
					"--file",
					normalPath,
					"--project-id",
					project.projectId,
					"--token",
					trimmed.authoringToken,
				]).pipe(
					Effect.provideService(Console.Console, {
						...console,
						log,
					}),
					Effect.provide(NodeServices.layer),
				),
			);
		} finally {
			process.argv = argv;
		}
		const finished = await readSnapshot();
		expect(log).toHaveBeenCalledExactlyOnceWith(
			JSON.stringify({
				artworkId: normalUid,
				token: finished.authoringToken,
			}),
		);
		expect(finished.authoringToken).not.toBe(trimmed.authoringToken);
		expect(finished.project.config.materials).toEqual(trimmed.project.config.materials);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(await masks(finished.root)).toEqual(trimmedMasks);
		expect(await readFile(join(finished.root, "artwork", `${normalUid}.avif`))).toEqual(
			normalBytes,
		);
		expect(await readFile(join(finished.root, "artwork", `${normalUid}.pack.avif`))).toEqual(
			normalBytes,
		);
		const { project: refreshed } = await Effect.runPromise(
			repository.refreshProjectFx(project.projectId),
		);
		expect(refreshed.config.materials).toEqual(finished.project.config.materials);

		server.closeFn();
		server = undefined;
		expect(Effect.runSync(readLocalServerAdmissionFx)).toBeUndefined();
		expect(
			await Effect.runPromise(
				requestStudioCliResourceFx({
					runtimeMetadataPath,
					request,
					resultSchema: StudioCliImportResultSchema,
				}),
			),
		).toBeNull();
	});

	it("admits only the Electron launch session, protects data/media by origin, and leaves MCP and OAuth public", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-start-server-"));
		await mkdir(join(root, "server"));
		await writeFile(
			join(root, "server/index.mjs"),
			'export default { fetch: () => new Response("ok") };',
		);
		const port = await reservePort();
		server = await Effect.runPromise(
			startLocalStartServerFx({
				argv: [
					"--port",
					String(port),
				],
				root,
				runtimeMetadataPath: join(root, "runtime.json"),
			}),
		);
		expect(electronState.cookie).toMatchObject({
			url: server.origin,
			name: "serakki_local_ui",
			httpOnly: true,
			sameSite: "strict",
		});
		const cookie = `${electronState.cookie!.name}=${electronState.cookie!.value}`;
		expect((await fetch(server.origin)).status).toBe(404);
		for (const path of [
			"/_server/regression-probe",
			"/api/events",
			"/api/media/game",
		])
			expect((await fetch(`${server.origin}${path}`)).status).toBe(404);
		const navigation = await new Promise<{
			readonly status: number | undefined;
			readonly cookie: string | undefined;
		}>((resolveFn, rejectFn) => {
			get(
				server!.origin,
				{
					headers: {
						"Sec-Fetch-Mode": "navigate",
						"Sec-Fetch-Dest": "document",
					},
				},
				(response) => {
					response.resume();
					resolveFn({
						status: response.statusCode,
						cookie: response.headers["set-cookie"]?.[0],
					});
				},
			).on("error", rejectFn);
		});
		expect(navigation.status).toBe(404);
		expect(navigation.cookie).toBeUndefined();
		expect(
			(
				await fetch(`${server.origin}/_server/regression-probe`, {
					headers: {
						Cookie: cookie ?? "",
					},
				})
			).status,
		).toBe(200);
		expect(
			(
				await fetch(`${server.origin}/_server/regression-probe`, {
					headers: {
						Cookie: cookie ?? "",
						Origin: "http://foreign.example",
					},
				})
			).status,
		).toBe(404);
		expect((await fetch(`${server.origin}/api/health`)).status).toBe(200);
		expect((await fetch(`${server.origin}/api/mcp`)).status).toBe(200);
		expect((await fetch(`${server.origin}/api/mcp/status`)).status).toBe(200);
		expect((await fetch(`${server.origin}/api/oauth/authorize`)).status).toBe(404);
		expect(
			(await fetch(`${server.origin}/.well-known/oauth-authorization-server/api/oauth`))
				.status,
		).toBe(404);
		expect((await fetch(`${server.origin}/api/health`)).status).toBe(200);
		expect(
			(
				await fetch(server.origin, {
					headers: {
						Cookie: `${electronState.cookie!.name}=${electronState.cookie!.value}`,
					},
				})
			).status,
		).toBe(200);

		const malformedResponse = await new Promise<string>((resolveFn, rejectFn) => {
			const socket = connect(port, "127.0.0.1");
			let response = "";
			socket.on("data", (chunk: Buffer) => {
				response += chunk.toString();
			});
			socket.once("end", () => resolveFn(response));
			socket.once("error", rejectFn);
			socket.once("connect", () => {
				socket.write("GET //[ HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
			});
		});
		expect(malformedResponse).toMatch(/^HTTP\/1\.1 400/u);
		expect((await fetch(`${server.origin}/api/health`)).status).toBe(200);
		expect(electronState.exit).not.toHaveBeenCalled();
	});

	it("retires request-scoped Effect resources when an HTTP caller disconnects through the Fetch bridge", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-start-fetch-lifetime-"));
		await mkdir(join(root, "server"));
		const started = Effect.runSync(Deferred.make<void>());
		const released = Effect.runSync(Deferred.make<void>());
		let requestSignal: AbortSignal | undefined;
		Reflect.set(globalThis, requestFetchKey, async (request: Request) => {
			requestSignal = request.signal;
			try {
				return await Effect.runPromise(
					Effect.scoped(
						Effect.gen(function* () {
							yield* Effect.addFinalizer(() => Deferred.succeed(released, undefined));
							yield* Deferred.succeed(started, undefined);
							return yield* Effect.never;
						}),
					),
					{
						signal: request.signal,
					},
				);
			} catch {
				return new Response(null, {
					status: 499,
				});
			}
		});
		await writeFile(
			join(root, "server/index.mjs"),
			'export default { fetch: (request) => globalThis[Symbol.for("serakki.test.request-lifetime-fetch")](request) };',
		);
		server = await Effect.runPromise(
			startLocalStartServerFx({
				argv: [
					"--port",
					String(await reservePort()),
				],
				root,
				runtimeMetadataPath: join(root, "runtime.json"),
			}),
		);
		const caller = new AbortController();
		const pending = fetch(`${server.origin}/_server/cancellable-operation`, {
			headers: {
				Cookie: `${electronState.cookie!.name}=${electronState.cookie!.value}`,
			},
			signal: caller.signal,
		});
		const rejected = expect(pending).rejects.toMatchObject({
			name: "AbortError",
		});
		try {
			await Effect.runPromise(Deferred.await(started));
			expect(requestSignal?.aborted).toBe(false);
			caller.abort();
			await rejected;
			await Effect.runPromise(Deferred.await(released));
			expect(requestSignal?.aborted).toBe(true);
		} finally {
			caller.abort();
			await rejected;
		}
	});
});
