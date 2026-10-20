// @vitest-environment jsdom
import { Effect, ManagedRuntime } from "effect";
import { expect, it, vi } from "vitest";
import { match } from "ts-pattern";
import { CloudRendererLayer } from "~/cloud-runtime/layer/CloudRendererLayer";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

const clientLifetime = vi.hoisted(() => ({
	clientOpenFn: vi.fn(async () => undefined),
	clientCloseFn: vi.fn(async () => undefined),
}));
vi.mock("~/application-backend/serverfn/clientOpenFn", () => ({
	clientOpenFn: clientLifetime.clientOpenFn,
}));
vi.mock("~/application-backend/serverfn/clientCloseFn", () => ({
	clientCloseFn: clientLifetime.clientCloseFn,
}));

it("selects direct remote persistence while keeping authenticated app fetch out of Bunny CORS requests", async () => {
	vi.stubEnv(
		"VITE_SERAKKI_CATALOG_URLS",
		JSON.stringify([
			"https://published.example.test/",
		]),
	);
	const files = new Map<string, Uint8Array>();
	let clock = 0;
	const metadataFn = vi.fn<typeof fetch>(async (input, init) => {
		if (metadataFn.mock.calls.length > 300)
			return new Response(null, {
				status: 429,
			});
		const url = input instanceof Request ? input.url : String(input);
		expect(url).toBe("/api/my/files");
		const candidate: unknown = JSON.parse(String(init?.body));
		const signFn = (request: unknown) => {
			if (typeof request !== "object" || request === null)
				throw new Error("Invalid metadata.");
			const action = Reflect.get(request, "action");
			const path = Reflect.get(request, "path");
			if (typeof action !== "string" || typeof path !== "string")
				throw new Error("Invalid metadata.");
			const target = new URL("https://bunny.example.test/bucket/alice/");
			target.searchParams.set("path", path);
			target.searchParams.set("action", action);
			return {
				url: target.href,
				prefix: "alice/",
				expiresAt: Math.floor(Date.now() / 1000) + 3600,
				method: match(action)
					.with("write", () => "PUT")
					.with("remove", () => "DELETE")
					.with("stat", () => "HEAD")
					.otherwise(() => "GET"),
			};
		};
		return Response.json(Array.isArray(candidate) ? candidate.map(signFn) : signFn(candidate));
	});
	const authenticatedFetchFn: typeof fetch = (input, init) =>
		metadataFn(input, {
			...init,
			credentials: "include",
		});
	const dataFn = vi.fn<typeof fetch>(async (input, init) => {
		expect(init?.credentials).toBe("omit");
		expect(new Headers(init?.headers).has("x-serakki-client")).toBe(false);
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (url.origin === "https://published.example.test") {
			expect(url.pathname).toBe("/catalog/games.json");
			return Response.json({
				url: "https://published.example.test/",
				channel: "premium",
				games: [
					{
						projectId: "published-game",
						title: "Published game",
						runtime: "game",
						version: "1.0",
						hash: "a".repeat(64),
						packUrl: "https://published.example.test/published-game/pack.json",
					},
				],
			});
		}
		expect(url.origin).toBe("https://bunny.example.test");
		const path = url.searchParams.get("path") ?? "";
		const action = url.searchParams.get("action");
		if (action === "list") {
			const contents = [
				...files,
			]
				.filter(([key]) => key.startsWith(path))
				.map(
					([key, bytes]) =>
						`<Contents><Key>alice/${key}</Key><Size>${bytes.length}</Size><LastModified>2026-10-16T00:00:00Z</LastModified><ETag>${clock}</ETag></Contents>`,
				)
				.join("");
			return new Response(
				`<ListBucketResult><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`,
			);
		}
		if (init?.method === "PUT") {
			files.set(path, new Uint8Array(await new Response(init.body).arrayBuffer()));
			clock += 1;
			return new Response(null);
		}
		if (init?.method === "DELETE") {
			files.delete(path);
			return new Response(null);
		}
		const bytes = files.get(path);
		return bytes === undefined
			? new Response(null, {
					status: 404,
				})
			: new Response(Uint8Array.from(bytes), {
					headers: {
						"Content-Length": String(bytes.length),
						"Last-Modified": "Fri, 16 Oct 2026 00:00:00 GMT",
					},
				});
	});
	vi.stubGlobal("fetch", dataFn);
	const runtime = ManagedRuntime.make(CloudRendererLayer("/api", "alice", authenticatedFetchFn));
	try {
		const saves = await runtime.runPromise(GameSaveStorage);
		const sound = await runtime.runPromise(SoundPreferences);
		const projects = await runtime.runPromise(ProjectRepository);
		const admission = await runtime.runPromise(ProjectWriteAdmission);
		const release = await runtime.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		expect(
			await runtime.runPromise(Effect.flip(projects.deleteProjectFx("blocked"))),
		).toMatchObject({
			operation: "delete-project",
		});
		await runtime.runPromise(release);
		expect(
			await runtime.runPromise(Effect.flip(createFreshProjectFx("published-game"))),
		).toMatchObject({
			operation: "create-project",
			reason: "published-id",
		});
		expect(files.size).toBe(0);
		expect(metadataFn).not.toHaveBeenCalled();
		await runtime.runPromise(
			saves.writeFx(
				{
					packageId: "game",
				},
				new Uint8Array([
					1,
					3,
				]),
				"manual",
			),
		);
		await runtime.runPromise(sound.writeVolumeFx("music", 25));
		const project = await runtime.runPromise(
			projects.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...editorTestPayload.config,
					items: {
						...editorTestPayload.config.items,
						...Object.fromEntries(
							Array.from(
								{
									length: 1_000,
								},
								(_, index) => {
									const uid = `item-${index}`;
									return [
										uid,
										{
											...editorTestPayload.config.items.water,
											uid,
										},
									];
								},
							),
						),
					},
				},
				resources: editorTestPayload.resources,
			}),
		);
		expect(project.projectId).toBe(editorTestPayload.config.meta.id);
		await runtime.runPromise(projects.awaitIdleFx);
		expect(files.get("game/saves/game/manual.serasave")).toEqual(
			new Uint8Array([
				1,
				3,
			]),
		);
		expect((await runtime.runPromise(sound.readFx)).music).toBe(25);
		expect(
			[
				...files.keys(),
			].some((path) => /^editor\/projects\/[^/]+\/project\.json$/.test(path)),
		).toBe(true);

		expect(
			(await runtime.runPromise(projects.readProjectFx(project.projectId)))?.config.itemById
				.size,
		).toBe(1_001);
		await runtime.runPromise(projects.deleteProjectFx(project.projectId));
		expect(
			[
				...files.keys(),
			].some((path) => path.startsWith("editor/projects/")),
		).toBe(false);
	} finally {
		await runtime.dispose();
		vi.unstubAllEnvs();
	}
	// Preferences acknowledge accepted memory; retiring the document settles its final snapshot.
	const preferences = files.get("game/preferences.json");
	if (preferences === undefined)
		throw new Error("Preferences snapshot was not flushed at shutdown.");
	expect(JSON.parse(new TextDecoder().decode(preferences)).sound.music).toBe(25);
	expect(metadataFn.mock.calls.every(([, init]) => init?.credentials === "include")).toBe(true);
	expect(metadataFn.mock.calls.length).toBeLessThan(100);
	expect(dataFn).toHaveBeenCalled();
	expect(clientLifetime.clientOpenFn).not.toHaveBeenCalled();
	expect(clientLifetime.clientCloseFn).not.toHaveBeenCalled();
});
