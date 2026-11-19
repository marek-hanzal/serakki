import { Effect, SubscriptionRef } from "effect";
import { act, type ComponentProps, type MouseEventHandler } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { renderGameDirectorySelector } from "../GameDirectorySelector.test/fixture";

const observed = vi.hoisted(
	(): {
		clicks: Map<string, MouseEventHandler<HTMLButtonElement>>;
		list:
			| ComponentProps<
					typeof import("~studio/project-authoring/ui/YourProjectsList").YourProjectsList
			  >
			| undefined;
	} => ({
		clicks: new Map(),
		list: undefined,
	}),
);
vi.mock("~studio/ui/ui/LinkButton", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~studio/ui/ui/LinkButton")>();
	return {
		...original,
		LinkButton: (
			props: ComponentProps<typeof original.LinkButton> & {
				readonly "data-action"?: string;
			},
		) => {
			if (
				props["data-action"]?.startsWith("refresh ") === true &&
				props.onClick !== undefined
			)
				observed.clicks.set(props["data-action"], props.onClick);
			return <original.LinkButton {...props} />;
		},
	};
});
vi.mock("~studio/ui/ui/Button", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~studio/ui/ui/Button")>();
	return {
		...original,
		Button: (
			props: ComponentProps<typeof original.Button> & {
				readonly "data-action"?: string;
			},
		) => {
			if (props["data-action"] !== undefined && props.onClick !== undefined)
				observed.clicks.set(props["data-action"], props.onClick);
			return <original.Button {...props} />;
		},
	};
});
vi.mock("~studio/project-authoring/ui/YourProjectsList", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~studio/project-authoring/ui/YourProjectsList")>();
	return {
		...original,
		YourProjectsList: (props: ComponentProps<typeof original.YourProjectsList>) => {
			observed.list = props;
			return <original.YourProjectsList {...props} />;
		},
	};
});
export const readListFn = () => {
	if (observed.list === undefined) throw new Error("Expected catalog list.");
	return observed.list;
};
export const readClickFn = (action: string) => {
	const handler = observed.clicks.get(action);
	if (handler === undefined) throw new Error("Expected action " + action);
	return handler;
};
// A real React event invokes a retained handler without fabricating event internals.
export const clickRetainedFn = async (handler: MouseEventHandler<HTMLButtonElement>) => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	try {
		await act(async () =>
			root.render(
				<button
					type="button"
					onClick={handler}
				>
					Invoke retained action
				</button>,
			),
		);
		const button = host.querySelector("button");
		if (button === null) throw new Error("Expected retained callback probe.");
		await act(async () => button.click());
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
};
export const keyFn = (key: string) =>
	document.body.dispatchEvent(
		new KeyboardEvent("keydown", {
			key,
			bubbles: true,
		}),
	);
export const blockedProject = {
	type: "invalid",
	root: "/projects/blocked",
	title: "Blocked source",
	validationError: "Broken project",
} satisfies ProjectCandidateSchema.Type;
export const mountCollectionsFn = async () => {
	observed.clicks.clear();
	observed.list = undefined;
	let projects: ReadonlyArray<ProjectCandidateSchema.Type> = [
		blockedProject,
	];
	const loadProjectsFn = vi.fn(() => projects);
	const removeFx = vi.fn((_id: string) => Effect.void);
	const refreshFn = vi.fn();
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.sync(refreshFn),
		removeFx,
		importFileFx: () => Effect.die("Unexpected import"),
	};
	const pickerFn = vi.fn(() => Promise.resolve(null));
	const f = await renderGameDirectorySelector({
		catalog,
		loadProjectsFn,
		selectImportFileFn: pickerFn,
	});
	const importFn = vi.fn(async () => ({
		type: "success" as const,
		value: null,
	}));
	const openFn = vi.fn(async (_root: string) => ({
		type: "success" as const,
		value: undefined,
	}));
	const dismissFn = vi.fn(async (root: string) => {
		projects = projects.filter((p) => p.type !== "invalid" || p.root !== root);
		return {
			type: "success" as const,
			value: undefined,
		};
	});
	Object.defineProperty(readTestRendererApiFn(), "studio", {
		configurable: true,
		value: {
			importJsonDirectoryFn: importFn,
			openProjectDirectoryFn: openFn,
			dismissInvalidProjectFn: dismissFn,
		},
	});
	return {
		...f,
		loadProjectsFn,
		removeFx,
		refreshFn,
		pickerFn,
		importFn,
		openFn,
		dismissFn,
		replaceProjectsFn: (next: ReadonlyArray<ProjectCandidateSchema.Type>) => {
			projects = next;
		},
	};
};
