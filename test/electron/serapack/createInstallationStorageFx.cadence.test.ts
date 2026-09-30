import * as NodeServices from "@effect/platform-node/NodeServices";
import { Deferred, Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createInstallationStorageFx } from "~electron/main/serapack/createInstallationStorageFx";
import { writeInstallationFn } from "./createInstallationStorageFx.test/fixture";

it.effect("starts maintenance explicitly, debounces activity and cancels its scope on close", () =>
	Effect.acquireUseRelease(
		Effect.promise(() => mkdtemp(join(tmpdir(), "serakki-maintenance-cadence-"))),
		(root) =>
			Effect.gen(function* () {
				const first = yield* Deferred.make<void>();
				const second = yield* Deferred.make<void>();
				let reports = 0;
				const storage = yield* createInstallationStorageFx({
					installationsRoot: root,
					readCurrentHashesFx: () => Effect.succeed(new Set<string>()),
					reportMaintenanceFx: () =>
						Effect.gen(function* () {
							reports += 1;
							if (reports === 1) yield* Deferred.succeed(first, undefined);
							if (reports === 2) yield* Deferred.succeed(second, undefined);
						}),
				}).pipe(Effect.provide(NodeServices.layer));
				return yield* Effect.gen(function* () {
					yield* Effect.promise(() => writeInstallationFn(root));
					yield* storage.requestMaintenanceFx();
					yield* TestClock.adjust(1_000);
					expect(reports).toBe(0);
					yield* storage.startMaintenanceFx();
					yield* storage.startMaintenanceFx();
					yield* TestClock.adjust(29_999);
					expect(reports).toBe(0);
					yield* TestClock.adjust(1);
					yield* Deferred.await(first);
					yield* storage.requestMaintenanceFx();
					yield* TestClock.adjust(999);
					expect(reports).toBe(1);
					yield* storage.requestMaintenanceFx();
					yield* TestClock.adjust(999);
					expect(reports).toBe(1);
					yield* TestClock.adjust(1);
					yield* Deferred.await(second);
					yield* storage.requestMaintenanceFx();
					yield* storage.closeFx();
					yield* TestClock.adjust(600_000);
					expect(reports).toBe(2);
				}).pipe(Effect.ensuring(storage.closeFx().pipe(Effect.ignore)));
			}),
		(root) =>
			Effect.promise(() =>
				rm(root, {
					recursive: true,
					force: true,
				}),
			),
	),
);
