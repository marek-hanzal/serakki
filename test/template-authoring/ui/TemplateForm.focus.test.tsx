// @vitest-environment jsdom
import { Effect } from "effect";
import { act, useState } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Overlay } from "~/ui/ui/Overlay";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { mountFormFn, projectFn, template } from "./TemplatePublication.test/fixture";

// Board media and gestures have their own suites; keep routed Form, fields and Overlay real.
vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFormFn>> | undefined;
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => fixture?.cleanupFn());
	fixture = undefined;
	vi.restoreAllMocks();
});
const titleFn = (host: HTMLElement) => {
	const field = host.querySelector<HTMLInputElement>(
		'[data-ui="TemplateForm"] input[type="text"]',
	);
	if (field === null) throw new Error("Missing Template title.");
	return field;
};
const editTitleFn = async (host: HTMLElement, value: string) => {
	const field = titleFn(host);
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
			field,
			value,
		);
		field.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};
const Confirmation = () => {
	const [open, setOpenFn] = useState(false);
	return (
		<>
			<button
				data-action="open confirmation"
				onClick={() => setOpenFn(true)}
			>
				Cover
			</button>
			{open ? (
				<Overlay
					layer="confirmation"
					onCloseFn={() => setOpenFn(false)}
				>
					<input
						name="confirmation"
						defaultValue="Upper draft"
					/>
					<button
						data-action="close confirmation"
						onClick={() => setOpenFn(false)}
					>
						Close
					</button>
				</Overlay>
			) : null}
		</>
	);
};
const clickFn = async (host: HTMLElement, action: string) => {
	const button = host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
	if (button === null) throw new Error(`Missing ${action}.`);
	await act(async () => {
		button.focus();
		button.click();
	});
};

it("keeps confirmation focus and both drafts when General mounts over a retained Board draft", async () => {
	const f = await mountFormFn({
		children: <Confirmation />,
	});
	fixture = f;
	expect(document.activeElement).toBe(titleFn(f.host));
	await editTitleFn(f.host, "Local Template draft");
	await f.sectionFn("board");
	await clickFn(f.host, "open confirmation");
	const upper = f.host.querySelector<HTMLInputElement>('input[name="confirmation"]');
	expect(document.activeElement).toBe(upper);
	await f.sectionFn("general");
	expect(document.activeElement).toBe(upper);
	expect(upper?.value).toBe("Upper draft");
	expect(titleFn(f.host).value).toBe("Local Template draft");
	expect(f.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await clickFn(f.host, "close confirmation");
	expect(document.activeElement).toBe(f.host.querySelector('[data-action="open confirmation"]'));
	expect(titleFn(f.host).value).toBe("Local Template draft");
	await clickFn(f.host, "save changes");
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	expect(f.replaceConfigFn.mock.calls[0]?.[0].config.templates?.[0]).toEqual({
		...template,
		title: "Local Template draft",
	});
});

it("focuses each uncovered General arrival without replay on draft edits or canonical publication", async () => {
	const f = await mountFormFn({
		children: <input name="destination" />,
	});
	fixture = f;
	await editTitleFn(f.host, "Kept draft");
	await f.sectionFn("board");
	await f.sectionFn("general");
	expect(document.activeElement).toBe(titleFn(f.host));
	const destination = f.host.querySelector<HTMLInputElement>('input[name="destination"]');
	destination?.focus();
	await f.publishFn(
		projectFn(2, [
			{
				...template,
				title: "Published title",
			},
		]),
	);
	expect(document.activeElement).toBe(destination);
	expect(titleFn(f.host).value).toBe("Kept draft");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});
