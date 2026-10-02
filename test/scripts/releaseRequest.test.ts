import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

const execFileFn = promisify(execFile);
const changelog = "Release notes with `AVIF`, literal $HOME and český text.\n";
let root: string;
let headSha: string;
const gitFn = (...args: string[]) =>
	execFileFn("git", args, {
		cwd: root,
	});
const callsFn = async () => {
	const text = await readFile(join(root, ".mock/calls.jsonl"), "utf8");
	return text
		.trim()
		.split("\n")
		.filter(Boolean)
		.map((line) => z.array(z.string()).parse(JSON.parse(line)));
};
const releaseFn = (tag = "v1.2.3-dev.1", ...args: string[]) =>
	execFileFn(
		"bash",
		[
			"Argcfile.sh",
			"release",
			tag,
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				SERAKKI_MISE_ACTIVE: "1",
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
const commitFn = async () => {
	await gitFn("add", "-A");
	await gitFn("commit", "-qm", "Release fixture");
	headSha = (await gitFn("rev-parse", "HEAD")).stdout.trim();
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-release-request-"));
	for (const folder of [
		"bin",
		".mock",
		"changelog",
	])
		await mkdir(join(root, folder));
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await copyFile(resolve("test/scripts/releaseRequest.test/gh.mjs"), join(root, "bin/gh"));
	await chmod(join(root, "bin/gh"), 0o755);
	await writeFile(join(root, ".gitignore"), "bin/\n.mock/\n.out/\norigin.git/\n");
	for (const tag of [
		"v1.2.3",
		"v1.2.3-dev.1",
	])
		await writeFile(join(root, "changelog", `${tag}.md`), changelog);
	await writeFile(join(root, ".mock/calls.jsonl"), "");
	await writeFile(join(root, ".mock/state.json"), "{}");
	await gitFn("init", "-q", "-b", "main");
	await gitFn("config", "user.email", "fixture@example.invalid");
	await gitFn("config", "user.name", "Release fixture");
	await commitFn();
	await gitFn("init", "-q", "--bare", "origin.git");
	await gitFn("remote", "add", "origin", join(root, "origin.git"));
	await gitFn("push", "-qu", "origin", "main");
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("repository hosted release request", () => {
	it("requires the exact committed changelog before tag, push or dispatch", async () => {
		await rm(join(root, "changelog/v1.2.3-dev.1.md"));
		await writeFile(join(root, "changelog/1.2.3-dev.1.md"), changelog);
		await commitFn();
		await writeFile(join(root, "changelog/v1.2.3-dev.1.md"), changelog);
		await expect(releaseFn()).rejects.toThrow(/changelog/);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects a committed directory at the changelog path before tag, push or dispatch", async () => {
		const path = join(root, "changelog/v1.2.3.md");
		await rm(path);
		await mkdir(path);
		await writeFile(join(path, "notes.md"), changelog);
		await commitFn();
		expect((await gitFn("cat-file", "-t", "HEAD:changelog/v1.2.3.md")).stdout.trim()).toBe(
			"tree",
		);
		await expect(releaseFn("v1.2.3")).rejects.toMatchObject({
			code: 1,
		});
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		"v1.2.3",
		"v1.2.3-dev.1",
	])(
		"pushes immutable %s and dispatches its exact ref without local publication",
		async (tag) => {
			const result = await releaseFn(tag);
			expect((await gitFn("rev-parse", `${tag}^{commit}`)).stdout.trim()).toBe(headSha);
			expect(
				(await gitFn("ls-remote", "--tags", "origin", `refs/tags/${tag}`)).stdout,
			).toContain(headSha);
			const calls = await callsFn();
			expect(calls).toHaveLength(1);
			expect(calls[0]).toEqual(
				expect.arrayContaining([
					"api",
					"POST",
					"repos/marek-hanzal/serakki/actions/workflows/release.yml/dispatches",
					"X-GitHub-Api-Version: 2026-03-10",
					`ref=${tag}`,
					`inputs[release_tag]=${tag}`,
					".workflow_run_id",
				]),
			);
			expect(result.stdout).toContain(
				"https://github.com/marek-hanzal/serakki/actions/runs/999",
			);
		},
	);

	it("refuses an existing immutable tag at another commit", async () => {
		await gitFn("tag", "v1.2.3-dev.1");
		await writeFile(join(root, "changelog/v1.2.3.md"), "Another release\n");
		await commitFn();
		await expect(releaseFn()).rejects.toThrow(/immutable|another commit/);
		expect(await callsFn()).toEqual([]);
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
	});

	it("retries dispatch after failure without moving the already pushed tag", async () => {
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				dispatchFails: true,
			}),
		);
		await expect(releaseFn()).rejects.toThrow("Workflow dispatch failed");
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(headSha);
		await writeFile(join(root, ".mock/state.json"), "{}");
		await releaseFn();
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(headSha);
		expect(await callsFn()).toHaveLength(2);
	});

	it("waits only when requested and watches the returned run in the source repository", async () => {
		await releaseFn("v1.2.3-dev.1", "--wait");
		expect(await callsFn()).toHaveLength(2);
		expect((await callsFn())[1]).toEqual([
			"run",
			"watch",
			"999",
			"--repo",
			"marek-hanzal/serakki",
			"--exit-status",
		]);
	});

	it("propagates the hosted release result when waiting", async () => {
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				watchExit: 13,
			}),
		);
		await expect(releaseFn("v1.2.3-dev.1", "--wait")).rejects.toMatchObject({
			code: 13,
		});
		expect((await callsFn())[1]).toEqual([
			"run",
			"watch",
			"999",
			"--repo",
			"marek-hanzal/serakki",
			"--exit-status",
		]);
	});
});
