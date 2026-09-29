import { createServer } from "node:net";
import { connect } from "node:net";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	startLocalStartServerFx,
	type LocalStartServer,
} from "~electron/main/startLocalStartServerFx";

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
	it("keeps UI private, leaves API public, and survives malformed request targets", async () => {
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
			}),
		);
		expect(electronState.cookie).toMatchObject({
			name: "serakki_local_ui",
			httpOnly: true,
			sameSite: "strict",
		});
		expect((await fetch(server.origin)).status).toBe(404);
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
			}),
		);
		expect(electronState.cookie).toBeUndefined();
		expect((await fetch(`${server.origin}/api/mcp`)).status).toBe(200);
		expect((await fetch(`${server.origin}/main-menu`)).status).toBe(404);
	});
});
