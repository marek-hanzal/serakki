// @vitest-environment jsdom
import { mountIdentityRenameFn } from "../useProjectIdentityRenameController.test/fixture";
import { act, useState } from "react";
import { vi } from "vitest";
import { ProjectFormProvider } from "~/project-authoring/ui/ProjectFormProvider";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";
import { useProjectFormNavigation } from "~/project-authoring/ui/useProjectFormNavigation";
import { useProjectBoardController } from "~/project-authoring/ui/useProjectBoardController";
import { ProjectImagesSection } from "~/project-authoring/ui/ProjectImagesSection";
import { ProjectSections } from "~/project-authoring/constant/ProjectSections";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

interface AvatarPickerRequest {
	readonly canRestoreFocusFn?: () => boolean;
	readonly onCloseFn: () => void;
	readonly onSelectItemFn: (uid: string) => void;
}
const state = vi.hoisted(
	(): {
		picker: AvatarPickerRequest | undefined;
	} => ({
		picker: undefined,
	}),
);
const readPickerFn = (): AvatarPickerRequest | undefined => state.picker;

vi.mock("~/ui/ui/ItemSpotlight", () => ({
	ItemSpotlight: (props: AvatarPickerRequest) => {
		state.picker = props;
		return null;
	},
}));
vi.mock("~/authoring-form/ui/StudioResourceThumbnail", () => ({
	StudioResourceThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
export const mountProjectFormFn = async ({
	initialAvatarIndex,
}: {
	readonly initialAvatarIndex?: number;
} = {}) => {
	let controller: useProjectFormController.Output | undefined;
	let navigation: useProjectFormNavigation.Output | undefined;
	let board: useProjectBoardController.Output | undefined;
	let setAvatarIndexFn: ((index: number | undefined) => void) | undefined;
	let setBoardSpaceFn: ((space: string) => void) | undefined;
	const ImagesProbe = () => {
		const [avatarIndex, changeAvatarIndexFn] = useState(initialAvatarIndex);
		setAvatarIndexFn = changeAvatarIndexFn;
		return <ProjectImagesSection initialAvatarIndex={avatarIndex} />;
	};
	const BoardProbe = ({ space }: { readonly space: string }) => {
		board = useProjectBoardController({
			initialSpace: space,
		});
		return null;
	};
	const BoardHost = () => {
		const [space, changeSpaceFn] = useState("initial");
		setBoardSpaceFn = changeSpaceFn;
		return (
			<BoardProbe
				key={space}
				space={space}
			/>
		);
	};
	const Probe = ({
		projectId,
		sectionId,
	}: {
		readonly projectId: string;
		readonly sectionId: ProjectSectionId;
	}) => {
		navigation = useProjectFormNavigation({
			projectId,
			sectionId,
		});
		controller = useProjectFormController({
			canActFn: navigation.canActFn,
			onInvalidDestinationFn: navigation.onInvalidDestinationFn,
			onSavedFn: navigation.onSavedFn,
		});
		return (
			<ProjectFormProvider value={controller}>
				<ImagesProbe />
				<BoardHost />
			</ProjectFormProvider>
		);
	};
	const f = await mountIdentityRenameFn("success", {
		formViewFn: (projectId, sectionId) => (
			<Probe
				projectId={projectId}
				sectionId={ProjectSections.find(({ id }) => id === sectionId)?.id ?? "general"}
			/>
		),
	});
	f.releaseRouteFn();
	f.releaseCommitFn();
	await act(async () =>
		f.router.navigate({
			href: "/desktop/studio/project-one/project/form/images",
		}),
	);
	const readFn = () => {
		if (controller === undefined || navigation === undefined || board === undefined)
			throw new Error("Missing Project form.");
		return {
			controller,
			navigation,
			board,
		};
	};
	const openAvatarFn = async (slot = "avatar-01") => {
		const button = f.host.querySelector<HTMLButtonElement>(
			`[data-ui="StudioProjectAvatarSelect"][data-avatar-slot="${slot}"]`,
		);
		if (button === null) throw new Error("Missing avatar slot.");
		state.picker = undefined;
		await act(async () => button.click());
		const picker = readPickerFn();
		if (picker === undefined) throw new Error("Missing avatar picker.");
		return picker;
	};
	return {
		...f,
		readFn,
		openAvatarFn,
		remountBoardFn: async (space: string) => {
			if (setBoardSpaceFn === undefined) throw new Error("Board not mounted.");
			await act(async () => setBoardSpaceFn?.(space));
		},
		changeInitialAvatarIndexFn: async (index: number | undefined) => {
			if (setAvatarIndexFn === undefined) throw new Error("Images not mounted.");
			await act(async () => setAvatarIndexFn?.(index));
		},
	};
};
