import { afterEach, describe, expect, it } from "vitest";
import { checksumFn, manifestFn, createFixtureFn, type Event } from "./publishWebFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
const startedFn = (events: readonly Event[]) => events.filter(({ ended }) => !ended);

describe("Bunny incremental publication", () => {
	it("publishes a config-only update without uploading any of its existing project media again", async () => {
		fixture = await createFixtureFn();
		await fixture.runFn();
		const files = fixture.files.get("public");
		if (files === undefined) throw new Error("Expected public fixture files.");
		const manifest = manifestFn("project", "synthetic media", "Changed title");
		files.set("project/pack.json", manifest);
		await fixture.writeFilesFn();
		fixture.events.length = 0;
		await fixture.runFn();
		expect(
			startedFn(fixture.events)
				.filter(({ method }) => method === "PUT")
				.map(({ path }) => path),
		).toEqual([
			"/serakki-dev-public/project/pack.json",
		]);
	});
	it("reuses preexisting CLI SHA256 metadata, lists each local parent once and purges an unchanged build", async () => {
		fixture = await createFixtureFn();
		fixture.prepopulateFn();
		await fixture.runFn();
		const requests = startedFn(fixture.events);
		expect(requests.filter(({ method }) => method === "PUT")).toEqual([]);
		expect(requests.filter(({ path }) => path.startsWith("/storagezone/"))).toHaveLength(7);
		expect(requests.filter(({ path }) => path.startsWith("/pullzone/"))).toHaveLength(4);
		expect(requests.filter(({ path }) => path.startsWith("/purge?"))).toHaveLength(5);
		expect(requests.filter(({ path }) => path === "/api/publication/activate")).toHaveLength(0);
		const lists = requests.filter(
			({ method, path }) => method === "GET" && !path.startsWith("/storagezone/"),
		);
		expect(lists).toHaveLength(16);
		expect(new Set(lists.map(({ path }) => path)).size).toBe(lists.length);
		expect(fixture.logs.at(-1)).toContain("uploaded 0 bytes");
	});

	it("plans exact remote reuse with GET requests only and never activates or purges", async () => {
		fixture = await createFixtureFn();
		await fixture.runFn(true);
		expect(startedFn(fixture.events).every(({ method }) => method === "GET")).toBe(true);
		expect(fixture.logs.at(-1)).toMatch(/would upload [1-9][0-9]* bytes/);
		fixture.prepopulateFn();
		await fixture.runFn(true);
		expect(startedFn(fixture.events).every(({ method }) => method === "GET")).toBe(true);
		expect(fixture.logs.at(-1)).toContain("would upload 0 bytes");
	});

	it("uploads a cold build in publication order, then sends zero bytes on repeat", async () => {
		fixture = await createFixtureFn();
		await fixture.runFn();
		const requests = startedFn(fixture.events);
		const receipt = requests.findIndex(({ path }) => path.endsWith(fixture?.receipt ?? ""));
		const html = requests
			.map(({ path }, index) => (path.endsWith(".html") ? index : -1))
			.filter((index) => index >= 0);
		const lastAsset = Math.max(
			...requests.map(({ path, method }, index) =>
				method === "PUT" &&
				!path.endsWith(".html") &&
				!path.endsWith("/catalog.json") &&
				!/^\/serakki-dev-(?:public|premium|community)\/[^/]+\/pack\.json$/.test(path) &&
				!path.endsWith(fixture?.receipt ?? "")
					? index
					: -1,
			),
		);
		expect(receipt).toBeGreaterThan(lastAsset);
		expect(requests[receipt]?.path).toBe(`/serakki-dev-public/${fixture.receipt}`);
		expect(
			requests.filter(({ method, path }) => method === "PUT" && path.endsWith(".html")),
		).toHaveLength(7);
		expect(html.every((index) => index > receipt)).toBe(true);
		const discovery = requests
			.map(({ method, path }, index) =>
				method === "PUT" &&
				(path.endsWith("/catalog.json") ||
					/^\/serakki-dev-(?:public|premium|community)\/[^/]+\/pack\.json$/.test(path))
					? index
					: -1,
			)
			.filter((index) => index >= 0);
		expect(discovery).toHaveLength(5);
		expect(discovery.every((index) => index > receipt && index < Math.min(...html))).toBe(true);

		expect(requests.findIndex(({ path }) => path.startsWith("/pullzone/"))).toBeGreaterThan(
			Math.max(...html),
		);
		fixture.events.length = 0;
		await fixture.runFn();
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
		expect(fixture.logs.at(-1)).toContain("uploaded 0 bytes");
	});

	it("rejects a missing application shell before contacting storage or publishing documents", async () => {
		fixture = await createFixtureFn();
		fixture.files.get("game")?.delete("_shell.html");
		await fixture.writeFilesFn();
		await expect(fixture.runFn()).rejects.toThrow("Missing game SPA shell.");
		expect(fixture.events).toEqual([]);
	});

	it("repairs same-size changes, missing bodies, corrupt checksums and unavailable checksums without deleting unrelated web bundles", async () => {
		fixture = await createFixtureFn();
		fixture.prepopulateFn();
		const original = fixture.files.get("site")?.get("assets/main.js") ?? "";
		fixture.files.get("site")?.set("assets/main.js", original.replace("site", "SITE"));
		await fixture.writeFilesFn();
		fixture.remote.delete("/serakki-dev-my/assets/main.js");
		const corrupt = fixture.remote.get("/serakki-dev-studio/assets/main.js");
		const unchecked = fixture.remote.get("/serakki-dev-game/assets/main.js");
		if (!corrupt || !unchecked) throw new Error("Missing fixture");
		corrupt.checksum = "0".repeat(64);
		unchecked.checksum = null;
		fixture.remote.set("/serakki-dev-site/assets/old.js", {
			body: Buffer.from("old"),
			checksum: null,
		});
		await fixture.runFn();
		expect(
			startedFn(fixture.events)
				.filter(({ method }) => method === "PUT")
				.map(({ path }) => path),
		).toEqual([
			"/serakki-dev-site/assets/main.js",
			"/serakki-dev-my/assets/main.js",
			"/serakki-dev-studio/assets/main.js",
			"/serakki-dev-game/assets/main.js",
		]);
		expect(fixture.remote.has("/serakki-dev-site/assets/old.js")).toBe(true);
	});

	it("encodes special file and directory names while comparing decoded listing names", async () => {
		fixture = await createFixtureFn();
		fixture.files.get("my")?.set("assets/a space#100%/file?#%.js", "special");
		await fixture.writeFilesFn();
		await fixture.runFn();
		expect(fixture.remote.has("/serakki-dev-my/assets/a space#100%/file?#%.js")).toBe(true);
		expect(
			startedFn(fixture.events).some(({ path }) =>
				path.includes("a%20space%23100%25/file%3F%23%25.js"),
			),
		).toBe(true);
		fixture.events.length = 0;
		await fixture.runFn();
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
	});

	it("preflights every destination and local file before sending any body", async () => {
		fixture = await createFixtureFn();
		fixture.config.storage.premium.bucket = "serakki-prod-premium";
		await expect(fixture.runFn()).rejects.toThrow("Invalid premium storage destination");
		expect(fixture.events).toEqual([]);
		fixture.config.storage.premium.bucket = "serakki-dev-premium";
		fixture.config.storage.game.bucket = "serakki-prod-game";
		await expect(fixture.runFn()).rejects.toThrow("Invalid game storage destination");
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
		fixture.config.storage.game.bucket = "serakki-dev-game";
		fixture.files.get("game")?.set("../escaped.js", "outside");
		await fixture.writeFilesFn();
		await expect(fixture.runFn()).rejects.toThrow("Invalid game file location");
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
	});

	it("aborts on non-404 listing errors and refuses foreign storage hosts", async () => {
		fixture = await createFixtureFn();
		fixture.faults.listStatus = 401;
		await expect(fixture.runFn()).rejects.toThrow(/List .* storage failed \(HTTP 401\)/);
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
		fixture.faults.listStatus = 0;
		fixture.faults.zoneHostname = "storage.bunnycdn.com.attacker.test";
		await expect(fixture.runFn()).rejects.toThrow(/Invalid .* storage metadata/);
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
	});

	it("rejects a mismatched local receipt before any cloud request in plan and publish", async () => {
		fixture = await createFixtureFn();
		fixture.files.get("public")?.set(
			fixture.receipt,
			JSON.stringify({
				hash: "wrong build",
			}),
		);
		await fixture.writeFilesFn();
		await expect(fixture.runFn(true)).rejects.toThrow(
			"Publication receipt does not match the build",
		);
		await expect(fixture.runFn()).rejects.toThrow(
			"Publication receipt does not match the build",
		);
		expect(fixture.events).toEqual([]);
	});

	it("does not publish the public receipt or documents when premium upload fails", async () => {
		fixture = await createFixtureFn();
		fixture.setPutHookFn(async (path) =>
			path.startsWith("/serakki-dev-premium/") ? 403 : 201,
		);
		await expect(fixture.runFn()).rejects.toThrow(/Upload premium file .* failed \(HTTP 403\)/);
		expect(fixture.remote.has(`/serakki-dev-public/${fixture.receipt}`)).toBe(false);
		expect(fixture.remote.has("/serakki-dev-public/project/pack.json")).toBe(false);
		expect(fixture.remote.has("/serakki-dev-premium/premium-project/pack.json")).toBe(false);
		expect(
			startedFn(fixture.events).filter(
				({ method, path }) =>
					method !== "GET" && (path.endsWith(".html") || path.startsWith("/pullzone/")),
			),
		).toEqual([]);
	});
	it("rejects a current pack with missing media before cloud I/O", async () => {
		fixture = await createFixtureFn();
		for (const key of fixture.files.get("premium")?.keys() ?? [])
			if (key.includes("/assets/")) fixture.files.get("premium")?.delete(key);
		await fixture.writeFilesFn();
		await expect(fixture.runFn()).rejects.toThrow("Invalid premium pack or assets");
		expect(fixture.events).toEqual([]);
	});

	it("replaces one image under the same UID, retains reused hashes, and cleans only obsolete bodies in the published project after metadata invalidation", async () => {
		fixture = await createFixtureFn();
		fixture.prepopulateFn();
		const old = `/serakki-dev-public/project/assets/${checksumFn("synthetic media")}.avif`;
		const unrelated = `/serakki-dev-public/other/assets/${checksumFn("other media")}.avif`;
		fixture.remote.set(unrelated, {
			body: Buffer.from("other media"),
			checksum: null,
		});
		const files = fixture.files.get("public");
		if (!files) throw new Error("Missing fixture files");
		files.delete(`project/assets/${checksumFn("synthetic media")}.avif`);
		files.set(`project/assets/${checksumFn("new media")}.avif`, "new media");
		files.set("project/pack.json", manifestFn("project", "new media"));
		await fixture.writeFilesFn();
		await fixture.runFn(true);
		expect(fixture.remote.has(old)).toBe(true);
		expect(startedFn(fixture.events).every(({ method }) => method === "GET")).toBe(true);
		fixture.events.length = 0;
		await fixture.runFn();
		const requests = startedFn(fixture.events);
		expect(
			requests.filter(({ method }) => method === "DELETE").map(({ path }) => path),
		).toEqual([
			old,
		]);
		expect(fixture.remote.has(old)).toBe(false);
		expect(fixture.remote.has(unrelated)).toBe(true);
		const deletion = requests.findIndex(({ method }) => method === "DELETE");
		expect(deletion).toBeGreaterThan(
			requests.findIndex(({ path }) => path.startsWith("/purge?")),
		);
		expect(requests.filter(({ path }) => path.startsWith("/pullzone/"))).toHaveLength(4);
		for (const { path } of requests.filter(({ path }) => path.startsWith("/purge?"))) {
			const url = new URL(path, "https://api.bunny.net").searchParams.get("url");
			expect(url?.endsWith("pack.json") || url?.endsWith("catalog.json")).toBe(true);
		}
	});

	it("keeps old media when publication or purge fails, and retries a failed cleanup", async () => {
		fixture = await createFixtureFn();
		fixture.prepopulateFn();
		const old = `/serakki-dev-public/project/assets/${checksumFn("obsolete")}.avif`;
		fixture.remote.set(old, {
			body: Buffer.from("obsolete"),
			checksum: null,
		});
		fixture.files
			.get("public")
			?.set("project/pack.json", manifestFn("project", "synthetic media", "Changed"));
		await fixture.writeFilesFn();
		fixture.setPutHookFn(async (path) => (path.endsWith("/project/pack.json") ? 403 : 201));
		await expect(fixture.runFn()).rejects.toThrow(
			"Upload public file project/pack.json failed",
		);
		expect(fixture.remote.has(old)).toBe(true);
		fixture.setPutHookFn(async () => 201);
		fixture.faults.purgeStatus = 403;
		await expect(fixture.runFn()).rejects.toThrow("Purge site cache failed");
		expect(fixture.remote.has(old)).toBe(true);
		fixture.faults.purgeStatus = 0;
		fixture.faults.deleteStatus = 403;
		await expect(fixture.runFn()).rejects.toThrow("Delete public obsolete asset failed");
		expect(fixture.remote.has(old)).toBe(true);
		fixture.faults.deleteStatus = 0;
		await fixture.runFn();
		expect(fixture.remote.has(old)).toBe(false);
	});

	it("drains the failed asset batch before rejecting and never publishes receipt, activation, HTML or purge", async () => {
		fixture = await createFixtureFn();
		for (const name of [
			"b",
			"c",
			"d",
			"e",
			"f",
			"g",
			"h",
			"unadmitted",
		])
			fixture.files.get("site")?.set(`assets/${name}.js`, name);
		await fixture.writeFilesFn();
		let releaseFn: () => void = () => {};
		const gate = new Promise<void>((resolveFn) => {
			releaseFn = resolveFn;
		});
		let arriveFn: () => void = () => {};
		const arrived = new Promise<void>((resolveFn) => {
			arriveFn = resolveFn;
		});
		let pending = 0;
		fixture.setPutHookFn(async (path) => {
			if (path.endsWith("main.js")) return 403;
			pending += 1;
			if (pending === 7) arriveFn();
			await gate;
			return 201;
		});
		let settled = false;
		const run = fixture.runFn().finally(() => {
			settled = true;
		});
		const rejection = expect(run).rejects.toThrow(
			"Upload site file assets/main.js failed (HTTP 403)",
		);
		await arrived;
		expect(settled).toBe(false);
		releaseFn();
		await rejection;
		const requests = startedFn(fixture.events);
		expect(requests.filter(({ method }) => method === "PUT")).toHaveLength(8);
		expect(
			fixture.events.filter(({ method, ended }) => method === "PUT" && ended),
		).toHaveLength(8);
		expect(
			requests
				.filter(({ method }) => method !== "GET")
				.every(
					({ path }) =>
						!path.includes("publication-receipts") &&
						!path.endsWith(".html") &&
						!path.startsWith("/api/") &&
						!path.startsWith("/pullzone/"),
				),
		).toBe(true);
	});
});
