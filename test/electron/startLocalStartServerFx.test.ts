import { createServer } from "node:net";
import { get } from "node:http";
import { connect } from "node:net";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Deferred, Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	startLocalStartServerFx,
	type LocalStartServer,
} from "~electron/main/startLocalStartServerFx";
import { requestEditorCliImportFx } from "~/resource-authoring/fx/requestEditorCliImportFx";
import { importLocalCliRequestFx } from "~/resource-authoring/fx/importLocalCliRequestFx";
import { readLocalServerAdmissionFx } from "~/application-backend/fx/readLocalServerAdmissionFx";
import { EditorRuntimeMetadataSchema } from "~/application-runtime/schema/EditorRuntimeMetadataSchema";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";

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
	it("keeps gameplay HTTP available when Editor runtime metadata cannot be written", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-unavailable-editor-runtime-"));
		await mkdir(join(root, "server"));
		await writeFile(
			join(root, "server/index.mjs"),
			'export default { fetch: () => new Response("ok") };',
		);
		const blockedParent = join(root, "blocked-editor");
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
			expect((await fetch(`${server.origin}/api/health`)).status).toBe(200);
			expect(report).toHaveBeenCalledWith(
				"Serakki Editor runtime metadata could not be published.",
				expect.anything(),
			);
			const evidence = report.mock.calls.map((call) => call.join("\n")).join("\n");
			expect(evidence).not.toContain(root);
			expect(evidence).toContain("<data-root>");
		} finally {
			report.mockRestore();
		}
	});

	it("imports through the live repository without MCP and refuses unauthenticated native paths or uncertain retries", async () => {
		harness = await createProjectTestHarness("serakki-live-cli-import-");
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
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
		const runtimeMetadataPath = join(root, "runtime.json");
		const published = vi.fn();
		const importFn = vi.fn(async (request) => {
			const result = await Effect.runPromise(
				importEditorSelectedResourceFilesFx({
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
		const url = `${server.origin}/api/editor/cli-import`;
		expect(
			(
				await fetch(url, {
					method: "POST",
					body: JSON.stringify(request),
				})
			).status,
		).toBe(404);
		const endpoint = EditorRuntimeMetadataSchema.parse(
			JSON.parse(await readFile(runtimeMetadataPath, "utf8")),
		);
		expect(endpoint.port).toBe(server.port);
		expect(endpoint.pid).toBe(process.pid);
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
			requestEditorCliImportFx({
				runtimeMetadataPath,
				request,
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
					title: "Test Crystal",
				}),
			]),
		);
		expect(published).toHaveBeenCalledExactlyOnceWith(project.projectId);
		importFn.mockRejectedValueOnce(new Error("Uncertain settlement"));
		await expect(
			Effect.runPromise(
				requestEditorCliImportFx({
					runtimeMetadataPath,
					request,
				}),
			),
		).rejects.toThrow();
		expect(importFn).toHaveBeenCalledTimes(2);
		expect(
			(
				await fetch(url, {
					method: "POST",
					headers: {
						authorization: `Bearer ${endpoint.token}`,
					},
					body: "{",
				})
			).status,
		).toBe(400);
		expect(importFn).toHaveBeenCalledTimes(2);
		server.closeFn();
		server = undefined;
		expect(Effect.runSync(readLocalServerAdmissionFx)).toBeUndefined();
		expect(
			await Effect.runPromise(
				requestEditorCliImportFx({
					runtimeMetadataPath,
					request,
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
