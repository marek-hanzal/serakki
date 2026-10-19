// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useEditorAudioResourceListController } from "~/audio-authoring/ui/useEditorAudioResourceListController";

const resources = [
	"first",
	"second",
].map((uid) => ({
	uid,
	title: uid,
	type: "sfx" as const,
	size: 1,
	version: "1",
}));
const List = (props: useEditorAudioResourceListController.Props) => {
	const { selectedRowRef, dragStartFn, dragEndFn } = useEditorAudioResourceListController(props);
	return (
		<ul>
			{props.resources.map(({ uid }) => (
				<li
					key={uid}
					data-uid={uid}
					draggable
					ref={props.revealedResource?.id === uid ? selectedRowRef : undefined}
					onDragStart={(event) => dragStartFn(event, uid)}
					onDragEnd={dragEndFn}
				/>
			))}
		</ul>
	);
};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
});

it("reveals a requested row when filters admit it and repeats a fresh reveal of the same resource", async () => {
	const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
	const scrollFn = vi.fn();
	Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
		configurable: true,
		value: scrollFn,
	});
	const revealedResource = {
		id: "second",
	};
	try {
		await act(async () =>
			root.render(
				<List
					resources={resources.slice(0, 1)}
					revealedResource={revealedResource}
				/>,
			),
		);
		expect(scrollFn).not.toHaveBeenCalled();
		await act(async () =>
			root.render(
				<List
					resources={resources}
					revealedResource={revealedResource}
				/>,
			),
		);
		const second = host.querySelector('[data-uid="second"]');
		expect(second).not.toBeNull();
		expect(scrollFn.mock.contexts).toEqual([
			second,
		]);
		await act(async () =>
			root.render(
				<List
					resources={resources}
					revealedResource={{
						id: "second",
					}}
				/>,
			),
		);
		expect(scrollFn.mock.contexts).toEqual([
			second,
			second,
		]);
	} finally {
		if (previous === undefined) Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
		else Object.defineProperty(HTMLElement.prototype, "scrollIntoView", previous);
	}
});

it("decorates the native drag snapshot before forwarding its exact identity and clears it before dragend", async () => {
	const trace: string[] = [];
	await act(async () =>
		root.render(
			<List
				resources={resources}
				onResourceDragStartFn={(event, uid) =>
					trace.push(`${uid}:${event.currentTarget.getAttribute("data-ui-dragging")}`)
				}
				onResourceDragEndFn={() =>
					trace.push(
						`end:${host.querySelector('[data-uid="second"]')?.getAttribute("data-ui-dragging")}`,
					)
				}
			/>,
		),
	);
	const row = host.querySelector('[data-uid="second"]');
	if (row === null) throw new Error("Missing native drag row.");
	await act(async () =>
		row.dispatchEvent(
			new Event("dragstart", {
				bubbles: true,
			}),
		),
	);
	await act(async () =>
		row.dispatchEvent(
			new Event("dragend", {
				bubbles: true,
			}),
		),
	);
	await act(async () =>
		row.dispatchEvent(
			new Event("dragstart", {
				bubbles: true,
			}),
		),
	);
	expect(trace).toEqual([
		"second:true",
		"end:null",
		"second:true",
	]);
});
