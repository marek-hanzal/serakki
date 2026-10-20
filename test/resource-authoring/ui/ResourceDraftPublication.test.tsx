// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { EditorDraftConflictDialog } from "~/authoring-session/ui/EditorDraftConflictDialog";
import type { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import type { EditorTextControl } from "~/editor-control/ui/EditorTextControl";
import { mountResourceFn } from "./ResourceDraftPublication.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		page?: ComponentProps<typeof EditorFormSectionPage>;
		title?: ComponentProps<typeof EditorTextControl>;
	} = {};
	return state;
});
vi.mock("~/editor-control/ui/EditorFormSectionPage", () => ({
	EditorFormSectionPage: (props: ComponentProps<typeof EditorFormSectionPage>) => {
		controls.page = props;
		return (
			<>
				<EditorDraftConflictDialog confirmation={props.confirmation} />
				{props.notice}
				{props.children}
			</>
		);
	},
}));
vi.mock("~/editor-control/ui/EditorTextControl", () => ({
	EditorTextControl: (props: ComponentProps<typeof EditorTextControl>) => {
		controls.title = props;
		return (
			<input
				value={props.value}
				readOnly
			/>
		);
	},
}));
vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: () => new Map(),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountResourceFn>> | undefined;
afterEach(async () => {
	await fixture?.cleanupFn();
	vi.restoreAllMocks();
	fixture = undefined;
	controls.page = undefined;
	controls.title = undefined;
});
const pageFn = () => {
	if (controls.page === undefined) throw new Error("Missing resource edit actions.");
	return controls.page;
};
const editTitleFn = async (title: string) => {
	const control = controls.title;
	if (control === undefined) throw new Error("Missing resource title.");
	await act(async () => control.onChangeFn(title));
};

it("keeps a rejected audio metadata draft editable and clears its session error on the next edit", async () => {
	fixture = await mountResourceFn("music");
	const originalPath = fixture.router.state.location.pathname;
	await editTitleFn("Local title");
	fixture.writeFn.mockRejectedValueOnce(new Error("Metadata write unavailable."));
	await act(async () => expect(await pageFn().saveFn()).toBe(false));
	expect(pageFn().error).toBeDefined();
	expect(pageFn().saving).toBe(false);
	expect(controls.title?.value).toBe("Local title");
	expect(fixture.router.state.location.pathname).toBe(originalPath);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await editTitleFn("Revised local title");
	expect(pageFn().error).toBeUndefined();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
});

it("claims one metadata save before React commits, locks the draft and settles its write after retirement", async () => {
	fixture = await mountResourceFn("music");
	await editTitleFn("Accepted title");
	const writeFn = fixture.writeFn.getMockImplementation();
	if (writeFn === undefined) throw new Error("Missing metadata write capability.");
	let releaseFn!: () => void;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const settledFn = vi.fn();
	fixture.writeFn.mockImplementationOnce(async (request) => {
		await gate;
		const result = await writeFn(request);
		settledFn();
		return result;
	});
	const originalPath = fixture.router.state.location.pathname;
	let saving: Promise<boolean> | undefined;
	try {
		await act(async () => {
			saving = pageFn().saveFn();
			expect(await pageFn().saveFn()).toBe(false);
			controls.title?.onChangeFn("Unaccepted edit");
			await pageFn().discardFn();
		});
		expect(fixture.writeFn).toHaveBeenCalledOnce();
		expect(pageFn().saving).toBe(true);
		expect(controls.title?.value).toBe("Accepted title");
		expect(fixture.router.state.location.pathname).toBe(originalPath);
		await fixture.unmountFn();
		releaseFn();
		expect(await saving).toBe(false);
		expect(settledFn).toHaveBeenCalledOnce();
		expect(fixture.router.state.location.pathname).toBe(originalPath);
	} finally {
		releaseFn();
		await saving;
	}
});

it("keeps whitespace while typing an audio name but never revives it after canonical replacement", async () => {
	fixture = await mountResourceFn("sfx");
	await editTitleFn("Recording ");
	expect(controls.title?.value).toBe("Recording ");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	await editTitleFn("Recording remix");
	expect(controls.title?.value).toBe("Recording remix");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await editTitleFn("Recording");
	await editTitleFn("Recording ");
	await fixture.publishFn("Peer recording");
	expect(controls.title?.value).toBe("Peer recording");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	await fixture.publishFn("Recording");
	expect(controls.title?.value).toBe("Recording");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("pins a same-turn audio edit until explicit revert, then saves against current metadata", async () => {
	fixture = await mountResourceFn("music");
	await act(async () => {
		controls.title?.onChangeFn("Local title");
		await fixture?.publishFn("Peer recording");
	});
	expect(controls.title?.value).toBe("Local title");
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = pageFn().saveFn();
	});
	expect(fixture.writeFn).not.toHaveBeenCalled();
	const cancel = fixture.host.querySelector<HTMLButtonElement>(
		'[data-ui="EditorDraftConflictDialog"] button',
	);
	if (cancel === null) throw new Error("Missing audio conflict confirmation.");
	await act(async () => cancel.click());
	expect(await saving).toBe(false);
	await editTitleFn("Recording");
	expect(controls.title?.value).toBe("Peer recording");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	vi.spyOn(fixture.router, "commitLocation").mockResolvedValue(undefined);
	await editTitleFn("Fresh title");
	await act(async () => expect(await pageFn().saveFn()).toBe(true));
	expect(fixture.writeFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			title: "Fresh title",
		}),
	);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("projects accepted normalized audio metadata and later publication while terminal navigation waits", async () => {
	fixture = await mountResourceFn("music");
	let releaseFn!: () => void;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const navigateFn = vi
		.spyOn(fixture.router, "commitLocation")
		.mockImplementation(async () => gate);
	await editTitleFn("  Accepted title  ");
	let saving!: Promise<boolean>;
	try {
		await act(async () => {
			saving = pageFn().saveFn();
		});
		expect(navigateFn).toHaveBeenCalledOnce();
		expect(controls.title?.value).toBe("Accepted title");
		expect(pageFn().saving).toBe(false);
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
		await fixture.publishFn("Publication after accepted save");
		expect(controls.title?.value).toBe("Publication after accepted save");
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	} finally {
		releaseFn();
	}
	expect(await saving).toBe(true);
});

it.each([
	"artwork",
	"image",
	"music",
	"sfx",
] as const)(
	"keeps the %s draft and original write condition through canonical update and deletion until explicit discard",
	async (type) => {
		fixture = await mountResourceFn(type);
		await fixture.publishFn("Pristine publication");
		expect(controls.title?.value).toBe("Pristine publication");
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
		await editTitleFn("Local title");
		await fixture.publishFn("Remote update");
		expect(controls.title?.value).toBe("Local title");
		let saving: Promise<boolean> | undefined;
		await act(async () => {
			saving = pageFn().saveFn();
		});
		const cancel = fixture.host.querySelector<HTMLButtonElement>(
			'[data-ui="EditorDraftConflictDialog"] button',
		);
		if (cancel === null) throw new Error("Missing conflict confirmation.");
		await act(async () => cancel.click());
		expect(await saving).toBe(false);
		expect(fixture.writeFn).not.toHaveBeenCalled();
		const writes = fixture.writeFn.mock.calls.length;
		await fixture.publishFn();
		expect(controls.title?.value).toBe("Local title");
		expect(fixture.host.querySelector('[data-ui="EditorDraftUnavailable"]')).not.toBeNull();
		expect(pageFn().saveEnabled).toBe(false);
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
		await act(async () => expect(await pageFn().saveFn()).toBe(false));
		expect(fixture.writeFn).toHaveBeenCalledTimes(writes);
		expect(controls.title?.value).toBe("Local title");
		const decision = fixture.owner.requestLeaveFn();
		await vi.waitFor(() => {
			expect(fixture?.owner.getSnapshotFn().promptOpen).toBe(true);
			expect(fixture?.owner.getSnapshotFn().canSave).toBe(false);
		});
		await act(async () => fixture?.owner.decideFn("cancel"));
		expect(await decision).toBe(false);
		await act(async () => pageFn().discardFn());
		expect(fixture.router.state.location.pathname).toBe(fixture.collectionPath);
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	},
);

it.each([
	"artwork",
	"music",
] as const)(
	"allows a pristine externally deleted %s to disappear without a dirty session",
	async (type) => {
		fixture = await mountResourceFn(type);
		await fixture.publishFn();
		expect(fixture.host.querySelector("input")).toBeNull();
		expect(fixture.host.querySelector('[data-ui="EditorDraftUnavailable"]')).toBeNull();
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
		expect(fixture.writeFn).not.toHaveBeenCalled();
	},
);

it.each([
	"artwork",
	"image",
	"music",
	"sfx",
] as const)("confirms a fresh %s save through the registered navigation session", async (type) => {
	fixture = await mountResourceFn(type);
	await editTitleFn("Confirmed local title");
	await fixture.publishFn("Agent title");
	const leaving = fixture.owner.requestLeaveFn();
	await vi.waitFor(() => expect(fixture?.owner.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => {
		void fixture?.owner.decideFn("save");
	});
	const save = Array.from(
		fixture.host.querySelectorAll<HTMLButtonElement>(
			'[data-ui="EditorDraftConflictDialog"] button',
		),
	).find((button) => button.textContent === "Save");
	if (save === undefined) throw new Error("Missing conflict Save.");
	await act(async () => save.click());
	expect(await leaving).toBe(true);
	expect(fixture.writeFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
		}),
	);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});
