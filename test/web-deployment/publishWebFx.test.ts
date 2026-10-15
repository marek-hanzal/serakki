import { afterEach, describe, expect, it } from "vitest";
import { createFixtureFn, type Event } from "./publishWebFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
const startedFn = (events: readonly Event[]) => events.filter(({ ended }) => !ended);

describe("Bunny incremental publication", () => {
	it("reuses preexisting CLI SHA256 metadata, lists each local parent once and still activates an unchanged build", async () => {
		fixture = await createFixtureFn();
		fixture.prepopulateFn();
		await fixture.runFn();
		const requests = startedFn(fixture.events);
		expect(requests.filter(({ method }) => method === "PUT")).toEqual([]);
		expect(requests.filter(({ path }) => path.startsWith("/storagezone/"))).toHaveLength(5);
		expect(requests.filter(({ path }) => path.startsWith("/pullzone/"))).toHaveLength(5);
		expect(requests.filter(({ path }) => path === "/api/publication/activate")).toHaveLength(1);
		const lists = requests.filter(
			({ method, path }) => method === "GET" && !path.startsWith("/storagezone/"),
		);
		expect(lists).toHaveLength(11);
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
		const activation = requests.findIndex(({ path }) => path === "/api/publication/activate");
		const html = requests
			.map(({ path }, index) => (path.endsWith(".html") ? index : -1))
			.filter((index) => index >= 0);
		const lastAsset = Math.max(
			...requests.map(({ path, method }, index) =>
				method === "PUT" &&
				!path.endsWith(".html") &&
				!path.endsWith(fixture?.receipt ?? "")
					? index
					: -1,
			),
		);
		expect(receipt).toBeGreaterThan(lastAsset);
		expect(requests[receipt]?.path).toBe(`/serakki-dev-pack/${fixture.receipt}`);
		expect(
			requests.filter(({ method, path }) => method === "PUT" && path.endsWith(".html")),
		).toHaveLength(4);
		expect(activation).toBeGreaterThan(receipt);
		expect(html.every((index) => index > activation)).toBe(true);
		expect(requests.findIndex(({ path }) => path.startsWith("/pullzone/"))).toBeGreaterThan(
			Math.max(...html),
		);
		fixture.events.length = 0;
		await fixture.runFn();
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
		expect(fixture.logs.at(-1)).toContain("uploaded 0 bytes");
	});

	it("repairs same-size changes, missing bodies, corrupt checksums and unavailable checksums without deleting older assets", async () => {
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
		fixture.remote.set("/serakki-dev-pack/public/project/media/old.avif", {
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
		expect(fixture.remote.has("/serakki-dev-pack/public/project/media/old.avif")).toBe(true);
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
		fixture.config.storage.pack.bucket = "serakki-prod-pack";
		await expect(fixture.runFn()).rejects.toThrow("Invalid pack storage destination");
		expect(fixture.events).toEqual([]);
		fixture.config.storage.pack.bucket = "serakki-dev-pack";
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
		await expect(fixture.runFn()).rejects.toThrow("List site storage failed (HTTP 401)");
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
		fixture.faults.listStatus = 0;
		fixture.faults.zoneHostname = "storage.bunnycdn.com.attacker.test";
		await expect(fixture.runFn()).rejects.toThrow("Invalid site storage metadata");
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
	});

	it("rejects a mismatched local receipt before any cloud request in plan and publish", async () => {
		fixture = await createFixtureFn();
		fixture.files.get("pack")?.set(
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

	it("drains the failed asset batch before rejecting and never publishes receipt, activation, HTML or purge", async () => {
		fixture = await createFixtureFn();
		for (const name of [
			"b",
			"c",
			"d",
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
			if (path.endsWith("main.js")) return 500;
			pending += 1;
			if (pending === 3) arriveFn();
			await gate;
			return 201;
		});
		let settled = false;
		const run = fixture.runFn().finally(() => {
			settled = true;
		});
		const rejection = expect(run).rejects.toThrow("Upload site file failed (HTTP 500)");
		await arrived;
		expect(settled).toBe(false);
		releaseFn();
		await rejection;
		const requests = startedFn(fixture.events);
		expect(requests.filter(({ method }) => method === "PUT")).toHaveLength(4);
		expect(
			fixture.events.filter(({ method, ended }) => method === "PUT" && ended),
		).toHaveLength(4);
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

	it("leaves all HTML unchanged when activation fails, including when every asset was already present", async () => {
		fixture = await createFixtureFn();
		fixture.prepopulateFn();
		fixture.files.get("site")?.set("index.html", "new HTML");
		await fixture.writeFilesFn();
		fixture.faults.activationStatus = 500;
		await expect(fixture.runFn()).rejects.toThrow("Activate publication failed (HTTP 500)");
		expect(startedFn(fixture.events).filter(({ method }) => method === "PUT")).toEqual([]);
		expect(fixture.remote.get("/serakki-dev-site/index.html")?.body.toString()).toBe(
			"<html>site</html>",
		);
	});
});
