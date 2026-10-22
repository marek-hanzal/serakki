import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { writePackCatalogArtifactFx } from "~/pack-catalog/fx/writePackCatalogArtifactFx";
import { createFixtureFn, packFn } from "./readPackCatalogFx.test/fixture";

it("prepares stable current storage artifacts without cloud writes and rejects a foreign channel before replacing them", async () => {
	const fixture = await createFixtureFn();
	const directory = await mkdtemp(join(tmpdir(), "serakki-game-catalog-"));
	try {
		fixture.files.set(
			"catalog.json",
			JSON.stringify({
				serakki: SerakkiAppVersion,
				channel: "community",
			}),
		);
		fixture.files.set("alpha/pack.json", JSON.stringify(packFn("alpha", "Same title")));
		fixture.files.set("beta/pack.json", JSON.stringify(packFn("beta", "Same title")));
		fixture.files.set("upper/pack.json", JSON.stringify(packFn("upper", "Z")));
		fixture.files.set("accent/pack.json", JSON.stringify(packFn("accent", "Ä")));
		const input = {
			output: join(directory, "catalog", "community.json"),
			channel: "community" as const,
			storage: {
				url: "https://community.example.test",
				endpoint: fixture.endpoint,
				region: "de",
				bucket: "bucket",
				key: "fixture-readonly-password",
			},
		};
		const first = await Effect.runPromise(
			writePackCatalogArtifactFx(input).pipe(Effect.scoped),
		);
		const body = await readFile(input.output, "utf8");
		expect(JSON.parse(body).games.map((game: { projectId: string }) => game.projectId)).toEqual(
			[
				"alpha",
				"beta",
				"upper",
				"accent",
			],
		);
		expect(first).toEqual({
			sha256: createHash("sha256").update(body).digest("hex"),
		});
		expect(body).not.toContain("readonly-password");
		const child = spawn(
			process.execPath,
			[
				"infra/app/game-catalog.mjs",
			],
			{
				timeout: 10_000,
				killSignal: "SIGKILL",
				stdio: [
					"pipe",
					"pipe",
					"pipe",
				],
			},
		);
		let stdout = "";
		let stderr = "";
		child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
			stdout += chunk;
		});
		child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			stderr += chunk;
		});
		const closed = once(child, "close");
		child.stdin.end(
			JSON.stringify({
				...input,
				revision: "0".repeat(64),
			}),
		);
		const [exitCode] = await closed;
		expect(exitCode).toBe(0);
		expect(JSON.parse(stdout)).toEqual(first);
		expect(stderr).toContain("cloud.operation");
		expect(stdout).not.toContain("cloud.operation");
		fixture.reverseListingsFn();
		expect(
			await Effect.runPromise(writePackCatalogArtifactFx(input).pipe(Effect.scoped)),
		).toEqual(first);
		expect(await readFile(input.output, "utf8")).toBe(body);
		fixture.files.set("alpha/pack.json", JSON.stringify(packFn("alpha", "Changed in storage")));
		const changed = await Effect.runPromise(
			writePackCatalogArtifactFx(input).pipe(Effect.scoped),
		);
		expect(changed.sha256).not.toBe(first.sha256);
		const admitted = await readFile(input.output, "utf8");
		expect(admitted).toContain("Changed in storage");
		await expect(
			Effect.runPromise(
				writePackCatalogArtifactFx({
					...input,
					channel: "public",
				}).pipe(Effect.scoped),
			),
		).rejects.toThrow("different channel identity");
		expect(await readFile(input.output, "utf8")).toBe(admitted);
		expect(fixture.methods.every((method) => method === "GET")).toBe(true);
	} finally {
		await fixture.closeFn();
		await rm(directory, {
			recursive: true,
			force: true,
		});
	}
});
