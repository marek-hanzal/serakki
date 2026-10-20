import { mountIdentityRenameFn } from "../useProjectIdentityRenameController.test/fixture";
import { act, useState } from "react";
import { vi } from "vitest";

import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { ProjectFormSession } from "~/project-authoring/ui/ProjectFormSession";
import { ProjectGeneralSection } from "~/project-authoring/ui/ProjectGeneralSection";
import { ProjectIntroductionSection } from "~/project-authoring/ui/ProjectIntroductionSection";
import { readProjectSectionIdFn } from "~/project-authoring/fn/readProjectSectionIdFn";
import type { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";
import { Overlay } from "~/ui/ui/Overlay";

// Media resolution is independent of validation focus; native fields, Form, Router and Shell stay real.
vi.mock("~/authoring-form/ui/ResourceAutocompleteField", () => ({
	ResourceAutocompleteField: () => null,
}));

export const mountFocusFormFn = async () => {
	let controller: useProjectFormController.Output | undefined;
	let coverFn: (() => void) | undefined;
	const Content = ({ sectionId }: { readonly sectionId: string }) => {
		controller = useProjectFormSession();
		return sectionId === "general" ? <ProjectGeneralSection /> : <ProjectIntroductionSection />;
	};
	const View = ({ sectionId }: { readonly sectionId: string }) => {
		const [covered, setCoveredFn] = useState(false);
		coverFn = () => setCoveredFn(true);
		return (
			<>
				<ProjectFormSession sectionId={readProjectSectionIdFn(sectionId)}>
					<Content sectionId={sectionId} />
				</ProjectFormSession>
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
	const f = await mountIdentityRenameFn("success", {
		formViewFn: (_, sectionId) => <View sectionId={sectionId} />,
	});
	f.releaseRouteFn();
	f.releaseCommitFn();
	await act(async () =>
		f.router.navigate({
			href: "/desktop/studio/project-one/project/form/general",
		}),
	);
	const readFn = () => {
		if (controller === undefined) throw new Error("Project form missing.");
		return controller;
	};
	const titleFn = () => {
		const input = f.host.querySelector<HTMLInputElement>('input[name="title"]');
		if (input === null) throw new Error("Project title missing.");
		return input;
	};
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
		frames.push(callback),
	);
	vi.stubGlobal("cancelAnimationFrame", vi.fn());
	const failSaveFn = async () => {
		await act(async () => {
			await readFn().saveFn();
		});
		const frame = frames.at(-1);
		if (frame === undefined) throw new Error("Validation frame missing.");
		return frame;
	};
	const coverFormFn = async () => {
		await act(async () => coverFn?.());
		const control = f.host.querySelector<HTMLButtonElement>(
			'button[data-action="foreground control"]',
		);
		if (control === null) throw new Error("Foreground missing.");
		return control;
	};
	await act(async () => readFn().form.setFieldValue("title", ""));
	return {
		...f,
		readFn,
		titleFn,
		failSaveFn,
		coverFormFn,
		frames,
	};
};
