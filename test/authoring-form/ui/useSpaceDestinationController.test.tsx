// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { useSpaceDestinationController } from "~/authoring-form/ui/useSpaceDestinationController";

const source = vi.hoisted(() => {
	const templates: TemplateSchema.Type[] = [];
	return {
		projectId: "first",
		templates,
	};
});
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: source.projectId,
		config: {
			templates: source.templates,
		},
	}),
}));

const templateFn = (uid: string): TemplateSchema.Type => ({
	uid,
	title: uid,
	width: 2,
	height: 2,
	board: [],
});

it("retains the controlled destination and chooses defaults only from the current project on an explicit kind change", async () => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	const host = document.createElement("div");
	const root = createRoot(host);
	const onChangeFn = vi.fn();
	let output: useSpaceDestinationController.Output | undefined;
	const Surface = ({ value }: { readonly value: SpaceDestinationSchema.Type }) => {
		output = useSpaceDestinationController({
			value,
			onChangeFn,
		});
		return null;
	};
	const readFn = () => {
		if (output === undefined) throw new Error("Missing destination controller.");
		return output;
	};
	const renderFn = (value: SpaceDestinationSchema.Type) =>
		act(async () => root.render(<Surface value={value} />));
	source.templates = [
		templateFn("old-default"),
	];
	try {
		await renderFn({
			type: "inventory",
			templateUid: "draft-template",
		});
		source.projectId = "second";
		source.templates = [
			templateFn("current-default"),
		];
		await renderFn({
			type: "inventory",
			templateUid: "draft-template",
		});
		expect(onChangeFn).not.toHaveBeenCalled();
		expect(readFn().templates[0]?.uid).toBe("current-default");
		readFn().changeKindFn("inventory");
		expect(onChangeFn).toHaveBeenLastCalledWith({
			type: "inventory",
			templateUid: "draft-template",
		});

		onChangeFn.mockClear();
		await renderFn(17);
		expect(onChangeFn).not.toHaveBeenCalled();
		readFn().changeKindFn("inventory");
		expect(onChangeFn).toHaveBeenLastCalledWith({
			type: "inventory",
			templateUid: "current-default",
		});
		await renderFn(17);
		expect(readFn().kind).toBe("exact");
		readFn().changeKindFn("exact");
		expect(onChangeFn).toHaveBeenLastCalledWith(17);
	} finally {
		await act(async () => root.unmount());
	}
});
