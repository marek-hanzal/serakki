import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { createScopedStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createScopedStudioMcpOwnershipFx";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHost,
	createProjectRepository,
	registerMcpCleanup,
} from "../http/support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("scoped Studio MCP ownership", () => {
	it("interrupts an in-flight tool before close settles", async () => {
		const repository = await createProjectRepository();
		let announceReadFn: () => void = () => undefined;
		const readStarted = new Promise<void>((resolveFn) => {
			announceReadFn = resolveFn;
		});
		let finalized = false;
		const blockingRepository: OwnedStudioProjectRepository = {
			...repository,
			writeProjectSnapshotFx: () => Effect.die("Unexpected native publication write."),
			readProjectSnapshotFx: () =>
				Effect.sync(announceReadFn).pipe(
					Effect.andThen(Effect.never),
					Effect.ensuring(Effect.sync(() => (finalized = true))),
				),
		};
		const host = await createMcpHost();
		const ownership = await Effect.runPromise(
			createScopedStudioMcpOwnershipFx({
				port: host.port,
				boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
				studio: {
					type: "ready",
					repository: blockingRepository,
				},
				notifyOverviewChangedFn: () => undefined,
				notifyProjectChangedFn: () => undefined,
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);
		host.attachFn(ownership);
		registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
		ownership.setProjectContextFn("blocked-project");
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(host.port);
		const call = client
			.callTool({
				name: "project",
				arguments: {},
			})
			.catch(() => undefined);

		await readStarted;
		await Effect.runPromise(ownership.closeFx);
		expect(finalized).toBe(true);
		await call;
	});
});
