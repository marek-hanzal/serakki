import { EventEmitter } from "node:events";
import type { IpcMainInvokeEvent, WebContents } from "electron";
import { Effect } from "effect";
import { vi } from "vitest";

import { ElectronMainError } from "~electron/main/ElectronMainError";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";

export const createEvent = () => {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: This headless IPC fixture needs an EventEmitter sender; native WebContents cannot be constructed in this test process.
	const sender = new EventEmitter() as WebContents;
	Object.assign(sender, {
		isDestroyed: vi.fn(() => false),
	});
	return {
		event: {
			sender,
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked handler reads only the synthetic sender from this native event boundary.
		} as IpcMainInvokeEvent,
		sender,
	};
};

export const createTrustedRenderer = (trusted = true): TrustedRenderer => ({
	isTrustedUrlFn: () => trusted,
	isTrustedIpcSenderFn: () => trusted,
	assertTrustedIpcSenderFx: () =>
		trusted
			? Effect.void
			: Effect.fail(
					new ElectronMainError({
						operation: "authorize MCP context test renderer",
						cause: "untrusted",
					}),
				),
	registerWindowFx: () => Effect.void,
});

export const createOwnership = (localReady = false): ServerOwnership => {
	let projectContext: string | undefined;
	const overview = {
		port: 32_310,
		remotePassword: "serakki_mcp_fixture",
		local: localReady
			? {
					type: "ready" as const,
				}
			: {
					type: "inactive" as const,
				},
		remote: {
			type: "inactive" as const,
		},
	};
	return {
		handleRequestFn: () => false,
		readLocalStatusFn: () => ({
			type: "inactive",
		}),
		readOverviewFx: Effect.succeed(overview),
		publishOverviewFx: Effect.void,
		configureFx: vi.fn(() => Effect.succeed(overview)),
		startLocalFx: Effect.succeed({
			overview,
		}),
		stopLocalFx: Effect.succeed({
			overview,
		}),
		startRemoteFx: Effect.succeed({
			overview,
		}),
		stopRemoteFx: Effect.succeed({
			overview,
		}),
		resetRemoteAuthFx: Effect.succeed({
			overview,
		}),
		readProjectContextFn: () => projectContext,
		setProjectContextFn: vi.fn((projectId) => {
			projectContext = projectId;
		}),
		clearProjectContextFn: vi.fn((projectId) => {
			if (projectContext === projectId) projectContext = undefined;
		}),
		resetProjectContextFn: vi.fn(() => {
			projectContext = undefined;
		}),
		closeFx: Effect.void,
		closeSyncFn: vi.fn(),
	};
};
