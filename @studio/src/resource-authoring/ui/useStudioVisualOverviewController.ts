import type { z } from "zod";
import { useLayoutEffect, useMemo, useState } from "react";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { use } from "react";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { optimizeStudioVisualFx } from "~studio/resource-authoring/fx/optimizeStudioVisualFx";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

interface ImageDimensions {
	readonly width: number;
	readonly height: number;
}

export namespace useStudioVisualOverviewController {
	export interface Props {
		readonly resource: z.infer<typeof ResourceProjectionSchema>;
		readonly url?: MediaUrl;
		readonly packUrl?: MediaUrl;
	}

	export interface Output {
		readonly original: Preview;
		readonly pack: Preview;
		readonly optimizeAvailable: boolean;
		readonly optimizing: boolean;
		readonly optimizeError: unknown;
		readonly optimizeFn: () => void;
	}
}

interface Preview {
	readonly dimensions: ImageDimensions | undefined;
	readonly imageKey: string;
	readonly onImageLoadFn: (image: HTMLImageElement) => void;
}

/** Retains decoded facts only for one media lifetime; resource metadata never becomes another store. */
const useVisualPreview = ({
	uid,
	version,
	url,
}: {
	readonly uid: number;
	readonly version?: string;
	readonly url?: MediaUrl;
}): Preview => {
	const imageKey = JSON.stringify([
		uid,
		version,
		url === undefined ? undefined : readMediaUrlKeyFn(url),
	]);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			imageKey,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const [measurement, setMeasurementFn] = useState<{
		readonly owner: object;
		readonly dimensions: ImageDimensions;
	}>();
	return {
		dimensions: measurement?.owner === owner ? measurement.dimensions : undefined,
		// The same boundary retires both the observer and the native image, including aliased URLs.
		imageKey,
		onImageLoadFn: (image) => {
			if (!owner.active || url === undefined) return;
			setMeasurementFn({
				owner,
				dimensions: {
					width: image.naturalWidth,
					height: image.naturalHeight,
				},
			});
		},
	};
};

/** Preview regeneration uses the existing repository command and its accepted-write lifetime. */
export const useStudioVisualOverviewController = ({
	resource,
	url,
	packUrl,
}: useStudioVisualOverviewController.Props): useStudioVisualOverviewController.Output => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const registry = use(RegistryContext);
	const router = useRouter();
	const location = useRouterState({
		select: (state) => state.location,
	});
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			resource,
			location,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const original = useVisualPreview({
		uid: resource.uid,
		version: resource.version,
		url,
	});
	const pack = useVisualPreview({
		uid: resource.uid,
		version: resource.pack?.version,
		url: packUrl,
	});
	const optimizeAvailable =
		RendererRuntime.runSync(ProjectRepository).optimizeResourceFx !== undefined;
	const optimizeAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(expectedVersion: string) =>
					optimizeStudioVisualFx({
						projectId: project.projectId,
						resourceUid: resource.uid,
						expectedVersion,
					}),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
			resource.uid,
			resource.version,
		],
	);
	const result = useAtomValue(optimizeAtom);
	const runOptimizeFn = useAtomSet(optimizeAtom);
	return {
		original,
		pack,
		optimizeAvailable,
		optimizing: result.waiting,
		optimizeError: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		optimizeFn: () => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Optimization requires the originating route and live owner, a permitted navigation state and an idle operation before dispatch.
				!owner.active ||
				router.state.location !== location ||
				!optimizeAvailable ||
				!navigation.enabled ||
				!navigation.canNavigateFn() ||
				registry.get(optimizeAtom).waiting
			)
				return;
			runOptimizeFn(resource.version);
		},
	};
};
