import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checksumFn, createFixtureFn, manifestFn } from "./prepareWebDeploymentFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

describe("Terraform publication admission", () => {
	it("retains a newly configured workspace's identity through publication admission", async () => {
		fixture = await createFixtureFn();
		const deployment = await fixture.prepareFn("beta");
		expect(deployment.environment).toBe("beta");
	});

	it("admits exact body hashes, encoded project ownership for the original compiler outputs", async () => {
		fixture = await createFixtureFn();
		const deployment = await fixture.prepareFn();
		expect(deployment.files.public[fixture.publicAsset]).toMatchObject({
			source: `web/public/${fixture.publicAsset}`,
			sha256: checksumFn(fixture.publicBody),
		});
		expect(deployment.projects).toEqual({
			[`public/${fixture.publicProject}/`]: {
				target: "public",
				prefix: `${fixture.publicProject}/assets/`,
				keep: [
					fixture.publicAsset.split("/").at(-1),
				],
			},
			["public/site/website-project/"]: {
				target: "public",
				prefix: "site/website-project/assets/",
				keep: [
					`${checksumFn("website media")}.avif`,
				],
			},
			[`premium/${fixture.premiumProject}/`]: {
				target: "premium",
				prefix: `${fixture.premiumProject}/assets/`,
				keep: [
					fixture.premiumAsset.split("/").at(-1),
				],
			},
		});
		expect(deployment.files.application["index.html"]).toBeDefined();
		expect(deployment.files.application["assets/main.js"]).toBeDefined();
		expect(deployment.files.community["catalog.json"]).toBeDefined();
		expect(deployment.programs.api.sha256).toBe(checksumFn("export default { fetch() {} }; "));
		expect(deployment.files.website["site/website-project/pack.json"]).toBeDefined();
	});

	it("keeps publication manifests identical when the compiler checkout moves", async () => {
		fixture = await createFixtureFn();
		const relocated = await createFixtureFn();
		try {
			const first = await fixture.prepareFn();
			const second = await relocated.prepareFn();
			expect(relocated.outputDirectory).not.toBe(fixture.outputDirectory);
			expect(second.files).toEqual(first.files);
			expect(second.projects).toEqual(first.projects);
		} finally {
			await relocated.closeFn();
		}
	});

	it("rejects artifacts outside the compiler root before granting publication ownership", async () => {
		fixture = await createFixtureFn();
		await expect(
			fixture.prepareFn("dev", join(fixture.outputDirectory, "application")),
		).rejects.toThrow("Deployment artifacts must remain inside the compiler source directory");
	});

	it.each([
		"missing",
		"changed",
	] as const)("rejects %s pack media instead of emitting cleanup authority", async (failure) => {
		fixture = await createFixtureFn();
		const source = join(fixture.outputDirectory, "premium", fixture.premiumAsset);
		if (failure === "missing") await rm(source);
		else await writeFile(source, fixture.premiumBody.toUpperCase());
		await expect(fixture.prepareFn()).rejects.toThrow("Missing or changed pack asset");
	});

	it("rejects a pack stored under another project's cleanup prefix", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn(
			`premium/${fixture.premiumProject}/pack.json`,
			manifestFn("foreign-project", fixture.premiumBody),
		);
		await expect(fixture.prepareFn()).rejects.toThrow("Pack identity differs");
	});

	it("rejects a manifest whose declared media length differs from its admitted body", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn(
			`premium/${fixture.premiumProject}/pack.json`,
			manifestFn(
				fixture.premiumProject,
				fixture.premiumBody,
				Buffer.byteLength(fixture.premiumBody) + 1,
			),
		);
		await expect(fixture.prepareFn()).rejects.toThrow("Missing or changed pack asset");
	});

	it("rejects a channel sidecar aimed at a different delivery zone", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn(
			"premium/catalog.json",
			JSON.stringify({
				serakki: "0.5.2",
				channel: "public",
			}),
		);
		await expect(fixture.prepareFn()).rejects.toThrow("Catalog channel does not match premium");
	});

	it("rejects a missing hosted SPA shell before admitting its HTML", async () => {
		fixture = await createFixtureFn();
		await rm(join(fixture.outputDirectory, "application", "_shell.html"));
		await expect(fixture.prepareFn()).rejects.toThrow(
			"Missing root HTML entrypoint or SPA shell",
		);
	});

	it("rejects website/public key collisions before Terraform merges their inventories", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn("website/catalog.json", "would override the public catalog");
		await expect(fixture.prepareFn()).rejects.toThrow("Website pack collides");
	});

	it("rejects a changed website pack body before granting its cleanup ownership", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn(
			`website/site/website-project/assets/${checksumFn("website media")}.avif`,
			"changed media",
		);
		await expect(fixture.prepareFn()).rejects.toThrow("Missing or changed pack asset");
	});

	it("rejects a missing API program before returning any publication input", async () => {
		fixture = await createFixtureFn();
		await rm(join(fixture.outputDirectory, "api/index.mjs"));
		await expect(fixture.prepareFn()).rejects.toThrow(
			"Cannot hash a stable regular deployment file",
		);
	});

	it("does not reuse a previous admission after a rebuilt artifact becomes invalid", async () => {
		fixture = await createFixtureFn();
		await fixture.prepareFn();
		await fixture.writeFn(`public/${fixture.publicProject}/pack.json`, "invalid pack JSON");
		await expect(fixture.prepareFn()).rejects.toThrow("Invalid deployment artifact");
	});
});
