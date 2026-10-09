import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createElectronEditorProjectHostFx } from "~/project-authoring/fx/createElectronEditorProjectHostFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const createApiFn = () => ({
	statusFn: vi.fn(async () => ({
		type: "ready" as const,
	})),
	refreshProjectFn: vi.fn(async () => ({
		type: "failure" as const,
		error: {
			operation: "refresh-project" as const,
			message: "Repository unavailable.",
		},
	})),
	importJsonDirectoryFn: vi.fn(async () => ({
		type: "success" as const,
		value: null,
	})),
	exportJsonDirectoryFn: vi.fn(async () => ({
		type: "success" as const,
		value: null,
	})),
	dismissInvalidProjectFn: vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	})),
	openProjectDirectoryFn: vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	})),
	onProjectChangedFn: vi.fn((_listenerFn: (projectId: string) => void) => () => undefined),
});

describe("createElectronEditorProjectHostFx", () => {
	it("constructs before preload exists and turns its unavailable request into typed failure", async () => {
		const readApiFn = vi.fn(() => {
			throw new Error("Preload not mounted.");
		});
		const host = Effect.runSync(createElectronEditorProjectHostFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();
		const error = await Effect.runPromise(Effect.flip(host.refreshProjectFx("project-one")));
		expect(error).toBeInstanceOf(ProjectRepositoryError);
		expect(error.operation).toBe("refresh-project");
	});

	it("rejects malformed refresh success before publishing a repository snapshot", async () => {
		const api = createApiFn();
		api.refreshProjectFn.mockResolvedValueOnce({
			type: "success",
			value: {
				revision: -1,
			},
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: A malformed native reply exercises runtime payload admission.
		} as never);
		const host = Effect.runSync(createElectronEditorProjectHostFx(() => api));
		const error = await Effect.runPromise(
			Effect.flip(
				host.refreshProjectFx("project-one", {
					allowProjectIdChange: false,
				}),
			),
		);
		expect(api.refreshProjectFn).toHaveBeenCalledExactlyOnceWith({
			projectId: "project-one",
			allowProjectIdChange: false,
		});
		expect(error).toMatchObject({
			operation: "refresh-project",
			message: "The editor project refresh response is invalid.",
		});
	});

	it("admits exact project identities and releases the native listener with its scope", async () => {
		const api = createApiFn();
		const listenerFn = vi.fn();
		const unsubscribeFn = vi.fn();
		api.onProjectChangedFn.mockImplementation((notifyFn) => {
			notifyFn("project-one");
			notifyFn("");
			return unsubscribeFn;
		});
		const host = Effect.runSync(createElectronEditorProjectHostFx(() => api));
		const scope = Effect.runSync(Scope.make());
		Effect.runSync(
			host
				.subscribeProjectChangesFx(listenerFn)
				.pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(listenerFn).toHaveBeenCalledExactlyOnceWith("project-one");
		expect(unsubscribeFn).not.toHaveBeenCalled();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(unsubscribeFn).toHaveBeenCalledOnce();
	});
});
