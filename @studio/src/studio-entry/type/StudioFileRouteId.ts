import type { FileRoutesByPath } from "@tanstack/react-router";

/** Compile each shared Studio owner against the paths registered by its consuming app. */
export type StudioFileRouteId<Path extends string> = Extract<Path, keyof FileRoutesByPath>;
