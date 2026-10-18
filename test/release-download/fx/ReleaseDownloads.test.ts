import { createHash } from "node:crypto";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readReleaseDownloadsFx } from "~/release-download/fx/readReleaseDownloadsFx";
import { syncReleaseDownloadsFx } from "~/release-download/fx/syncReleaseDownloadsFx";
import type { ReleaseDownloadSchema } from "~/release-download/schema/ReleaseDownloadsSchema";

const storage = "https://storage.bunnycdn.com/test-public/download/";
const bodies = [
	"installer one",
	"installer two",
];
const files = bodies.map((body, index) => ({
	id: index + 1,
	name: index === 0 ? "serakki-mini-windows-x64.exe" : "serakki-mini-macos-arm64.dmg",
	sha256: createHash("sha256").update(body).digest("hex"),
	size: Buffer.byteLength(body),
}));
const remoteFn = (file: ReleaseDownloadSchema.Type) => ({
	ObjectName: file.name,
	Length: file.size,
	Checksum: file.sha256.toUpperCase(),
	IsDirectory: false,
});

const harnessFn = () => {
	const objects = new Map<string, ReturnType<typeof remoteFn>>();
	const downloads: number[] = [];
	const uploads: string[] = [];
	let failUpload: string | undefined;
	let corruptBody = false;
	let corruptAck = false;
	let redirect = false;
	const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		const headers = new Headers(init?.headers);
		if (url.startsWith(storage)) {
			expect(headers.get("AccessKey")).toBe("storage-private");
			expect(headers.get("Authorization")).toBeNull();
			if (init?.method === "PUT") {
				const name = url.slice(storage.length);
				if (name === failUpload)
					return new Response(null, {
						status: 503,
					});
				const file = files.find((candidate) => candidate.name === name);
				if (!file || !(init.body instanceof Blob)) throw new Error("Unexpected upload");
				expect(headers.get("Checksum")).toBe(file.sha256.toUpperCase());
				const body = Buffer.from(await init.body.arrayBuffer());
				expect(createHash("sha256").update(body).digest("hex")).toBe(file.sha256);
				expect(body.byteLength).toBe(file.size);
				objects.set(name, {
					...remoteFn(file),
					Checksum: corruptAck ? "bad" : file.sha256,
				});
				uploads.push(name);
				return new Response(null, {
					status: 201,
				});
			}
			return Response.json([
				...objects.values(),
			]);
		}
		if (url.startsWith("https://api.github.com/")) {
			expect(headers.get("Authorization")).toBe("Bearer github-private");
			expect(headers.get("AccessKey")).toBeNull();
			const id = Number(url.split("/").at(-1));
			downloads.push(id);
			if (redirect)
				return new Response(null, {
					status: 302,
					headers: {
						location: `https://release-assets.githubusercontent.com/${id}`,
					},
				});
			return new Response(corruptBody ? "corruption" : bodies[id - 1]);
		}
		expect(url).toMatch(/^https:\/\/release-assets\.githubusercontent\.com\/\d+$/);
		expect(headers.has("Authorization")).toBe(false);
		expect(headers.has("AccessKey")).toBe(false);
		return new Response(bodies[Number(url.split("/").at(-1)) - 1]);
	});
	vi.stubGlobal("fetch", fetchFn);
	const runFn = () =>
		Effect.runPromise(
			syncReleaseDownloadsFx({
				files,
				storage,
				key: "storage-private",
				token: "github-private",
			}),
		);
	return {
		objects,
		downloads,
		uploads,
		runFn,
		failFn: (name?: string) => {
			failUpload = name;
		},
		corruptFn: () => {
			corruptBody = true;
		},
		corruptAckFn: () => {
			corruptAck = true;
		},
		redirectFn: () => {
			redirect = true;
		},
	};
};

afterEach(() => vi.unstubAllGlobals());

describe("desktop release transfers", () => {
	it("skips both binary GET and PUT on a cold runner when native Bunny SHA and length match", async () => {
		const harness = harnessFn();
		for (const file of files) harness.objects.set(file.name, remoteFn(file));
		expect(await harness.runFn()).toEqual([]);
		expect(harness.downloads).toEqual([]);
		expect(harness.uploads).toEqual([]);
	});
	it("transfers only the changed installer and keeps credentials on their own hosts", async () => {
		const harness = harnessFn();
		harness.objects.set(files[0].name, remoteFn(files[0]));
		harness.redirectFn();
		expect(await harness.runFn()).toEqual([
			files[1].name,
		]);
		expect(harness.downloads).toEqual([
			files[1].id,
		]);
		expect(harness.uploads).toEqual([
			files[1].name,
		]);
	});
	it("rejects corrupt source bytes before destination writes", async () => {
		const harness = harnessFn();
		harness.corruptFn();
		await expect(harness.runFn()).rejects.toMatchObject({
			cause: expect.objectContaining({
				message: expect.stringContaining("integrity failed"),
			}),
		});
		expect(harness.uploads).toEqual([]);
	});

	it("cancels an oversized source stream before any upload instead of leaving a binary transfer alive", async () => {
		let cancelled = false;
		const fetchFn = vi.fn(async (input: string | URL | Request) =>
			String(input) === storage
				? Response.json([])
				: new Response(
						new ReadableStream({
							start(controller) {
								controller.enqueue(new Uint8Array(files[0].size + 1));
							},
							cancel() {
								cancelled = true;
							},
						}),
					),
		);
		vi.stubGlobal("fetch", fetchFn);
		await expect(
			Effect.runPromise(
				syncReleaseDownloadsFx({
					files,
					storage,
					key: "private",
					token: "private",
				}),
			),
		).rejects.toThrow();
		expect(cancelled).toBe(true);
		expect(fetchFn).toHaveBeenCalledTimes(2);
	});
	it("resumes a partial apply by skipping already confirmed installers", async () => {
		const harness = harnessFn();
		harness.failFn(files[1].name);
		await expect(harness.runFn()).rejects.toMatchObject({
			cause: expect.objectContaining({
				message: expect.stringContaining("503"),
			}),
		});
		expect(harness.uploads).toEqual([
			files[0].name,
		]);
		harness.failFn();
		expect(await harness.runFn()).toEqual([
			files[1].name,
		]);
		expect(harness.downloads).toEqual([
			files[0].id,
			files[1].id,
			files[1].id,
		]);
		expect(harness.uploads).toEqual(files.map((file) => file.name));
	});
	it("repairs wrong remote bytes and refuses an unconfirmed upload", async () => {
		const harness = harnessFn();
		harness.objects.set(files[0].name, {
			...remoteFn(files[0]),
			Checksum: "bad",
		});
		harness.objects.set(files[1].name, remoteFn(files[1]));
		harness.corruptAckFn();
		await expect(harness.runFn()).rejects.toMatchObject({
			cause: expect.objectContaining({
				message: expect.stringContaining("did not confirm"),
			}),
		});
		expect(harness.downloads).toEqual([
			files[0].id,
		]);
	});
});

describe("release planning", () => {
	it("pins asset IDs and SHA/length without reading a binary", async () => {
		const fetchFn = vi.fn(async () =>
			Response.json({
				draft: false,
				prerelease: false,
				assets: files.map((file) => ({
					...file,
					state: "uploaded",
					digest: `sha256:${file.sha256}`,
				})),
			}),
		);
		vi.stubGlobal("fetch", fetchFn);
		expect(
			await Effect.runPromise(
				readReleaseDownloadsFx({
					token: "private",
					names: {
						public: files.map((file) => file.name),
						premium: [],
					},
				}),
			),
		).toEqual({
			public: files,
			premium: [],
		});
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});
	it.each([
		"missing",
		"duplicate",
		"no digest",
		"draft",
		"prerelease",
	])("rejects an incomplete or ambiguous %s source before apply", async (defect) => {
		const assets = files.map((file) => ({
			...file,
			state: "uploaded",
			digest: `sha256:${file.sha256}`,
		}));
		if (defect === "missing") assets.pop();
		if (defect === "duplicate")
			assets[1] = {
				...assets[0],
			};
		if (defect === "no digest") assets[0].digest = "";
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					draft: defect === "draft",
					prerelease: defect === "prerelease",
					assets,
				}),
			),
		);
		await expect(
			Effect.runPromise(
				readReleaseDownloadsFx({
					token: "private",
					names: {
						public: files.map((file) => file.name),
						premium: [],
					},
				}),
			),
		).rejects.toThrow();
	});
});
