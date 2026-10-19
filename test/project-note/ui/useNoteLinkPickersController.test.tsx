// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useNoteLinkPickersController } from "~/project-note/ui/useNoteLinkPickersController";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

let project: ProjectPayloadSchema.Type;
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("admits only existing, unlinked references while the parent draft can accept them", async () => {
	project = boardSpaceProject;
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const itemChangeFn = vi.fn();
	const resourceChangeFn = vi.fn();
	let output: useNoteLinkPickersController.Output | undefined;
	const Probe = ({
		itemUids,
		resourceUids,
		disabled,
	}: {
		readonly itemUids: readonly string[];
		readonly resourceUids: readonly string[];
		readonly disabled: boolean;
	}) => {
		output = useNoteLinkPickersController({
			itemUids,
			resourceUids,
			disabled,
			onItemUidsChangeFn: itemChangeFn,
			onResourceUidsChangeFn: resourceChangeFn,
		});
		return null;
	};
	const readOutputFn = () => {
		if (output === undefined) throw new Error("Missing Note reference controller.");
		return output;
	};
	try {
		await act(async () =>
			root.render(
				<Probe
					itemUids={[]}
					resourceUids={[]}
					disabled={false}
				/>,
			),
		);
		readOutputFn().addItemFn("missing");
		readOutputFn().addResourceFn("missing");
		expect(itemChangeFn).not.toHaveBeenCalled();
		expect(resourceChangeFn).not.toHaveBeenCalled();
		readOutputFn().addItemFn("water");
		readOutputFn().addResourceFn("hero");
		expect(itemChangeFn).toHaveBeenLastCalledWith([
			"water",
		]);
		expect(resourceChangeFn).toHaveBeenLastCalledWith([
			"hero",
		]);
		itemChangeFn.mockClear();
		resourceChangeFn.mockClear();
		await act(async () =>
			root.render(
				<Probe
					itemUids={[
						"water",
					]}
					resourceUids={[
						"hero",
					]}
					disabled={false}
				/>,
			),
		);
		const water = project.config.itemById.get("water");
		const hero = project.resources.find(({ uid }) => uid === "hero");
		if (water === undefined || hero === undefined)
			throw new Error("Missing Note reference fixtures.");
		expect(readOutputFn().includeItemFn(water)).toBe(false);
		expect(readOutputFn().includeResourceFn(hero)).toBe(false);
		readOutputFn().addItemFn("water");
		readOutputFn().addResourceFn("hero");
		expect(itemChangeFn).not.toHaveBeenCalled();
		expect(resourceChangeFn).not.toHaveBeenCalled();

		await act(async () =>
			root.render(
				<Probe
					itemUids={[]}
					resourceUids={[]}
					disabled={true}
				/>,
			),
		);
		readOutputFn().addItemFn("water");
		readOutputFn().addResourceFn("hero");
		expect(itemChangeFn).not.toHaveBeenCalled();
		expect(resourceChangeFn).not.toHaveBeenCalled();
		project = {
			...project,
			projectId: "next",
			resources: [],
			config: {
				...project.config,
				itemById: new Map(),
			},
		};
		await act(async () =>
			root.render(
				<Probe
					itemUids={[]}
					resourceUids={[]}
					disabled={false}
				/>,
			),
		);
		readOutputFn().addItemFn("water");
		readOutputFn().addResourceFn("hero");
		expect(itemChangeFn).not.toHaveBeenCalled();
		expect(resourceChangeFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
