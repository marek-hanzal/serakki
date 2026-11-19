// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import type { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import type { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { mountResourceFn } from "./ResourceDraftPublication.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		page?: ComponentProps<typeof StudioFormSectionPage>;
		title?: ComponentProps<typeof StudioTextControl>;
	} = {};
	return state;
});
vi.mock("~studio/studio-control/ui/StudioFormSectionPage", () => ({
	StudioFormSectionPage: (props: ComponentProps<typeof StudioFormSectionPage>) => {
		controls.page = props;
		return (
			<>
				<StudioDraftConflictDialog confirmation={props.confirmation} />
				{props.notice}
				{props.children}
			</>
		);
	},
}));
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
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~studio/authoring-session/ui/useResourceUrls", () => ({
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
	if (controls.page.draft !== undefined) throw new Error("Expected resource-owned actions.");
	return controls.page;
};
const editTitleFn = async (title: string) => {
	const control = controls.title;
	if (control === undefined) throw new Error("Missing resource title.");
	await act(async () => control.onChangeFn(title));
};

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
	const cancel = document.querySelector<HTMLButtonElement>(
		'[data-ui="StudioDraftConflictDialog"] button',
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
