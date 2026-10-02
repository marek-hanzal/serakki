import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import { signSerapackFileFx } from "~/serapack-artifact/fx/signSerapackFileFx";
import { decodeTestSerapackEnvelopeFx } from "~test/serapack-support/fx/testSerapackCodecFx";
import { encodeTestSerapackEnvelopeFx } from "~test/serapack-support/fx/testSerapackCodecFx";
import { installTestWebpDecoder } from "~test/serapack-support/fn/createTestWebpBytes";
import { writeSigningGame } from "./serapackSigningWorkflow.test/writeSigningGame";

let root = "";

beforeEach(async () => {
	installTestWebpDecoder();
	root = await mkdtemp(join(tmpdir(), "serakki-signing-workflow-"));
});

afterEach(async () => {
	vi.unstubAllGlobals();
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("local Serapack build", () => {
	it("rejects signing without configured release trust before filesystem or network access", async () => {
		const result = await Effect.runPromise(
			Effect.result(
				signSerapackFileFx({
					serapackPath: join(root, "missing.serapack"),
				}),
			).pipe(Effect.provide(NodeServices.layer)),
		);
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "SerapackSigningError",
				reason: "release-signing",
				message: "Release signing requires a configured release channel.",
			},
		});
	});
	it("always republishes one unsigned artifact without retaining an embedded proof", async () => {
		const gameDirectory = await writeSigningGame(root);
		const first = await Effect.runPromise(
			packDirectoryFx({
				input: gameDirectory,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const firstEnvelope = Effect.runSync(
			decodeTestSerapackEnvelopeFx(new Uint8Array(await readFile(first.serapack))),
		);
		await writeFile(
			first.serapack,
			Effect.runSync(
				encodeTestSerapackEnvelopeFx({
					payload: firstEnvelope.payload,
					proof: new TextEncoder().encode("{}"),
				}),
			),
		);

		const rebuilt = await Effect.runPromise(
			packDirectoryFx({
				input: gameDirectory,
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		const rebuiltBytes = new Uint8Array(await readFile(rebuilt.serapack));
		expect(rebuiltBytes.byteLength).toBe(rebuilt.bytes);
		expect(Effect.runSync(decodeTestSerapackEnvelopeFx(rebuiltBytes)).proof).toBeUndefined();
	});
});
