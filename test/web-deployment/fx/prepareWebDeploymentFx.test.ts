import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebDeploymentSchema } from "~/web-deployment/schema/WebDeploymentSchema";
import { checksumFn, createFixtureFn, manifestFn } from "./prepareWebDeploymentFx.test/Fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

describe("Terraform publication admission", () => {
	it("admits exact body hashes, encoded project ownership and the current receipt for all delivery zones", async () => {
		fixture = await createFixtureFn();
		const previous = `publication-receipts/${"a".repeat(64)}.json`;
		await fixture.writeFn(
			`public/${previous}`,
			JSON.stringify({
				hash: "a".repeat(64),
			}),
		);
		const destination = await fixture.prepareFn();
		const deployment = WebDeploymentSchema.parse(
			JSON.parse(await readFile(destination, "utf8")),
		);
		expect(destination).toBe(join(fixture.outputDirectory, "deployment.json"));
		expect(deployment.receipt).toBe(fixture.receipt);
		expect(deployment.files.public[fixture.publicAsset]).toMatchObject({
			source: join(fixture.outputDirectory, "public", fixture.publicAsset),
			sha256: checksumFn(fixture.publicBody),
		});
		expect(deployment.files.public[previous]).toBeDefined();
		expect(deployment.projects).toEqual({
			[`public/${fixture.publicProject}/`]: {
				target: "public",
				prefix: `${fixture.publicProject}/assets/`,
				keep: [
					fixture.publicAsset.split("/").at(-1),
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
		expect(deployment.files.site["index.html"]).toBeDefined();
		expect(deployment.files.cdn["assets/main.js"]).toBeDefined();
		expect(deployment.files.community["catalog.json"]).toBeDefined();
		await expect(readFile(`${destination}.pending`)).rejects.toMatchObject({
			code: "ENOENT",
		});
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
		await expect(
			readFile(join(fixture.outputDirectory, "deployment.json")),
		).rejects.toMatchObject({
			code: "ENOENT",
		});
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

	it("requires the current publication receipt even when an older receipt is available", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn(
			`public/publication-receipts/${"a".repeat(64)}.json`,
			JSON.stringify({
				hash: "a".repeat(64),
			}),
		);
		await rm(join(fixture.outputDirectory, "public", fixture.receipt));
		await expect(fixture.prepareFn()).rejects.toThrow("Missing current publication receipt");
	});

	it("rejects a current receipt whose content identifies another build", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn(
			`public/${fixture.receipt}`,
			JSON.stringify({
				hash: "a".repeat(64),
			}),
		);
		await expect(fixture.prepareFn()).rejects.toThrow(
			"Publication receipt does not match the build",
		);
	});

	it("rejects a missing hosted SPA shell before admitting its HTML", async () => {
		fixture = await createFixtureFn();
		await rm(join(fixture.outputDirectory, "site", "_shell.html"));
		await expect(fixture.prepareFn()).rejects.toThrow(
			"Missing root HTML entrypoint or SPA shell",
		);
	});

	it("rejects application documents in the asset CDN before granting publication authority", async () => {
		fixture = await createFixtureFn();
		await fixture.writeFn("cdn/index.html", "<html>misrouted document</html>");
		await expect(fixture.prepareFn()).rejects.toThrow(
			"Application CDN cannot publish documents",
		);
		await expect(
			readFile(join(fixture.outputDirectory, "deployment.json")),
		).rejects.toMatchObject({
			code: "ENOENT",
		});
	});

	it("retires the previous deployment admission when a rebuilt artifact fails validation", async () => {
		fixture = await createFixtureFn();
		const destination = await fixture.prepareFn();
		await fixture.writeFn(`public/${fixture.publicProject}/pack.json`, "invalid pack JSON");
		await expect(fixture.prepareFn()).rejects.toThrow("Invalid deployment artifact");
		await expect(readFile(destination)).rejects.toMatchObject({
			code: "ENOENT",
		});
		await expect(readFile(`${destination}.pending`)).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
});
