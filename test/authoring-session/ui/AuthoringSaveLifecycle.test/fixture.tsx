// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { EditorDraftConflictDialog } from "~/authoring-session/ui/EditorDraftConflictDialog";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";

import { TranslationContext } from "~/translation/ui/TranslationContext";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

let activeProjectId = "save-lifecycle";
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const project = useAtomValue(EditorProjectAtom(activeProjectId));
		if (project === undefined) throw new Error("Missing test project.");
		return project;
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
	vi.unstubAllGlobals();
});

export const createFixture = async (
	kind: "item" | "project",
	phase: "write" | "validation" | "conflict" = "write",
) => {
	activeProjectId = "save-lifecycle";
	let project: ProjectPayloadSchema.Type = {
		projectId: activeProjectId,
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn({
			...editorTestConfig,
			items: {
				...editorTestConfig.items,
				stone: {
					...editorTestConfig.items.water!,
					uid: "stone",
				},
			},
		}),
		resources: editorTestResources,
	};
	const successor = {
		...project,
		projectId: "save-successor",
	};
	const releases = [
		project,
		successor,
	].map((value) => {
		const atom = EditorProjectAtom(value.projectId);
		const release = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: value,
		});
		return release;
	});
	let finishSave!: (result: unknown) => void;
	const response = new Promise<unknown>((resolve) => {
		finishSave = resolve;
	});
	const write = vi.fn(() => response);
	vi.stubGlobal("serakki", {
		editor: {
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(project),
			}),
			upsertItemFn: write,
			replaceConfigFn: write,
		},
	});
	const onSavedFn = vi.fn();
	let controller!: {
		readonly editTitleFn: (title: string) => void;
		readonly saveFn: () => Promise<boolean>;
		readonly discardFn: () => void;
		readonly readTitleFn: () => string;
		readonly holdValidationFn: (gate: Promise<void>, startedFn: () => void) => void;
	};
	let holdValidationFn: (gate: Promise<void>, startedFn: () => void) => void = () => {
		throw new Error("Missing form validation owner.");
	};
	const ItemProbe = ({ itemId }: { readonly itemId: string }) => {
		const current = useEditorProject();
		const form = useFormController({
			initialItem: current.config.itemById.get(itemId)!,
			isNew: false,
			onInvalidSectionFn: () => undefined,
			onSavedFn,
		});
		controller = {
			editTitleFn: (title) => form.form.setFieldValue("title", title),
			saveFn: form.saveFn,
			discardFn: form.discardFn,
			readTitleFn: () => form.form.state.values.title,
			holdValidationFn: (gate, startedFn) => holdValidationFn(gate, startedFn),
		};
		return (
			<>
				<EditorDraftConflictDialog confirmation={form.confirmation} />
				<form.form.Field name="title">
					{(field) => {
						holdValidationFn = (gate, startedFn) => {
							// React exposes a copied API; the Field owns the actual FormApi used by submit.
							const validateAllFieldsFn = field.form.validateAllFields;
							vi.spyOn(field.form, "validateAllFields").mockImplementation(
								async (cause) => {
									startedFn();
									await gate;
									return await validateAllFieldsFn(cause);
								},
							);
						};
						return null;
					}}
				</form.form.Field>
			</>
		);
	};
	const ProjectProbe = () => {
		const form = useProjectFormController({
			canActFn: () => true,
			onInvalidDestinationFn: () => undefined,
			onSavedFn,
		});
		controller = {
			editTitleFn: (title) => form.form.setFieldValue("title", title),
			saveFn: form.saveFn,
			discardFn: form.discardFn,
			readTitleFn: () => form.form.state.values.title,
			holdValidationFn: (gate, startedFn) => holdValidationFn(gate, startedFn),
		};
		return (
			<>
				<EditorDraftConflictDialog confirmation={form.confirmation} />
				<form.form.Field name="title">
					{(field) => {
						holdValidationFn = (gate, startedFn) => {
							// React exposes a copied API; the Field owns the actual FormApi used by submit.
							const validateAllFieldsFn = field.form.validateAllFields;
							vi.spyOn(field.form, "validateAllFields").mockImplementation(
								async (cause) => {
									startedFn();
									await gate;
									return await validateAllFieldsFn(cause);
								},
							);
						};
						return null;
					}}
				</form.form.Field>
			</>
		);
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const render = (itemId = "water") =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationContext
					value={{
						textFn: (key) => key,
					}}
				>
					{kind === "item" ? <ItemProbe itemId={itemId} /> : <ProjectProbe />}
				</TranslationContext>
			</RegistryContext.Provider>,
		);
	let finishValidationFn = () => {};
	cleanups.push(async () => {
		finishValidationFn();
		finishSave({
			type: "failure",
			error: {
				operation: kind === "item" ? "upsert-item" : "replace-config",
				message: "Stopped",
			},
		});
		await act(async () => root.unmount());
		for (const release of releases) release();
		container.remove();
	});
	await act(async () => render());
	await act(async () => controller.editTitleFn("Saved title"));
	const validationStartedFn = vi.fn();
	if (phase === "validation") {
		const gate = new Promise<void>((resolve) => {
			finishValidationFn = resolve;
		});
		controller.holdValidationFn(gate, validationStartedFn);
	}
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = controller.saveFn();
		await vi.waitFor(() =>
			phase !== "validation"
				? expect(write).toHaveBeenCalledOnce()
				: expect(validationStartedFn).toHaveBeenCalledOnce(),
		);
	});
	if (phase === "conflict") {
		project = {
			...project,
			revision: 1,
			config: prepareGameConfigFn({
				...project.config,
				meta: {
					...project.config.meta,
					board: {
						width: 21,
						height: 22,
					},
				},
				items: {
					...Object.fromEntries(project.config.itemById),
					stone: {
						...project.config.itemById.get("stone")!,
						title: "Agent stone",
					},
				},
			}),
		};
		write.mockImplementation(async () => {
			const raw = serializeGameConfigFn(project.config);
			const config =
				kind === "item"
					? {
							...raw,
							items: {
								...raw.items,
								water: {
									...raw.items.water!,
									title: "Saved title",
								},
							},
						}
					: {
							...raw,
							meta: {
								...raw.meta,
								title: "Saved title",
							},
						};
			return {
				type: "success",
				value: serializeProjectFn({
					projectId: project.projectId,
					title: config.meta.title,
					version: project.version,
					createdAtMs: 1,
					updatedAtMs: 3,
					previousRevision: 1,
					revision: 2,
					config: prepareGameConfigFn(config),
				}),
			};
		});
		await act(async () => {
			finishSave({
				type: "failure",
				error: {
					operation: kind === "item" ? "upsert-item" : "replace-config",
					reason: "revision-conflict",
					message: "Changed during write.",
				},
			});
		});
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="EditorDraftConflictDialog"]')).not.toBeNull(),
		);
	}
	const config =
		kind === "item"
			? {
					...project.config,
					items: {
						...Object.fromEntries(project.config.itemById),
						water: {
							...project.config.itemById.get("water")!,
							title: "Saved title",
						},
					},
				}
			: {
					...project.config,
					meta: {
						...project.config.meta,
						title: "Saved title",
					},
				};
	const commit: ProjectCommitPayloadSchema.Type = {
		projectId: project.projectId,
		title: config.meta.title,
		version: project.version,
		createdAtMs: 1,
		updatedAtMs: 2,
		previousRevision: 0,
		revision: 1,
		config,
	};
	return {
		container,
		confirmFn: async () => {
			const button = Array.from(
				container.querySelectorAll<HTMLButtonElement>(
					'[data-ui="EditorDraftConflictDialog"] button',
				),
			).find((button) => button.textContent === "Save");
			if (button === undefined) throw new Error("Missing conflict Save.");
			await act(async () => {
				button.click();
				expect(await saving).toBe(true);
			});
		},
		onSavedFn,
		project,
		write,
		readTitleFn: () => controller.readTitleFn(),
		discardAndEditFn: () =>
			act(async () => {
				controller.discardFn();
				controller.editTitleFn("Successor draft");
			}),
		releaseValidationFn: async () => {
			let result: boolean | undefined;
			await act(async () => {
				finishValidationFn();
				result = await saving;
			});
			return result;
		},
		finish: async () => {
			await act(async () => {
				finishSave({
					type: "success",
					value: serializeProjectFn(commit),
				});
				await saving;
			});
		},
		leave: async (mode: "unmount" | "replace") => {
			await act(async () => {
				if (mode === "unmount") root.render(null);
				else {
					if (kind === "project") activeProjectId = successor.projectId;
					render("stone");
				}
			});
		},
	};
};

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
