import { createFixtureFn } from "../ItemListView.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act, useState } from "react";
import { vi } from "vitest";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { FormSession } from "~/item-authoring/ui/FormSession";
import { IdentitySection } from "~/item-authoring/ui/IdentitySection";
import type { useFormController } from "~/item-authoring/ui/useFormController";
import { Overlay } from "~/ui/ui/Overlay";

// Media capabilities are unrelated; native fields, routed Form, Shell and navigation stay real.
vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: () => new Map(),
}));

export const mountFocusFormFn = async ({ invalidTitle = true } = {}) => {
	let current: useFormController.Output | undefined;
	let coverFn: (() => void) | undefined;
	const Content = ({ identity }: { readonly identity: boolean }) => {
		const session = useFormSession();
		current = session;
		return identity ? (
			<IdentitySection />
		) : (
			<session.form.AppField name="keywords">
				{(field) => <field.TextAreaField label="Keywords" />}
			</session.form.AppField>
		);
	};
	const View = () => {
		const project = useEditorProject();
		const { itemUid, sectionId } = useParams({
			strict: false,
		});
		const item = project.config.itemById.get(itemUid ?? "");
		if (item === undefined) throw new Error("Missing Item.");
		const section = readSectionIdFn(sectionId, "form");
		const [covered, setCoveredFn] = useState(false);
		coverFn = () => setCoveredFn(true);
		return (
			<>
				<FormSession
					key={item.uid}
					initialItem={item}
					isNew={false}
					sectionId={section}
				>
					<Content identity={section === "identity"} />
				</FormSession>
				{covered ? (
					<Overlay
						layer="confirmation"
						onCloseFn={() => setCoveredFn(false)}
					>
						<button data-action="foreground control">Foreground</button>
					</Overlay>
				) : null}
			</>
		);
	};
	const f = await createFixtureFn({
		initialPath: "/desktop/studio/view-a/editor/items/water/form/identity",
		formViewFn: () => <View />,
	});
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal("requestAnimationFrame", (frameFn: FrameRequestCallback) => frames.push(frameFn));
	vi.stubGlobal("cancelAnimationFrame", vi.fn());
	const readFn = () => {
		if (current === undefined) throw new Error("Item form missing.");
		return current;
	};
	const titleFn = () => {
		const title = f.host.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Item title missing.");
		return title;
	};
	const failSaveFn = async () => {
		await act(async () => readFn().saveFn());
		const frame = frames.at(-1);
		if (frame === undefined) throw new Error("Validation focus frame missing.");
		return frame;
	};
	if (invalidTitle) await act(async () => readFn().form.setFieldValue("title", ""));
	return {
		...f,
		readFn,
		titleFn,
		failSaveFn,
		frames,
		coverFormFn: async () => {
			await act(async () => coverFn?.());
			const control = f.host.querySelector<HTMLButtonElement>(
				'[data-action="foreground control"]',
			);
			if (control === null) throw new Error("Foreground missing.");
			return control;
		},
	};
};
