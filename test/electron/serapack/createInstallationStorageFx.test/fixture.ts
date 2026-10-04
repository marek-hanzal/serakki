import * as NodeServices from "@effect/platform-node/NodeServices";
import { Clock, Effect, type Semaphore } from "effect";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { createInstallationStorageFx } from "~electron/main/serapack/createInstallationStorageFx";
import { testSerapackConfig } from "~test/serapack-support/fx/createTestSerapack";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";

export const packageId = "package:maintenance";
export const oldHash = "a".repeat(64);
export const currentHash = "b".repeat(64);
export const dayMs = 24 * 60 * 60 * 1_000;
export const createStorageFx = (
	root: string,
	readCurrentHashesFx: (packageId: string) => Effect.Effect<ReadonlySet<string>, unknown> = (
		_packageId: string,
	) =>
		Effect.succeed<ReadonlySet<string>>(
			new Set([
				currentHash,
			]),
		),
	catalogOperations?: Semaphore.Semaphore,
) =>
	createInstallationStorageFx({
		installationsRoot: root,
		readCurrentHashesFx,
		catalogOperations,
	}).pipe(Effect.provide(NodeServices.layer));
export const atTimeFx = <Value, Failure>(effect: Effect.Effect<Value, Failure>, now: number) =>
	Effect.gen(function* () {
		const clock = yield* Clock.Clock;
		return yield* effect.pipe(
			Effect.provideService(Clock.Clock, {
				currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
				currentTimeNanos: clock.currentTimeNanos,
				monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
				monotonicTimeNanos: clock.monotonicTimeNanos,
				sleep: (duration) => clock.sleep(duration),
				currentTimeMillis: Effect.succeed(now),
				currentTimeMillisUnsafe: () => now,
			}),
		);
	});
export const writeInstallationFn = async (root: string, hash = oldHash, retiredAt?: number) => {
	const path = join(root, encodeGameProjectFileStemFn(packageId), hash);
	await mkdir(path, {
		recursive: true,
	});
	await writeFile(
		join(path, "installation.json"),
		JSON.stringify({
			serakki: SerakkiAppVersion,
			config: {
				...testSerapackConfig,
				meta: {
					...testSerapackConfig.meta,
					id: packageId,
				},
			},
			contentHash: hash,
			projectRevision: 1,
			packageId,
			resources: [
				{
					uid: "asset",
					type: "image",
					path: "asset.avif",
					size: 16,
					metadata: {
						title: "Asset",
					},
				},
			],
			version: "1.0",
		}),
	);
	if (retiredAt !== undefined) await writeFile(join(path, ".retired-at"), String(retiredAt));
	return path;
};
export const existsFn = async (path: string) =>
	readFile(join(path, "installation.json")).then(
		() => true,
		() => false,
	);
