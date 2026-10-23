import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { fixtureIdentityFn, prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
let root: string;
let currentCommand: ReturnType<typeof execFileFn> | undefined;
beforeEach(async () => {
	currentCommand = undefined;
	root = await mkdtemp(join(tmpdir(), "serakki-infra-setup-"));
	await prepareFixtureFn(root);
	await writeFile(fixtureIdentityFn(root), "AGE-SECRET-KEY-FIXTURE\n");
});
afterEach(async () => {
	const directory = root;
	// A timed-out test still owns its writing subprocess until the command settles.
	await currentCommand?.catch(() => undefined);
	await rm(directory, {
		recursive: true,
		force: true,
	});
	await rm(`${directory}-config`, {
		recursive: true,
		force: true,
	});
});
const runFn = (command: string, environment = "dev", input = "", env: NodeJS.ProcessEnv = {}) => {
	const child = execFileFn(
		"bash",
		[
			"Argcfile.sh",
			command,
			environment,
		],
		{
			cwd: root,
			timeout: 30000,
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
	child.child.stdin?.end(input);
	return child;
};
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));
const secretsFn = async (environment = "dev") => {
	const value = JSON.parse(
		await readFile(join(root, `infra/secrets.${environment}.enc.json`), "utf8"),
	);
	return value.fixtureEncrypted ? value.data : value;
};
const removeSetupFn = async () => {
	for (const path of [
		"infra/secrets.dev.enc.json",
		"infra/secrets.prod.enc.json",
		".sops.yaml",
		".state-zone.json",
		"infra/app/.terraform",
		"infra/bootstrap/.terraform",
		".out/terraform",
	])
		await rm(join(root, path), {
			recursive: true,
			force: true,
		});
	const backendPath = join(root, "infra/backend.json");
	const backend = JSON.parse(await readFile(backendPath, "utf8"));
	delete backend.zone_id;
	await writeFile(backendPath, JSON.stringify(backend));
	await rm(`${root}-config`, {
		recursive: true,
		force: true,
	});
};

it("preserves encrypted bytes and unknown values on an unchanged repeated setup", async () => {
	await writeFile(
		join(root, "infra/secrets.dev.enc.json"),
		JSON.stringify({
			...(await secretsFn()),
			futureSetting: {
				retained: true,
			},
		}),
	);
	await runFn("infra-init");
	const before = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
	await runFn("infra-init");
	expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(before);
	expect((await secretsFn()).futureSetting).toEqual({
		retained: true,
	});
}, 20000);

it("replaces a revoked account key after a failed auth check while preserving other saved values", async () => {
	const before = {
		...(await secretsFn()),
		BUNNYNET_API_KEY: "fixture-revoked",
		custom: "keep",
	};
	await writeFile(join(root, "infra/secrets.dev.enc.json"), JSON.stringify(before));
	await runFn("infra-init", "dev", "fixture-bunny-replacement\n");
	expect(await secretsFn()).toMatchObject({
		BUNNYNET_API_KEY: "fixture-bunny-replacement",
		STRIPE_API_KEY: "fixture-stripe-key",
		STRIPE_PUBLIC_KEY: "fixture-publishable-key",
		custom: "keep",
	});
});

it("rotates a still-valid key through deploy without changing another workspace", async () => {
	const prod = await readFile(join(root, "infra/secrets.prod.enc.json"), "utf8");
	await runFn("deploy", "dev", "stripe\nfixture-rotated-stripe\n\n");
	expect(await secretsFn()).toMatchObject({
		STRIPE_API_KEY: "fixture-rotated-stripe",
		STRIPE_PUBLIC_KEY: "fixture-publishable-key",
	});
	expect((await callsFn()).at(-1)?.env.STRIPE_API_KEY).toBe("fixture-rotated-stripe");
	expect(await readFile(join(root, "infra/secrets.prod.enc.json"), "utf8")).toBe(prod);
}, 20000);

it("requires missing workspace keys instead of reusing another workspace or the obsolete shared file", async () => {
	const dev = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
	await writeFile(join(root, "infra/secrets.enc.json"), dev);
	await rm(join(root, "infra/secrets.prod.enc.json"));
	await expect(runFn("deploy", "prod")).rejects.toThrow();
	expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(dev);
	await expect(readFile(join(root, "infra/secrets.prod.enc.json"))).rejects.toThrow();
	expect((await callsFn()).some((call) => call.args.includes("apply"))).toBe(false);
});

it("rotates the publishable key separately without probing it or changing the private key", async () => {
	const result = await runFn(
		"deploy",
		"dev",
		"stripe-public\noperator-publishable-replacement\n\n",
	);
	expect(await secretsFn()).toMatchObject({
		STRIPE_API_KEY: "fixture-stripe-key",
		STRIPE_PUBLIC_KEY: "operator-publishable-replacement",
	});
	const calls = await callsFn();
	expect(calls.filter((call) => call.args.includes("--config"))).toHaveLength(4);
	expect(calls.at(-1)?.env.STRIPE_API_KEY).toBe("fixture-stripe-key");
	expect(calls.every((call) => call.env.STRIPE_PUBLIC_KEY === undefined)).toBe(true);
	expect(result.stdout + result.stderr).not.toContain("operator-publishable-replacement");
	expect(calls.flatMap((call) => call.args).join(" ")).not.toContain(
		"operator-publishable-replacement",
	);
}, 20000);

it("keeps the saved key after an interrupted replacement and stops before infrastructure changes", async () => {
	const before = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
	await expect(runFn("deploy", "dev", "stripe\nfixture-revoked\n")).rejects.toThrow();
	expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(before);
	expect((await callsFn()).some((call) => call.args.includes("apply"))).toBe(false);
});

it.each([
	"fixture-bunny-wrong-account",
	"fixture-bunny-other-zone",
])(
	"preserves credentials when rotating Bunny to %s cannot access the bound state bucket",
	async (candidate) => {
		const before = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
		await expect(runFn("deploy", "dev", `bunny\n${candidate}\n`)).rejects.toThrow();
		expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(before);
		expect(
			(await callsFn()).some(
				(call) =>
					call.args.includes("init") ||
					call.args.includes("apply") ||
					call.args.includes("create"),
			),
		).toBe(false);
	},
);

it("stops on an auth service error without discarding a stored key or starting Terraform", async () => {
	const before = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
	await expect(
		runFn("deploy", "dev", "", {
			AUTH_STATUS: "503",
		}),
	).rejects.toThrow("HTTP 503");
	expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(before);
	expect(
		(await callsFn()).some((call) => call.args.includes("init") || call.args.includes("apply")),
	).toBe(false);
});

it("keeps inherited account keys out of API probe environments and credential arguments", async () => {
	await runFn("infra-init", "dev", "", {
		BUNNYNET_API_KEY: "inherited-bunny",
		NEON_API_KEY: "inherited-neon",
		RESEND_API_KEY: "inherited-resend",
	});
	const probes = (await callsFn()).filter((call) => call.args.includes("--config"));
	expect(probes).toHaveLength(4);
	for (const call of probes) {
		for (const name of [
			"BUNNYNET_API_KEY",
			"NEON_API_KEY",
			"RESEND_API_KEY",
		])
			expect(call.env[name]).toBeUndefined();
		expect(call.args).toContain("-");
		for (const key of [
			"fixture-provider-key",
			"fixture-neon-key",
			"fixture-resend-key",
			"fixture-stripe-key",
		])
			expect(call.args.join(" ")).not.toContain(key);
	}
});

it.each([
	"FAIL_SOPS_ENCRYPT",
	"FAIL_SOPS_CHECK",
])("preserves the previous encrypted file when %s fails", async (failure) => {
	const data = await secretsFn();
	delete data.STRIPE_API_KEY;
	await writeFile(join(root, "infra/secrets.dev.enc.json"), JSON.stringify(data));
	const before = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
	await expect(
		runFn("infra-init", "dev", "fixture-new-stripe\n", {
			[failure]: "1",
		}),
	).rejects.toThrow();
	expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(before);
	expect((await callsFn()).some((call) => call.args.includes("apply"))).toBe(false);
});

it("keeps accepted keys recoverable after input ends before completing setup", async () => {
	await removeSetupFn();
	await expect(runFn("infra-init", "dev", "fixture-bunny-new\n")).rejects.toThrow();
	expect((await secretsFn()).BUNNYNET_API_KEY).toBe("fixture-bunny-new");
	expect((await callsFn()).some((call) => call.args.includes("apply"))).toBe(false);
});

it("restores only the requested workspace private identity without reading another workspace", async () => {
	const dev = await readFile(fixtureIdentityFn(root), "utf8");
	await rm(fixtureIdentityFn(root, "prod"));
	await runFn("infra-init", "prod", "AGE-SECRET-KEY-PROD-FIXTURE\n", {
		REQUIRE_RESTORED_IDENTITY: "1",
	});
	expect(await readFile(fixtureIdentityFn(root, "prod"), "utf8")).toContain(
		"AGE-SECRET-KEY-PROD-FIXTURE",
	);
	expect(await readFile(fixtureIdentityFn(root), "utf8")).toBe(dev);
	const calls = (await readFile(join(root, "sops-calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line));
	expect(calls.some((call) => call.file === "infra/secrets.prod.enc.json")).toBe(true);
	expect(calls.every((call) => call.file !== "infra/secrets.dev.enc.json")).toBe(true);
}, 20000);

it("refuses an incorrect restored identity before saving it or starting cloud setup", async () => {
	await rm(fixtureIdentityFn(root));
	await expect(
		runFn("infra-init", "dev", "AGE-SECRET-KEY-WRONG\n", {
			REQUIRE_RESTORED_IDENTITY: "1",
		}),
	).rejects.toThrow();
	await expect(readFile(fixtureIdentityFn(root))).rejects.toThrow();
	expect(await callsFn()).toEqual([]);
});

it("refuses to replace a missing previously bound state bucket", async () => {
	await rm(join(root, ".state-zone.json"));
	await expect(runFn("infra-init")).rejects.toThrow();
	const calls = await callsFn();
	expect(calls.some((call) => call.args.includes("create"))).toBe(false);
	expect(calls.some((call) => call.args.includes("init") || call.args.includes("apply"))).toBe(
		false,
	);
});

it("refuses an existing backend without its state-zone binding before reading credentials or contacting services", async () => {
	const backendPath = join(root, "infra/backend.json");
	const backend = JSON.parse(await readFile(backendPath, "utf8"));
	delete backend.zone_id;
	await writeFile(backendPath, JSON.stringify(backend));
	const config = await readFile(backendPath, "utf8");
	const ciphertext = await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8");
	await expect(runFn("deploy")).rejects.toThrow();
	expect(await readFile(backendPath, "utf8")).toBe(config);
	expect(await readFile(join(root, "infra/secrets.dev.enc.json"), "utf8")).toBe(ciphertext);
	expect(await callsFn()).toEqual([]);
	await expect(readFile(join(root, "sops-calls.jsonl"))).rejects.toThrow();
});

it("refuses a replacement bucket with the same name and another identity", async () => {
	await writeFile(
		join(root, ".state-zone.json"),
		JSON.stringify([
			{
				Name: "fixture-state",
				Id: 99,
			},
		]),
	);
	await expect(runFn("deploy")).rejects.toThrow("identity differs");
	expect(
		(await callsFn()).some((call) => call.args.includes("init") || call.args.includes("apply")),
	).toBe(false);
});

it("stops deploy after failed mail preparation before the complete apply", async () => {
	await expect(
		runFn("deploy", "dev", "", {
			FAIL_TERRAFORM_STAGE: "resend",
		}),
	).rejects.toMatchObject({
		code: 17,
	});
	const applies = (await callsFn()).filter(
		(call) => call.args.includes("apply") && call.args[0] === "-chdir=infra/app",
	);
	expect(applies).toHaveLength(1);
	expect(applies[0]?.args).toContain("-target=resend_domain.mail");
});

it("stops after a failed bootstrap apply before app initialization or deployment", async () => {
	await expect(
		runFn("deploy", "dev", "", {
			FAIL_TERRAFORM_STAGE: "bootstrap",
		}),
	).rejects.toMatchObject({
		code: 17,
	});
	const calls = await callsFn();
	expect(calls.filter((call) => call.args.includes("apply"))).toHaveLength(1);
	expect(calls.some((call) => call.args[0] === "-chdir=infra/app")).toBe(false);
});
