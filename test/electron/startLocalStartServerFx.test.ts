import { createServer } from "node:net";
import { get } from "node:http";
import { connect } from "node:net";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	startLocalStartServerFx,
	type LocalStartServer,
} from "~electron/main/startLocalStartServerFx";
import { requestEditorCliImportFx } from "~/resource-authoring/fx/requestEditorCliImportFx";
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
});

describe("packaged local Start server", () => {
	it("keeps gameplay HTTP available when Editor runtime metadata cannot be written", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-unavailable-editor-runtime-"));
		await mkdir(join(root, "server"));
		await writeFile(
			join(root, "server/index.mjs"),
			'export const middleware = (_request, response) => response.writeHead(200).end("ok");',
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
					packaged: false,
					runtimeMetadataPath: join(blockedParent, "runtime.json"),
				}),
			);
			expect((await fetch(`${server.origin}/api/health`)).status).toBe(200);
			expect(report).toHaveBeenCalledWith(
				"Serakki Editor runtime metadata could not be published.",
				expect.anything(),
			);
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
		await writeFile(
			join(root, "server/index.mjs"),
			"export const middleware = (_request, response) => response.writeHead(404).end();",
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
				packaged: false,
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
		expect(importFn).not.toHaveBeenCalled();
		const result = await Effect.runPromise(
			requestEditorCliImportFx({
				runtimeMetadataPath,
				request,
			}),
		);
		expect(result?.resources).toHaveLength(1);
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
		).rejects.toThrow("Uncertain settlement");
		expect(importFn).toHaveBeenCalledTimes(2);
		server.closeFn();
		server = undefined;
		expect(
			await Effect.runPromise(
				requestEditorCliImportFx({
					runtimeMetadataPath,
					request,
				}),
			),
		).toBeNull();
	});

	it("admits browser navigation, protects data/media by session and origin, and leaves MCP public", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-start-server-"));
		await mkdir(join(root, "server"));
		await writeFile(
			join(root, "server/index.mjs"),
			'export const middleware = (_request, response) => { response.writeHead(200).end("ok"); };',
		);
		const port = await reservePort();
		server = await Effect.runPromise(
			startLocalStartServerFx({
				argv: [
					"--port",
					String(port),
				],
				root,
				packaged: true,
				runtimeMetadataPath: join(root, "runtime.json"),
			}),
		);
		expect(electronState.cookie).toMatchObject({
			name: "serakki_local_ui",
			httpOnly: true,
			sameSite: "strict",
		});
		expect((await fetch(server.origin)).status).toBe(404);
		for (const path of [
			"/api/projects/list",
			"/api/saves/read",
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
		expect(navigation.status).toBe(200);
		const cookie = navigation.cookie?.split(";")[0];
		expect(cookie).toBeDefined();
		expect(
			(
				await fetch(`${server.origin}/api/projects/list`, {
					headers: {
						Cookie: cookie ?? "",
					},
				})
			).status,
		).toBe(200);
		expect(
			(
				await fetch(`${server.origin}/api/projects/list`, {
					headers: {
						Cookie: cookie ?? "",
						Origin: "http://foreign.example",
					},
				})
			).status,
		).toBe(404);
		expect((await fetch(`${server.origin}/api/health`)).status).toBe(200);
		expect((await fetch(`${server.origin}/api/mcp`)).status).toBe(200);
		expect(
			(await fetch(`${server.origin}/.well-known/oauth-authorization-server/api/oauth`))
				.status,
		).toBe(200);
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

	it("serves Start API routes during development without an Electron UI cookie", async () => {
		root = await mkdtemp(join(tmpdir(), "serakki-start-server-dev-"));
		await mkdir(join(root, "server"));
		await writeFile(
			join(root, "server/index.mjs"),
			'export const middleware = (_request, response) => { response.writeHead(200).end("ok"); };',
		);
		server = await Effect.runPromise(
			startLocalStartServerFx({
				argv: [
					"--port",
					String(await reservePort()),
				],
				root,
				packaged: false,
				runtimeMetadataPath: join(root, "runtime.json"),
			}),
		);
		expect(electronState.cookie).toBeUndefined();
		expect((await fetch(`${server.origin}/api/mcp`)).status).toBe(200);
		expect((await fetch(`${server.origin}/main-menu`)).status).toBe(404);
	});
});
