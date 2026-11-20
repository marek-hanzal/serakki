// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { mountResourceFn } from "./StudioResourceMetadataEdit.lifecycle.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		title?: ComponentProps<typeof StudioTextControl>;
	} = {};
	return state;
});
vi.mock("~studio/studio-control/ui/StudioTextControl", () => ({
	StudioTextControl: (props: ComponentProps<typeof StudioTextControl>) => {
		controls.title = props;
		return (
			<input
				value={props.value}
				readOnly
			/>
		);
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountResourceFn>> | undefined;
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
	controls.title = undefined;
});

const buttonFn = (host: HTMLElement, label: string) => {
	const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(
		(candidate) => candidate.textContent === label,
	);
	if (button === undefined) throw new Error(`Missing ${label} button.`);
	return button;
};

it("keeps conflict Save usable outside the locked native form body", async () => {
	fixture = await mountResourceFn();
	const title = controls.title;
	if (title === undefined) throw new Error("Missing title control.");
	await act(async () => title.onChangeFn("Local title"));
	await fixture.publishFn("Agent title");
	const headerSave = buttonFn(fixture.host, "Save");
	await act(async () => headerSave.click());
	const modal = document.querySelector<HTMLElement>('[data-ui="StudioDraftConflictDialog"]');
	if (modal === null) throw new Error("Missing conflict decision.");
	expect(headerSave.disabled).toBe(true);
	expect(fixture.host.querySelector("input")?.closest("fieldset:disabled[inert]")).not.toBeNull();
	expect(modal.closest("fieldset:disabled[inert]")).toBeNull();
	const decisionButton = buttonFn(modal, "Save");
	expect(decisionButton.matches(":disabled")).toBe(false);
	await act(async () => decisionButton.click());
	expect(document.querySelector('[data-ui="StudioDraftConflictDialog"]')).toBeNull();
	expect(fixture.writeFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			title: "Local title",
		}),
	);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("claims one metadata save before React commits, locks the draft and settles its write after retirement", async () => {
	fixture = await mountResourceFn();
	const f = fixture;
	await act(async () => controls.title?.onChangeFn("Accepted title"));
	const writeFn = f.writeFn.getMockImplementation();
	if (writeFn === undefined) throw new Error("Missing metadata write capability.");
	const gate = Promise.withResolvers<void>();
	const settledFn = vi.fn();
	f.writeFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		const result = await writeFn(request);
		settledFn();
		return result;
	});
	const originalPath = f.router.state.location.pathname;
	const save = buttonFn(f.host, "Save");
	try {
		await act(async () => {
			save.click();
			save.click();
			controls.title?.onChangeFn("Unaccepted edit");
			buttonFn(f.host, "Discard").click();
		});
		expect(f.writeFn).toHaveBeenCalledOnce();
		expect(save.disabled).toBe(true);
		expect(controls.title?.value).toBe("Accepted title");
		expect(f.router.state.location.pathname).toBe(originalPath);
		await f.unmountFn();
		gate.resolve();
		await vi.waitFor(() => expect(settledFn).toHaveBeenCalledOnce());
		expect(f.router.state.location.pathname).toBe(originalPath);
	} finally {
		gate.resolve();
	}
});

it("retains a mounted title draft after deletion without admitting Save", async () => {
	fixture = await mountResourceFn();
	const f = fixture;
	await act(async () => controls.title?.onChangeFn("Unsaved recording name"));
	const input = f.host.querySelector("input");
	await f.publishFn();
	expect(f.host.querySelector("input")).toBe(input);
	expect(controls.title?.value).toBe("Unsaved recording name");
	expect(f.host.querySelector('[data-ui="StudioDraftUnavailable"]')).not.toBeNull();
	const save = buttonFn(f.host, "Save");
	expect(save.disabled).toBe(true);
	const originalPath = f.router.state.location.pathname;
	await act(async () => save.click());
	expect(f.writeFn).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe(originalPath);
});

it("pins a same-turn title edit until it is typed back, then saves against current metadata", async () => {
	fixture = await mountResourceFn();
	const f = fixture;
	await act(async () => {
		controls.title?.onChangeFn("Local title");
		await f.publishFn("Peer recording");
	});
	expect(controls.title?.value).toBe("Local title");
	await act(async () => controls.title?.onChangeFn("Recording"));
	expect(controls.title?.value).toBe("Peer recording");
	expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
	vi.spyOn(f.router, "commitLocation").mockResolvedValue(undefined);
	await act(async () => controls.title?.onChangeFn("Fresh title"));
	await act(async () => {
		buttonFn(f.host, "Save").click();
		await vi.waitFor(() => expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false));
	});
	expect(f.writeFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			title: "Fresh title",
		}),
	);
});

it("projects the accepted normalized title and a later publication while its return navigation waits", async () => {
	fixture = await mountResourceFn();
	const f = fixture;
	const navigation = Promise.withResolvers<void>();
	const commit = vi
		.spyOn(f.router, "commitLocation")
		.mockImplementation(() => navigation.promise);
	await act(async () => controls.title?.onChangeFn("  Accepted title  "));
	try {
		await act(async () => {
			buttonFn(f.host, "Save").click();
			await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
		});
		expect(controls.title?.value).toBe("Accepted title");
		expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
		await f.publishFn("Publication after accepted save");
		expect(controls.title?.value).toBe("Publication after accepted save");
		expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
	} finally {
		navigation.resolve();
	}
});

it("retires View and Delete shortcuts while a navigation to Edit is pending", async () => {
	const gate = Promise.withResolvers<void>();
	const editLoaderFn = vi.fn(() => gate.promise);
	fixture = await mountResourceFn({
		section: "view",
		editLoaderFn,
	});
	const f = fixture;
	const pressFn = (key: string) =>
		document.body.dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
			}),
		);
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => pressFn("v"));
	expect(navigate).toHaveBeenCalledOnce();
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: f.router.state.location.pathname.replace("/view", "/edit"),
			});
			await vi.waitFor(() => expect(editLoaderFn).toHaveBeenCalled());
		});
		navigate.mockClear();
		await act(async () => pressFn("d"));
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await act(async () => {
			await pending;
		});
	}
});
