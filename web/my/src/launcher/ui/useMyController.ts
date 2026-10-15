import { useCallback, useEffect, useRef, useState } from "react";
import { Effect, Scope } from "effect";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { loadMyHeroFx } from "../fx/loadMyHeroFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";
import { loadMyCatalogFx, type MyCatalog } from "../fx/loadMyCatalogFx";
import { readProjectHrefFn } from "../config/myTargets";

export namespace useMyController {
	export type Page = "main-menu" | "games" | "projects";
	export interface Output {
		readonly page: Page;
		readonly catalog?: MyCatalog;
		readonly error?: unknown;
		readonly createError?: unknown;
		readonly createOpen: boolean;
		readonly pending: boolean;
		readonly creating: boolean;
		readonly selectPageFn: (page: Page) => void;
		readonly refreshFn: () => Promise<void>;
		readonly openCreateFn: () => void;
		readonly closeCreateFn: () => void;
		readonly createProjectFn: (projectId: string) => Promise<void>;
	}
}

/** Owns finite catalog reads and explicit create; late settlement cannot navigate a retired document. */
export const useMyController = (): useMyController.Output => {
	const [page, setPageFn] = useState<useMyController.Page>("main-menu");
	const [catalog, setCatalogFn] = useState<MyCatalog>();
	const [error, setErrorFn] = useState<unknown>();
	const [createError, setCreateErrorFn] = useState<unknown>();
	const [createOpen, setCreateOpenFn] = useState(false);
	const mountedRef = useRef(false);
	const readRef = useRef<AbortController | undefined>(undefined);
	const { active, claimFn, releaseFn } = useExclusiveAction<"refresh" | "create">();
	const refreshFn = useCallback(async () => {
		if (!claimFn("refresh")) return;
		const read = new AbortController();
		readRef.current = read;
		try {
			const next = await RendererRuntime.runPromise(loadMyCatalogFx, {
				signal: read.signal,
			});
			if (!mountedRef.current || read.signal.aborted) return;
			setCatalogFn(next);
			setErrorFn(undefined);
		} catch (cause) {
			if (mountedRef.current && !read.signal.aborted) setErrorFn(cause);
		} finally {
			if (readRef.current === read) readRef.current = undefined;
			releaseFn("refresh");
		}
	}, [
		claimFn,
		releaseFn,
	]);

	useEffect(() => {
		mountedRef.current = true;
		void refreshFn();
		return () => {
			mountedRef.current = false;
			readRef.current?.abort();
		};
	}, [
		refreshFn,
	]);

	const heroPackageId = catalog?.packageId;
	useEffect(() => {
		if (heroPackageId === undefined || heroPackageId === null) return;
		const read = new AbortController();
		void RendererRuntime.runPromise(
			loadMyHeroFx(heroPackageId).pipe(
				Effect.provideService(Scope.Scope, RendererRuntime.scope),
			),
			{
				signal: read.signal,
			},
		)
			.then((heroUrl) => {
				if (read.signal.aborted || heroUrl === undefined) return;
				const config = RendererAtomRegistry.get(LauncherStartupConfigAtom);
				if (config !== undefined)
					RendererAtomRegistry.set(LauncherStartupConfigAtom, {
						...config,
						heroUrl,
					});
			})
			.catch((cause) => {
				if (!read.signal.aborted)
					console.warn("Game Hero is unavailable; keeping the launcher Hero.", cause);
			});
		return () => read.abort();
	}, [
		heroPackageId,
	]);

	return {
		page,
		catalog,
		error,
		createError,
		createOpen,
		pending: active !== null,
		creating: active === "create",
		selectPageFn: (next) => {
			if (active === null && !createOpen) setPageFn(next);
		},
		refreshFn,
		openCreateFn: () => {
			if (active !== null) return;
			setCreateErrorFn(undefined);
			setCreateOpenFn(true);
		},
		closeCreateFn: () => {
			if (active !== "create") setCreateOpenFn(false);
		},
		createProjectFn: async (projectId) => {
			if (!claimFn("create")) return;
			setCreateErrorFn(undefined);
			try {
				const project = await RendererRuntime.runPromise(createFreshProjectFx(projectId));
				if (mountedRef.current)
					window.location.assign(readProjectHrefFn(project.projectId));
			} catch (cause) {
				if (mountedRef.current) setCreateErrorFn(cause);
			} finally {
				releaseFn("create");
			}
		},
	};
};
