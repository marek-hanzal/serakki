import { useAtomValue } from "@effect/atom-react";
import { useContext, useLayoutEffect, type PropsWithChildren, type ReactNode } from "react";
import { vi } from "vitest";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { failedCreationProject } from "~test/studio-board/fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";

const initialProject = {
	...failedCreationProject,
	config: {
		...failedCreationProject.config,
		meta: {
			...failedCreationProject.config.meta,
			id: failedCreationProject.projectId,
		},
	},
};

// Mock factories read this state lazily; the scenario observes and replaces it through this object.
export const state: {
	project: typeof initialProject;
	control: ItemDetailControl | undefined;
	providerMounts: number;
	previewLanguage: GameLanguageSchema.Type;
	toolbarLanguage: GameLanguageSchema.Type;
	selectedPreviewLanguage: GameLanguageSchema.Type;
	changePreviewLanguageFn: ((language: GameLanguageSchema.Type) => void) | undefined;
} = {
	project: initialProject,
	control: undefined,
	providerMounts: 0,
	previewLanguage: "en",
	toolbarLanguage: "en",
	selectedPreviewLanguage: "en",
	changePreviewLanguageFn: undefined,
};
export const readControlFn = () => {
	if (state.control === undefined) throw new Error("Detail control is missing.");
	return state.control;
};
const DetailProbe = () => {
	state.control = useItemDetailControl();
	state.previewLanguage = useContext(GameLanguageContext);
	useLayoutEffect(() => {
		state.providerMounts += 1;
	}, []);
	return null;
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () =>
		useAtomValue(StudioProjectAtom(state.project.projectId)) ?? state.project,
}));
vi.mock("~studio/studio-board/ui/StudioBoardViewport", () => ({
	StudioBoardViewport: ({
		children,
		header,
	}: PropsWithChildren<{
		readonly header: ReactNode;
	}>) => (
		<>
			{header}
			{children}
		</>
	),
}));
vi.mock("~studio/studio-board/ui/StudioBoardToolbar", () => ({
	StudioBoardToolbar: (
		props: Parameters<
			typeof import("~studio/studio-board/ui/StudioBoardToolbar").StudioBoardToolbar
		>[0],
	) => {
		state.changePreviewLanguageFn = props.onPreviewLanguageChangeFn;
		state.selectedPreviewLanguage = props.previewLanguage;
		state.toolbarLanguage = useContext(GameLanguageContext);
		return null;
	},
}));
vi.mock("~/game-shell/ui/PlayableGameResources", () => {
	const control = {
		playSfxEventFn: () => undefined,
	};
	return {
		PlayableGameResources: ({ children }: PropsWithChildren) => (
			<GameAudioContext.Provider value={control}>{children}</GameAudioContext.Provider>
		),
	};
});
vi.mock("~/game-shell/ui/PlayableGameShell", async () => {
	const { ItemDetailProvider } = await import("~/item-detail-frame/ui/ItemDetailProvider");
	const { useGameEngine } = await import("~/game-presentation/ui/useGameEngine");
	return {
		// Keep the authoritative Detail owner; native Pixi/audio do not decide its session lifetime.
		PlayableGameShell: ({ children }: PropsWithChildren) => (
			<ItemDetailProvider game={useGameEngine()}>{children}</ItemDetailProvider>
		),
	};
});
vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	Outlet: () => <DetailProbe />,
}));
