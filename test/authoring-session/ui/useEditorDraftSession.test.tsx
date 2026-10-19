// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.unstubAllGlobals();
});

const mountFn = async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const host = document.createElement("div");
	const root = createRoot(host);
	let props: useEditorDraftSession.Props<number> = {
		identity: "project:item",
		token: 1,
		dirty: false,
		pending: false,
	};
	let session: useEditorDraftSession.Output<number> | undefined;
	const Probe = () => {
		session = useEditorDraftSession(props);
		return null;
	};
	const renderFn = async (next: Partial<typeof props>) => {
		props = {
			...props,
			...next,
		};
		await act(async () => root.render(<Probe />));
	};
	const readFn = () => {
		if (session === undefined) throw new Error("Draft not mounted.");
		return session;
	};
	cleanups.push(async () => act(async () => root.unmount()));
	await renderFn({});
	return {
		renderFn,
		readFn,
		unmountFn: () => act(async () => root.render(null)),
	};
};

it("pins freshness while dirty, pending or deleted and adopts it after explicit discard", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		token: 2,
	});
	expect(fixture.readFn().expectedTokenRef.current).toBe(2);
	await fixture.renderFn({
		dirty: true,
		token: 3,
	});
	expect(fixture.readFn().retainDraft).toBe(true);
	expect(fixture.readFn().expectedTokenRef.current).toBe(2);
	await fixture.renderFn({
		dirty: false,
		pending: true,
		token: 4,
	});
	expect(fixture.readFn().expectedTokenRef.current).toBe(2);
	await fixture.renderFn({
		pending: false,
		missing: true,
		token: 5,
	});
	expect(fixture.readFn().canSave).toBe(false);
	expect(fixture.readFn().expectedTokenRef.current).toBe(2);
	fixture.readFn().resetFn();
	expect(fixture.readFn().expectedTokenRef.current).toBe(5);
	expect(fixture.readFn().isDirtyFn()).toBe(false);
});

it("keeps an admitted Save current through publication but retires completion after discard", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
		pending: true,
	});
	const isCurrentFn = fixture.readFn().captureFn();
	await fixture.renderFn({
		token: 2,
	});
	expect(isCurrentFn()).toBe(true);
	fixture.readFn().settleFn(2);
	expect(fixture.readFn().expectedTokenRef.current).toBe(2);
	expect(fixture.readFn().isDirtyFn()).toBe(false);
	expect(isCurrentFn()).toBe(true);
	fixture.readFn().resetFn();
	await fixture.renderFn({
		dirty: true,
		pending: false,
	});
	expect(isCurrentFn()).toBe(false);
	expect(fixture.readFn().isDirtyFn()).toBe(true);
});

it("retires callbacks when identity changes or the mounted draft leaves", async () => {
	const fixture = await mountFn();
	const oldIdentityFn = fixture.readFn().captureFn();
	await fixture.renderFn({
		identity: "project:other",
		token: 8,
		dirty: true,
	});
	expect(oldIdentityFn()).toBe(false);
	expect(fixture.readFn().expectedTokenRef.current).toBe(8);
	const leftFn = fixture.readFn().captureFn();
	await fixture.unmountFn();
	expect(leftFn()).toBe(false);
});

it("keeps the pinned token on Cancel and admits only the explicitly confirmed fresh snapshot", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
		token: 2,
	});
	const writeFn = vi.fn(async (source: { token: number; value: string }) => source.value);
	const props = {
		source: {
			token: 2,
			value: "published",
		},
		readSourceFn: async () => ({
			token: 3,
			value: "fresh",
		}),
		writeFn,
	};
	let saving: Promise<useEditorDraftSession.SaveResult<string>> | undefined;
	await act(async () => {
		saving = fixture.readFn().saveWithConfirmationFn(props);
	});
	await act(async () => fixture.readFn().confirmation?.cancelFn());
	expect(await saving).toEqual({
		saved: false,
	});
	expect(writeFn).not.toHaveBeenCalled();
	expect(fixture.readFn().expectedTokenRef.current).toBe(1);
	expect(fixture.readFn().isDirtyFn()).toBe(true);
	await act(async () => {
		saving = fixture.readFn().saveWithConfirmationFn(props);
	});
	await act(async () => fixture.readFn().confirmation?.saveFn());
	expect(await saving).toEqual({
		saved: true,
		value: "fresh",
	});
	expect(writeFn).toHaveBeenCalledExactlyOnceWith({
		token: 3,
		value: "fresh",
	});
});

it("requires a new confirmation when a confirmed write loses another revision race", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
	});
	const conflict = new ProjectRepositoryError({
		operation: "replace-config",
		reason: "revision-conflict",
		message: "Changed.",
	});
	const writeFn = vi.fn(async ({ token }: { token: number; value: number }) => {
		if (token < 3) throw conflict;
		return token;
	});
	let revision = 1;
	let saving: Promise<useEditorDraftSession.SaveResult<number>> | undefined;
	await act(async () => {
		saving = fixture.readFn().saveWithConfirmationFn({
			source: {
				token: 1,
				value: 1,
			},
			readSourceFn: async () => ({
				token: ++revision,
				value: revision,
			}),
			writeFn,
		});
	});
	expect(writeFn).toHaveBeenCalledTimes(1);
	await act(async () => fixture.readFn().confirmation?.saveFn());
	expect(writeFn).toHaveBeenCalledTimes(2);
	expect(fixture.readFn().confirmation).toBeDefined();
	await act(async () => fixture.readFn().confirmation?.saveFn());
	expect(await saving).toEqual({
		saved: true,
		value: 3,
	});
	expect(writeFn.mock.calls.map(([source]) => source.token)).toEqual([
		1,
		2,
		3,
	]);
});

it.each([
	"discard",
	"identity",
	"unmount",
	"missing",
] as const)("cancels a pending conflict decision after %s", async (retirement) => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
		token: 2,
	});
	const writeFn = vi.fn(async () => true);
	let saving: Promise<useEditorDraftSession.SaveResult<boolean>> | undefined;
	await act(async () => {
		saving = fixture.readFn().saveWithConfirmationFn({
			source: {
				token: 2,
				value: 2,
			},
			readSourceFn: async () => ({
				token: 2,
				value: 2,
			}),
			writeFn,
		});
	});
	expect(fixture.readFn().confirmation).toBeDefined();
	if (retirement === "discard") await act(async () => fixture.readFn().resetFn());
	else if (retirement === "identity")
		await fixture.renderFn({
			identity: "other",
		});
	else if (retirement === "unmount") await fixture.unmountFn();
	else
		await fixture.renderFn({
			missing: true,
		});
	expect(await saving).toEqual({
		saved: false,
	});
	expect(writeFn).not.toHaveBeenCalled();
});

it("surfaces a failed fresh read without losing the draft or retrying a write", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
		token: 2,
	});
	const error = new Error("Project unavailable.");
	const writeFn = vi.fn(async () => true);
	await act(async () => {
		await expect(
			fixture.readFn().saveWithConfirmationFn({
				source: {
					token: 2,
					value: 2,
				},
				readSourceFn: async () => {
					throw error;
				},
				writeFn,
			}),
		).rejects.toBe(error);
	});
	expect(fixture.readFn().error).toBe(error);
	expect(fixture.readFn().isDirtyFn()).toBe(true);
	expect(writeFn).not.toHaveBeenCalled();
});

it("does not let a retired conflict dialog decide a newer request", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
		token: 2,
	});
	const writeFn = vi.fn(async () => true);
	const props = {
		source: {
			token: 2,
			value: 2,
		},
		readSourceFn: async () => ({
			token: 2,
			value: 2,
		}),
		writeFn,
	};
	let first: Promise<useEditorDraftSession.SaveResult<boolean>> | undefined;
	await act(async () => {
		first = fixture.readFn().saveWithConfirmationFn(props);
	});
	const previous = fixture.readFn().confirmation;
	if (previous === undefined) throw new Error("Missing first conflict request.");
	await act(async () => previous.cancelFn());
	expect(await first).toEqual({
		saved: false,
	});
	let second: Promise<useEditorDraftSession.SaveResult<boolean>> | undefined;
	await act(async () => {
		second = fixture.readFn().saveWithConfirmationFn(props);
	});
	const current = fixture.readFn().confirmation;
	if (current === undefined) throw new Error("Missing successor conflict request.");
	await act(async () => previous.saveFn());
	expect(writeFn).not.toHaveBeenCalled();
	expect(fixture.readFn().confirmation).toBe(current);
	await act(async () => current.cancelFn());
	expect(await second).toEqual({
		saved: false,
	});
});

it("does not reopen conflict admission when deletion arrives during a fresh read", async () => {
	const fixture = await mountFn();
	await fixture.renderFn({
		dirty: true,
		token: 2,
	});
	let resolveReadFn: ((source: { token: number; value: number }) => void) | undefined;
	const freshRead = new Promise<{
		token: number;
		value: number;
	}>((resolveFn) => {
		resolveReadFn = resolveFn;
	});
	const writeFn = vi.fn(async () => true);
	let saving: Promise<useEditorDraftSession.SaveResult<boolean>> | undefined;
	await act(async () => {
		saving = fixture.readFn().saveWithConfirmationFn({
			source: {
				token: 2,
				value: 2,
			},
			readSourceFn: () => freshRead,
			writeFn,
		});
	});
	await fixture.renderFn({
		missing: true,
	});
	await act(async () =>
		resolveReadFn?.({
			token: 2,
			value: 2,
		}),
	);
	expect(fixture.readFn().confirmation).toBeUndefined();
	expect(writeFn).not.toHaveBeenCalled();
	expect(await saving).toEqual({
		saved: false,
	});
	expect(fixture.readFn().isDirtyFn()).toBe(true);
});

it.each([
	"source read",
	"conflict confirmation",
])("does not admit an Exit-retired user Save after awaiting %s", async (boundary) => {
	const f = await mountFn();
	await f.renderFn({
		dirty: true,
		token: 2,
	});
	let allowed = true;
	const read = Promise.withResolvers<void>();
	const writeFn = vi.fn(async () => "saved");
	let saving: Promise<useEditorDraftSession.SaveResult<string>> | undefined;
	try {
		await act(async () => {
			saving = f.readFn().saveWithConfirmationFn({
				source: {
					token: 2,
					value: "original",
				},
				canAdmitFn: () => allowed,
				readSourceFn: async () => {
					await read.promise;
					return {
						token: 2,
						value: "fresh",
					};
				},
				writeFn,
			});
		});
		if (boundary === "conflict confirmation") {
			await act(async () => read.resolve());
			expect(f.readFn().confirmation).toBeDefined();
		}
		allowed = false;
		await act(async () => {
			read.resolve();
			f.readFn().confirmation?.saveFn();
			expect(await saving).toEqual({
				saved: false,
			});
		});
		expect(writeFn).not.toHaveBeenCalled();
		expect(f.readFn().isDirtyFn()).toBe(true);
	} finally {
		read.resolve();
		f.readFn().confirmation?.cancelFn();
		await saving;
	}
});

it("settles an accepted write even when Exit retires the initiating user admission", async () => {
	const f = await mountFn();
	await f.renderFn({
		dirty: true,
	});
	let allowed = true;
	const gate = Promise.withResolvers<string>();
	const writeFn = vi.fn(() => gate.promise);
	let saving: Promise<useEditorDraftSession.SaveResult<string>> | undefined;
	try {
		await act(async () => {
			saving = f.readFn().saveWithConfirmationFn({
				source: {
					token: 1,
					value: "draft",
				},
				canAdmitFn: () => allowed,
				readSourceFn: async () => ({
					token: 1,
					value: "draft",
				}),
				writeFn,
			});
		});
		expect(writeFn).toHaveBeenCalledOnce();
		allowed = false;
		await act(async () => {
			gate.resolve("committed");
			expect(await saving).toEqual({
				saved: true,
				value: "committed",
			});
		});
	} finally {
		gate.resolve("committed");
		await saving;
	}
});
