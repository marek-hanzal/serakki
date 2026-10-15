import { createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { once } from "node:events";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { publishWebFx } from "~/web-deployment/fx/publishWebFx";
import { WebDeploymentSchema } from "~/web-deployment/schema/WebDeploymentSchema";

export const checksumFn = (data: Uint8Array | string) =>
	createHash("sha256").update(data).digest("hex");
export const manifestFn = (id: string, media: string, title = id) =>
	JSON.stringify({
		projectId: id,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		config: GameConfigSchema.parse({
			meta: {
				id,
				title,
				runtime: "mini",
				board: {
					width: 1,
					height: 1,
				},
			},
			items: {},
			resources: {
				hero: "hero",
			},
			templates: [],
			start: {
				currentSpace: 0,
				spaces: [],
			},
		}),
		resources: [
			{
				uid: "hero",
				title: "Hero",
				type: "image",
				size: Buffer.byteLength(media),
				version: checksumFn(media),
			},
		],
	});

export const targets = [
	"site",
	"my",
	"studio",
	"game",
	"public",
	"premium",
	"community",
] as const;
export type Target = (typeof targets)[number];

interface RemoteFile {
	body: Buffer;
	checksum: string | null;
}
export interface Event {
	readonly method: string;
	readonly path: string;
	readonly ended: boolean;
}

export async function createFixtureFn() {
	const directory = await mkdtemp(join(tmpdir(), "serakki-publisher-"));
	const files = new Map<Target, Map<string, string>>(
		targets.map((target) => [
			target,
			new Map([
				[
					"index.html",
					`<html>${target}</html>`,
				],
				[
					"assets/main.js",
					`console.log('${target}');`,
				],
			]),
		]),
	);
	for (const target of [
		"my",
		"studio",
		"game",
	] as const)
		files.get(target)?.set("_shell.html", `<html>${target} shell</html>`);
	files.set(
		"public",
		new Map([
			[
				`project/assets/${checksumFn("synthetic media")}.avif`,
				"synthetic media",
			],
			[
				"project/pack.json",
				manifestFn("project", "synthetic media"),
			],
		]),
	);
	files.set(
		"premium",
		new Map([
			[
				`premium-project/assets/${checksumFn("premium media")}.avif`,
				"premium media",
			],
			[
				"premium-project/pack.json",
				manifestFn("premium-project", "premium media"),
			],
		]),
	);
	files.set(
		"community",
		new Map([
			[
				"health.json",
				'{"status":"ok"}',
			],
		]),
	);
	for (const channel of [
		"premium",
		"public",
		"community",
	] as const) {
		files.get(channel)?.set(
			"catalog.json",
			JSON.stringify({
				serakki: "0.5.2",
				channel,
			}),
		);
	}

	const remote = new Map<string, RemoteFile>();
	const events: Event[] = [];
	const logs: string[] = [];
	const faults = {
		listStatus: 0,
		zoneHostname: "storage.bunnycdn.com",
		deleteStatus: 0,
		purgeStatus: 0,
	};
	let putHookFn: ((path: string) => Promise<number>) | undefined;
	const server = createServer(async (request, response) => {
		const path = request.url ?? "";
		const method = request.method ?? "GET";
		events.push({
			method,
			path,
			ended: false,
		});
		const finishFn = (status: number, body: unknown) => {
			response.writeHead(status, {
				"Content-Type": "application/json",
			});
			response.end(JSON.stringify(body));
			events.push({
				method,
				path,
				ended: true,
			});
		};
		if (path.startsWith("/storagezone/")) {
			const id = Number(path.split("/").pop());
			finishFn(200, {
				Name: `serakki-dev-${targets[id - 1]}`,
				Password: `zone-secret-${id}`,
				StorageHostname: faults.zoneHostname,
			});
			return;
		}
		if (path.startsWith("/pullzone/") || path.startsWith("/purge?")) {
			finishFn(faults.purgeStatus || 200, {});
			return;
		}

		const decoded = decodeURIComponent(path);
		if (method === "GET") {
			if (faults.listStatus) {
				finishFn(faults.listStatus, {
					secret: "never print me",
				});
				return;
			}
			const entries = [
				...remote.entries(),
			]
				.filter(([key]) => dirname(key) === decoded.slice(0, -1))
				.map(([key, value]) => ({
					ObjectName: key.slice(decoded.length),
					IsDirectory: false,
					Length: value.body.length,
					Checksum: value.checksum,
				}));
			finishFn(entries.length ? 200 : 404, entries);
			return;
		}
		if (method === "PUT") {
			const chunks: Buffer[] = [];
			for await (const chunk of request) chunks.push(chunk);
			const body = Buffer.concat(chunks);
			const status = (await putHookFn?.(decoded)) ?? 201;
			if (status === 201) {
				if (request.headers.checksum !== checksumFn(body).toUpperCase()) {
					finishFn(400, {});
					return;
				}
				remote.set(decoded, {
					body,
					checksum: checksumFn(body).toUpperCase(),
				});
			}
			finishFn(status, {});
			return;
		}
		if (method === "DELETE") {
			const status = faults.deleteStatus || (remote.delete(decoded) ? 200 : 404);
			finishFn(status, {});
			return;
		}
		finishFn(500, {});
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("Missing test listener");
	const requestFn: typeof fetch = (input, init) => {
		let value: string;
		if (typeof input === "string") value = input;
		else if (input instanceof URL) value = input.href;
		else value = input.url;
		const original = new URL(value);
		return fetch(
			`http://127.0.0.1:${address.port}${original.pathname}${original.search}`,
			init,
		);
	};
	const publicationFile = join(directory, "publication.json");
	const publication = '{"build":1}';
	await writeFile(publicationFile, publication);
	const hash = checksumFn(publication);
	const receipt = `publication-receipts/${hash}.json`;
	files.get("public")?.set(
		receipt,
		JSON.stringify({
			hash,
		}),
	);
	const config = WebDeploymentSchema.parse({
		environment: "dev",
		prefix: "serakki",
		outputDirectory: directory,
		publicationFile,
		storage: Object.fromEntries(
			targets.map((target, index) => [
				target,
				{
					id: index + 1,
					bucket: `serakki-dev-${target}`,
					pullzone: index + 101,
					region: "DE",
					endpoint: "ignored S3 URL",
					cdn: `https://serakki-dev-${target}.b-cdn.net`,
				},
			]),
		),
	});
	const writeFilesFn = async () => {
		for (const [target, entries] of files) {
			const paths: string[] = [];
			for (const [relative, body] of entries) {
				const path = join(directory, target, relative);
				await mkdir(dirname(path), {
					recursive: true,
				});
				await writeFile(path, body);
				paths.push(path);
			}
			await writeFile(join(directory, `${target}.files`), `${paths.join("\0")}\0`);
		}
	};
	await writeFilesFn();
	const runFx = (planOnly = false) =>
		publishWebFx({
			config,
			apiKey: "account-secret",
			planOnly,
			requestFn,
			logFn: (message) => {
				logs.push(message);
			},
		});
	return {
		config,
		requestFn,
		files,
		remote,
		events,
		logs,
		faults,
		receipt,
		writeFilesFn,
		setPutHookFn: (hookFn: (path: string) => Promise<number>) => {
			putHookFn = hookFn;
		},
		runFx,
		runFn: (planOnly = false) => Effect.runPromise(runFx(planOnly)),
		prepopulateFn: () => {
			for (const [target, entries] of files)
				for (const [path, body] of entries)
					remote.set(`/serakki-dev-${target}/${path}`, {
						body: Buffer.from(body),
						checksum: checksumFn(body),
					});
		},
		closeFn: async () => {
			server.closeAllConnections();
			await new Promise<void>((resolveFn, rejectFn) =>
				server.close((error) => (error ? rejectFn(error) : resolveFn())),
			);
			await rm(directory, {
				recursive: true,
				force: true,
			});
		},
	};
}
