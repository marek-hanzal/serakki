import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { createScopedEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createScopedEditorMcpOwnershipFx";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHost,
	createProjectRepository,
	registerMcpCleanup,
} from "../http/support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("scoped Editor MCP ownership", () => {
	it("interrupts an in-flight tool before close settles", async () => {
		const repository = await createProjectRepository();
		let announceReadFn: () => void = () => undefined;
		const readStarted = new Promise<void>((resolveFn) => {
			announceReadFn = resolveFn;
		});
		let finalized = false;
		const blockingRepository: OwnedEditorProjectRepository = {
			...repository,
			readProjectFx: () =>
				Effect.sync(announceReadFn).pipe(
					Effect.andThen(Effect.never),
					Effect.ensuring(Effect.sync(() => (finalized = true))),
				),
		};
		const host = await createMcpHost();
		const ownership = await Effect.runPromise(
			createScopedEditorMcpOwnershipFx({
				port: host.port,
				boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
				editor: {
					type: "ready",
					repository: blockingRepository,
				},
				notifyOverviewChangedFn: () => undefined,
				notifyProjectChangedFn: () => undefined,
			}),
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
