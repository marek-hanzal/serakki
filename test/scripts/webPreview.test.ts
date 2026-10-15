import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-preview-command-"));
	await prepareFixtureFn(root);
});
afterEach(() =>
	rm(root, {
		recursive: true,
		force: true,
	}),
);
const runFn = (env: NodeJS.ProcessEnv = {}) => {
	const child = execFileFn(
		"bash",
		[
			"Argcfile.sh",
			"preview-web",
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
	child.child.stdin?.end();
	return child;
};
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));

it("loads dev credentials only after the image build and cleans all acquired aliases and containers", async () => {
	const result = await runFn({
		DATABASE_URL: "inherited-secret",
		S3_SECRET_ACCESS_KEY: "inherited-s3-secret",
		SERAKKI_AUTH_SECRET: "inherited-session-secret",
		SERAKKI_PREMIUM_KEY: "inherited-premium-key",
		SERAKKI_CATALOG_STORAGE: "inherited-catalog-key",
		STRIPE_SECRET_KEY: "inherited-stripe-secret",
		STRIPE_PUBLIC_KEY: "inherited-stripe-public",
		STRIPE_API_KEY: "inherited-stripe-provider-key",
		STRIPE_ACCOUNT: "inherited-stripe-account",
	});
	const calls = await callsFn();
	const build = calls.findIndex(
		(call) => call.args[0] === "docker" && call.args.includes("build"),
	);
	const state = calls.findIndex((call) => call.args.includes("show"));
	const up = calls.find((call) => call.args[0] === "docker" && call.args.includes("up"));
	expect(build).toBeLessThan(state);
	expect(calls[build]?.env.DATABASE_URL).toBeUndefined();
	expect(calls[build]?.env.S3_SECRET_ACCESS_KEY).toBeUndefined();
	expect(calls[build]?.env.SERAKKI_AUTH_SECRET).toBeUndefined();
	expect(calls[build]?.env.SERAKKI_PREMIUM_KEY).toBeUndefined();
	expect(calls[build]?.env.SERAKKI_CATALOG_STORAGE).toBeUndefined();
	expect(up?.env.DATABASE_URL).toBe("postgresql://fixture:database-secret@dev.example.test/app");
	expect(up?.env.S3_SECRET_ACCESS_KEY).toBe("s3-secret");
	expect(up?.env.SERAKKI_AUTH_SECRET).toBe("fixture-session-secret");
	expect(up?.env.SERAKKI_PREMIUM_KEY).toBe("fixture-premium-key");
	expect(JSON.parse(up?.env.SERAKKI_CATALOG_STORAGE ?? "null")).toEqual(
		[
			"public",
			"premium",
			"community",
		].map((channel) => ({
			url: `https://${channel}.dev.example.test`,
			endpoint: "https://de-s3.storage.bunnycdn.com",
			region: "de",
			bucket: `fixture-dev-${channel}`,
			key: `fixture-${channel}-readonly-key`,
		})),
	);
	expect(up?.env.BUNNYNET_API_KEY).toBeUndefined();
	expect(up?.env.NEON_API_KEY).toBeUndefined();
	for (const call of calls.filter((call) =>
		[
			"docker",
			"portless",
		].includes(call.args[0] ?? ""),
	)) {
		expect(call.env.STRIPE_SECRET_KEY).toBeUndefined();
		expect(call.env.STRIPE_PUBLIC_KEY).toBeUndefined();
		expect(call.env.STRIPE_API_KEY).toBeUndefined();
		expect(call.env.STRIPE_ACCOUNT).toBeUndefined();
	}
	for (const call of calls.filter((call) => call.args[0] === "portless")) {
		expect(call.env.DATABASE_URL).toBeUndefined();
		expect(call.env.S3_SECRET_ACCESS_KEY).toBeUndefined();
		expect(call.env.SERAKKI_AUTH_SECRET).toBeUndefined();
		expect(call.env.SERAKKI_PREMIUM_KEY).toBeUndefined();
		expect(call.env.SERAKKI_CATALOG_STORAGE).toBeUndefined();
	}
	expect(result.stdout + result.stderr).not.toContain("database-secret");
	expect(result.stdout + result.stderr).not.toContain("s3-secret");
	expect(result.stdout + result.stderr).not.toContain("fixture-session-secret");
	expect(result.stdout + result.stderr).not.toContain("fixture-premium-key");
	expect(result.stdout + result.stderr).not.toContain("readonly-key");
	expect(
		calls
			.filter(
				(call) =>
					call.args[0] === "portless" &&
					call.args[1] === "alias" &&
					call.args[2] === "--remove",
			)
			.map((call) => call.args[3]),
	).toEqual([
		"serakki",
		"my.serakki",
		"game.serakki",
		"studio.serakki",
		"api.serakki",
	]);
	expect(calls.at(-1)?.args).toContain("down");
	expect(
		calls.some(
			(call) =>
				call.args.includes("apply") ||
				call.args.includes("activate") ||
				call.args.includes("stop"),
		),
	).toBe(false);
});

it("does not read cloud state or start containers after a failed image build", async () => {
	await expect(
		runFn({
			FAIL_PREVIEW_BUILD: "1",
		}),
	).rejects.toThrow();
	const calls = await callsFn();
	expect(
		calls.some(
			(call) =>
				call.args.includes("show") ||
				call.args.includes("up") ||
				call.args.includes("alias"),
		),
	).toBe(false);
});

it("removes runtime credentials before cleanup when container startup fails", async () => {
	await expect(
		runFn({
			FAIL_PREVIEW_UP: "1",
		}),
	).rejects.toThrow();
	const calls = await callsFn();
	const up = calls.findIndex((call) => call.args[0] === "docker" && call.args.includes("up"));
	expect(up).toBeGreaterThanOrEqual(0);
	expect(calls[up]?.env.SERAKKI_PREMIUM_KEY).toBe("fixture-premium-key");
	expect(calls[up]?.env.SERAKKI_CATALOG_STORAGE).toContain("fixture-premium-readonly-key");
	const cleanup = calls.slice(up + 1);
	expect(cleanup.filter((call) => call.args[0] === "portless")).toHaveLength(5);
	for (const call of cleanup) {
		expect(call.env.DATABASE_URL).toBeUndefined();
		expect(call.env.S3_SECRET_ACCESS_KEY).toBeUndefined();
		expect(call.env.SERAKKI_AUTH_SECRET).toBeUndefined();
		expect(call.env.SERAKKI_PREMIUM_KEY).toBeUndefined();
		expect(call.env.SERAKKI_CATALOG_STORAGE).toBeUndefined();
	}
	expect(cleanup.at(-1)?.args).toContain("down");
});

it("cleans the single preview's routes and containers after partial startup failure", async () => {
	await expect(
		runFn({
			FAIL_PREVIEW_ALIAS: "game.serakki",
		}),
	).rejects.toThrow();
	const calls = await callsFn();
	expect(
		calls
			.filter((call) => call.args[0] === "portless" && call.args[2] === "--remove")
			.map((call) => call.args[3]),
	).toEqual([
		"serakki",
		"my.serakki",
		"game.serakki",
		"studio.serakki",
		"api.serakki",
	]);
	expect(calls.at(-1)?.args).toContain("down");
});
