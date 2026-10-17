import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { CatalogStorageSchema } from "~/pack-catalog/schema/CatalogStorageSchema";
import { prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
const channels = [
	"public",
	"premium",
	"community",
];
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
let root: string;

const runFn = (workspace: string, env: NodeJS.ProcessEnv = {}) =>
	execFileFn(
		"bash",
		[
			"Argcfile.sh",
			"game-catalog-refresh",
			workspace,
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
				SOPS_AGE_KEY_FILE: undefined,
				XDG_CONFIG_HOME: `${root}-config`,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));
const stateFn = async (workspace = "prod") =>
	writeFile(
		join(root, ".catalog-refresh-state.json"),
		JSON.stringify({
			values: {
				outputs: {
					environment: {
						value: {
							name: workspace,
							hosts: Object.fromEntries(
								channels.map((channel) => [
									channel,
									`${channel}.${workspace}.example.test`,
								]),
							),
						},
					},
				},
				root_module: {
					resources: [
						...channels.map((channel) => ({
							address: `bunnynet_storage_zone.app["${channel}"]`,
							values: {
								hostname_s3: "de-s3.storage.bunnycdn.com",
								region: "DE",
								name: `fixture-${workspace}-${channel}`,
								password: `fixture-${workspace}-${channel}-write`,
								password_readonly: "read-only-password",
							},
						})),
						{
							address: "neon_project.app",
							values: {
								connection_uri: "database-secret-never-forwarded",
							},
						},
					],
				},
			},
		}),
	);

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-game-catalog-"));
	await prepareFixtureFn(root);
	await stateFn();
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
	await rm(`${root}-config`, {
		recursive: true,
		force: true,
	});
});

it("selects one admitted workspace and forwards only its three write bindings through stdin", async () => {
	await runFn("prod", {
		TF_WORKSPACE: "dev",
		AWS_ACCESS_KEY_ID: "wrong-account",
		BUNNYNET_API_KEY: "wrong-account",
		STRIPE_API_KEY: "inherited-stripe-key",
		NEON_API_KEY: "inherited-neon-key",
	});
	const calls = await callsFn();
	expect(calls.map((call) => call.args)).toEqual([
		[
			"-chdir=infra/app",
			"show",
			"-json",
		],
		[
			"tsx",
			"src/pack-catalog/script/refresh.ts",
		],
	]);
	expect(calls[0]?.env).toMatchObject({
		TF_WORKSPACE: "prod",
		AWS_ACCESS_KEY_ID: "fixture-prod-state",
	});
	expect(calls[1]?.env).toMatchObject({
		TF_WORKSPACE: "prod",
		BUNNYNET_API_KEY: "fixture-prod-provider-key",
	});
	for (const name of [
		"AWS_ACCESS_KEY_ID",
		"STRIPE_API_KEY",
		"STRIPE_PUBLIC_KEY",
		"NEON_API_KEY",
		"RESEND_API_KEY",
	])
		expect(calls[1]?.env[name]).toBeUndefined();
	const input = await readFile(join(root, ".catalog-refresh-input.json"), "utf8");
	expect(CatalogStorageSchema.parse(JSON.parse(input))).toEqual(
		channels.map((channel) => ({
			url: `https://${channel}.prod.example.test`,
			endpoint: "https://de-s3.storage.bunnycdn.com",
			region: "de",
			bucket: `fixture-prod-${channel}`,
			key: `fixture-prod-${channel}-write`,
		})),
	);
	expect(input).not.toContain("database-secret");
	expect(input).not.toContain("read-only-password");
	const sops = await readFile(join(root, "sops-calls.jsonl"), "utf8");
	expect(sops).toContain("infra/secrets.prod.enc.json");
	expect(sops).not.toContain("secrets.dev");
});

it("rejects an unknown workspace before credentials or cloud access", async () => {
	await expect(runFn("unknown")).rejects.toThrow("not configured");
	expect(await callsFn()).toEqual([]);
});

it("rejects a mismatched deployed workspace before invoking the publisher", async () => {
	await stateFn("dev");
	await expect(runFn("prod")).rejects.toThrow();
	expect((await callsFn()).map((call) => call.args)).toEqual([
		[
			"-chdir=infra/app",
			"show",
			"-json",
		],
	]);
});

it("does not publish after a failed state read and propagates a publisher failure without retrying", async () => {
	await expect(
		runFn("prod", {
			FAIL_TERRAFORM_SHOW: "1",
		}),
	).rejects.toThrow();
	expect((await callsFn()).some((call) => call.args[0] === "tsx")).toBe(false);
	await expect(
		runFn("prod", {
			FAIL_CATALOG_REFRESH: "1",
		}),
	).rejects.toThrow();
	expect((await callsFn()).filter((call) => call.args[0] === "tsx")).toHaveLength(1);
});
