import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import {
	backend,
	fixtureIdentityFn,
	prepareDeployFn,
	prepareFixtureFn,
} from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
let root: string;
let currentCommand: ReturnType<typeof execFileFn> | undefined;
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
const runFn = (command: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) => {
	const child = execFileFn(
		process.platform === "darwin" ? "/bin/bash" : "bash",
		[
			"Argcfile.sh",
			command,
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
				SOPS_AGE_KEY_FILE: env.SOPS_AGE_KEY_FILE,
				XDG_CONFIG_HOME: `${root}-config`,
				PATH: `${resolve("test/scripts/infra.test/bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
	currentCommand = child;
	child.child.stdin?.end();
	return child;
};
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));

beforeEach(async () => {
	currentCommand = undefined;
	root = await mkdtemp(join(tmpdir(), "serakki-infra-"));
	await prepareFixtureFn(root);
	await writeFile(fixtureIdentityFn(root), "AGE-SECRET-KEY-FIXTURE\n");
});

afterEach(async () => {
	// A timed-out test can still own a writing subprocess; join it before removing its source tree.
	await currentCommand?.catch(() => undefined);
	await rm(root, {
		recursive: true,
		force: true,
	});
	await rm(`${root}-config`, {
		recursive: true,
		force: true,
	});
});

describe("Bunny infrastructure command admission", () => {
	it("pins the requested workspace and removes inherited debug/auto-approve/credential overrides", async () => {
		await runFn(
			"deploy",
			[
				"prod",
			],
			{
				TF_WORKSPACE: "dev",
				TF_VAR_publish_binaries: "false",
				TF_VAR_build_environment: JSON.stringify({
					NEON_API_KEY: "wrong-build-secret",
				}),
				TF_LOG: "TRACE",
				TF_CLI_ARGS_apply: "-auto-approve",
				TF_DATA_DIR: "/wrong/backend",
				AWS_PROFILE: "wrong-account",
				AWS_ENDPOINT_URL: "https://wrong.example",
				AWS_ACCESS_KEY_ID: "wrong-key",
				BUNNYNET_API_KEY: "wrong-provider",
				RESEND_API_KEY: "wrong-resend-account",
				RESEND_BASE_URL: "https://wrong-resend-endpoint.example",
				STRIPE_API_KEY: "inherited-stripe-key",
				STRIPE_ACCOUNT: "acct_inherited",
			},
		);
		const calls = await callsFn();
		expect(calls.slice(0, 2).map((call) => call.args)).toEqual([
			[
				"argc",
				"build-desktop",
				"--mode",
				"game",
				"--project",
				"game/serakki",
				"--project",
				"game/serakki-mini",
			],
			[
				"argc",
				"build-desktop",
				"--mode",
				"mini",
				"--project",
				"game/serakki-mini",
			],
		]);
		const apply = calls
			.filter(
				(call) =>
					call.args[0] === "-chdir=infra/app" &&
					call.args.includes("apply") &&
					!call.args.some((argument) => argument.startsWith("-target=")),
			)
			.at(-1);
		expect(apply?.args).toEqual([
			"-chdir=infra/app",
			"apply",
		]);
		expect(apply?.env).toMatchObject({
			TF_WORKSPACE: "prod",
			AWS_ACCESS_KEY_ID: "fixture-state",
			BUNNYNET_API_KEY: "fixture-prod-provider-key",
			RESEND_API_KEY: "fixture-prod-resend-key",
			STRIPE_API_KEY: "fixture-prod-stripe-key",
		});
		const buildEnvironment = JSON.parse(apply?.env.TF_VAR_build_environment ?? "null");
		expect(Object.keys(buildEnvironment).sort()).toEqual([
			"HOME",
			"PATH",
			"TMPDIR",
		]);
		expect(buildEnvironment.PATH).toBe(
			`${resolve("test/scripts/infra.test/bin")}${delimiter}${process.env.PATH}`,
		);
		for (const call of calls)
			for (const name of [
				"TF_LOG",
				"TF_CLI_ARGS_apply",
				"TF_DATA_DIR",
				"TF_VAR_publish_binaries",
				"AWS_PROFILE",
				"AWS_ENDPOINT_URL",
				"STRIPE_ACCOUNT",
			])
				expect(call.env[name]).toBeUndefined();
	});

	it("passes the saved Stripe key to dev plans without printing it or requiring a key prefix", async () => {
		const result = await runFn(
			"infra-plan",
			[
				"dev",
			],
			{
				STRIPE_SECRET_KEY: "inherited-secret",
				STRIPE_PUBLIC_KEY: "inherited-public",
				STRIPE_API_KEY: "inherited-provider-key",
				TF_VAR_stripe: "inherited-runtime-key",
				TF_VAR_stripe_public: "inherited-runtime-public",
				TF_VAR_github: "inherited-github-key",
				STRIPE_ACCOUNT: "acct_inherited",
			},
		);
		const calls = await callsFn();
		expect(calls.some((call) => call.args.includes("plan"))).toBe(true);
		for (const call of calls.filter((call) => call.args[0] === "-chdir=infra/app")) {
			expect(call.env.STRIPE_API_KEY).toBe("fixture-stripe-key");
			expect(call.env.TF_VAR_stripe).toBe("fixture-stripe-key");
			expect(call.env.TF_VAR_stripe_public).toBe("fixture-publishable-key");
			expect(call.env.TF_VAR_github).toBeUndefined();
			expect(call.env.STRIPE_SECRET_KEY).toBeUndefined();
			expect(call.env.STRIPE_PUBLIC_KEY).toBeUndefined();
			expect(call.env.STRIPE_ACCOUNT).toBeUndefined();
			expect(call.args.join(" ")).not.toContain("fixture-stripe-key");
		}
		expect(result.stdout + result.stderr).not.toContain("fixture-stripe-key");
	});

	it("requires fresh installers unless deployment explicitly skips their publication", async () => {
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_RELEASE_BUILD: "1",
				},
			),
		).rejects.toMatchObject({
			code: 42,
		});
		expect((await callsFn()).map((call) => call.args)).toEqual([
			[
				"argc",
				"build-desktop",
				"--mode",
				"game",
				"--project",
				"game/serakki",
				"--project",
				"game/serakki-mini",
			],
		]);
		const previousCalls = (await callsFn()).length;
		await runFn(
			"deploy",
			[
				"dev",
				"--skip-binaries",
			],
			{
				FAIL_RELEASE_BUILD: "1",
				TF_VAR_prepared: '{"/stale/project":"/stale/build"}',
			},
		);
		const hostedCalls = (await callsFn()).slice(previousCalls);
		expect(hostedCalls.some((call) => call.args.includes("build-desktop"))).toBe(false);
		const applies = hostedCalls.filter(
			(call) => call.args[0] === "-chdir=infra/app" && call.args.includes("apply"),
		);
		expect(applies.length).toBeGreaterThan(0);
		for (const call of applies) {
			expect(call.args).toContain("-var=publish_binaries=false");
			expect(call.env.TF_VAR_prepared).toBeUndefined();
		}
		expect(applies.at(-1)?.args).toContain("-target=terraform_data.frontend_purge");
	});

	it("edits only production credentials and private identity despite the inherited workspace", async () => {
		await runFn(
			"infra-secrets-edit",
			[
				"prod",
			],
			{
				TF_WORKSPACE: "dev",
			},
		);
		const sopsCalls = (await readFile(join(root, "sops-calls.jsonl"), "utf8"))
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line));
		expect(sopsCalls.length).toBeGreaterThan(0);
		expect(sopsCalls.every((call) => call.file === "infra/secrets.prod.enc.json")).toBe(true);
		expect(sopsCalls.every((call) => call.key_file === fixtureIdentityFn(root, "prod"))).toBe(
			true,
		);
	});

	it("refuses a missing production secret file without falling back to development or shared credentials", async () => {
		await writeFile(
			join(root, "infra/secrets.enc.json"),
			await readFile(join(root, "infra/secrets.dev.enc.json")),
		);
		await rm(join(root, "infra/secrets.prod.enc.json"));
		await expect(
			runFn("infra-plan", [
				"prod",
			]),
		).rejects.toThrow();
		expect(await callsFn()).toEqual([]);
		await expect(readFile(join(root, "sops-calls.jsonl"))).rejects.toThrow();
	});

	it("imports the exact DNS identity without applying or losing quoted instance keys", async () => {
		const address = 'bunnynet_dns_record.mail["Receiving:MX:example.test"]';
		await runFn("infra-dns-import", [
			"prod",
			address,
			"123",
		]);
		const calls = await callsFn();
		expect(calls.at(-1)?.args).toEqual([
			"-chdir=infra/app",
			"import",
			address,
			"925582|123",
		]);
		expect(calls.at(-1)?.env.TF_WORKSPACE).toBe("prod");
		expect(calls.some((call) => call.args.includes("apply"))).toBe(false);
	});

	it("rejects a backend with the right bucket/key but another S3 endpoint before Terraform runs", async () => {
		await writeFile(
			join(root, "infra/app/.terraform/terraform.tfstate"),
			JSON.stringify({
				backend: {
					...backend,
					config: {
						...backend.config,
						endpoints: {
							s3: "https://wrong.example",
						},
					},
				},
			}),
		);
		await expect(
			runFn("infra-plan", [
				"dev",
			]),
		).rejects.toThrow("Backend missing or mismatched");
		expect(await callsFn()).toEqual([]);
	});

	it("repairs only installed custom provider caches without Terraform or backend access", async () => {
		const cache = join(
			root,
			"infra/app/.terraform/providers/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64/terraform-provider-neon_v1.0.0",
		);
		await writeFile(cache, "old-provider-cache");
		await rm(join(root, "infra/secrets.dev.enc.json"));
		await rm(join(root, "infra/secrets.prod.enc.json"));
		await rm(join(root, "infra/app/.terraform/terraform.tfstate"));
		await runFn("infra-provider-install");
		expect(await readFile(cache, "utf8")).toBe("fixture-provider");
		expect((await callsFn()).every((call) => call.args[0] === "curl")).toBe(true);
	});

	it.each([
		"corrupt",
		"missing",
	])(
		"preserves an installed artifact and removes the temporary file after a %s download",
		async (failure) => {
			const directory = join(
				root,
				".out/terraform/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64",
			);
			await expect(
				runFn("infra-provider-install", [], {
					FAIL_PROVIDER_DOWNLOAD: failure,
				}),
			).rejects.toThrow();
			expect(await readdir(directory)).toEqual([
				"terraform-provider-neon_v1.0.0",
			]);
			expect(await readFile(join(directory, "terraform-provider-neon_v1.0.0"), "utf8")).toBe(
				"fixture-provider",
			);
			await expect(readFile(join(root, ".out/terraform/provider.tfrc"))).rejects.toThrow();
		},
	);

	it("does not install corrupt release bytes into an empty mirror", async () => {
		await rm(join(root, ".out/terraform/mirror"), {
			recursive: true,
		});
		await expect(
			runFn("infra-provider-install", [], {
				FAIL_PROVIDER_DOWNLOAD: "corrupt",
			}),
		).rejects.toThrow("provider binary missing or changed");
		expect(
			await readdir(
				join(
					root,
					".out/terraform/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64",
				),
			),
		).toEqual([]);
	});

	it.each([
		"valid",
		"corrupt-archive",
		"changed-binary",
	])(
		"admits only pinned ZIP and executable bytes for a %s provider release",
		async (scenario) => {
			const archive = zipSync({
				"terraform-provider-script_v1.0.0": Buffer.from(
					scenario === "changed-binary" ? "changed" : "fixture-provider",
				),
			});
			await writeFile(join(root, "script-provider.zip"), archive);
			const manifestPath = join(root, "infra/provider/script.json");
			const config = JSON.parse(await readFile(manifestPath, "utf8"));
			config.archives = {
				darwin_arm64: {
					url: "https://github.com/marek-hanzal/terraform-provider-script/releases/download/v1.0.0/terraform-provider-script_1.0.0_darwin_arm64.zip",
					archive_sha256:
						scenario === "corrupt-archive"
							? "0".repeat(64)
							: createHash("sha256").update(archive).digest("hex"),
					binary_filename: "terraform-provider-script_v1.0.0",
				},
			};
			await writeFile(manifestPath, JSON.stringify(config));
			const invocation = runFn("infra-provider-install");
			if (scenario === "valid") await invocation;
			else
				await expect(invocation).rejects.toThrow(
					scenario === "corrupt-archive"
						? "provider archive missing or changed"
						: "provider binary missing or changed",
				);
			const directory = join(
				root,
				".out/terraform/mirror/registry.terraform.io/marek-hanzal/script/1.0.0/darwin_arm64",
			);
			expect(await readdir(directory)).toEqual([
				"terraform-provider-script_v1.0.0",
			]);
			expect(
				await readFile(join(directory, "terraform-provider-script_v1.0.0"), "utf8"),
			).toBe("fixture-provider");
		},
	);

	it("does not read a changed command file after a long deploy returns", async () => {
		await prepareDeployFn(root);
		// Another thread can grow Argcfile while Bash is waiting inside its final dispatch.
		const tail = "\nprintf '%s\\n' \"$root\"\n";
		await runFn(
			"deploy",
			[
				"dev",
			],
			{
				RESEND_API_KEY: "inherited-resend-key",
				APPLY_ARGC_APPEND: tail,
			},
		);
		expect((await callsFn()).at(-1)?.args).toContain("apply");
		expect((await readFile(join(root, "Argcfile.sh"), "utf8")).endsWith(tail)).toBe(true);
	});

	it("builds the native Start host with current Site metadata and ignores inherited cloud selection", async () => {
		await prepareDeployFn(root);
		await runFn(
			"build-desktop",
			[
				"--skip-game",
			],
			{
				SERAKKI_HOST: "cloud",
				SERAKKI_ASSET_ORIGIN: "https://cdn.example.test",
				SERAKKI_AUTH_SECRET: "inherited-session-secret",
				SERAKKI_PREMIUM_KEY: "inherited-premium-key",
				SERAKKI_USER_DATA_KEY: "inherited-user-data-key",
				SERAKKI_USER_DATA_STORAGE: "inherited-user-data-storage-secret",
			},
		);
		const calls = await callsFn();
		expect(calls.map((call) => call.args[0])).toEqual([
			"tsx",
			"tsx",
			"tsx",
		]);
		expect(calls[0]?.args).toContain("src/site-build/main.ts");
		expect(calls[1]?.env.SERAKKI_HOST).toBe("local");
		expect(calls[1]?.env.SERAKKI_ASSET_ORIGIN).toBeUndefined();
		expect(
			calls.every(
				(call) =>
					call.env.SERAKKI_AUTH_SECRET === undefined &&
					call.env.SERAKKI_PREMIUM_KEY === undefined &&
					call.env.SERAKKI_USER_DATA_KEY === undefined &&
					call.env.SERAKKI_USER_DATA_STORAGE === undefined,
			),
		).toBe(true);
	});

	it("keeps the premium signing key out of direct website preparation and build processes", async () => {
		await prepareDeployFn(root);
		await runFn("build-web", [], {
			SERAKKI_PREMIUM_KEY: "inherited-premium-key",
			SERAKKI_CATALOG_STORAGE: "inherited-catalog-key",
			SERAKKI_CATALOG_PUBLICATION_STORAGE: "inherited-catalog-write-key",
			SERAKKI_USER_DATA_KEY: "inherited-user-data-key",
			SERAKKI_USER_DATA_STORAGE: "inherited-user-data-storage-secret",
		});
		const builds = (await callsFn()).filter((call) =>
			[
				"tsx",
				"vite",
				"tsc",
			].includes(call.args[0] ?? ""),
		);
		expect(builds).toHaveLength(2);
		expect(builds.every((call) => call.env.SERAKKI_PREMIUM_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_CATALOG_STORAGE === undefined)).toBe(true);
		expect(
			builds.every((call) => call.env.SERAKKI_CATALOG_PUBLICATION_STORAGE === undefined),
		).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_USER_DATA_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_USER_DATA_STORAGE === undefined)).toBe(true);
	});
	it("does not leave a previous application ready for preview after compiler failure", async () => {
		await mkdir(join(root, ".out/web-build/server"), {
			recursive: true,
		});
		await writeFile(join(root, ".out/web-build/server/index.mjs"), "previous server");
		await expect(
			runFn("build-web", [], {
				FAIL_WEB_BUILD: "1",
			}),
		).rejects.toMatchObject({
			code: 17,
		});
		await expect(readFile(join(root, ".out/web-build/server/index.mjs"))).rejects.toThrow();
	});
});
