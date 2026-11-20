import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";

/** Detaches inline bytes so a memory source never aliases a caller's or reader's buffer. */
export const cloneMemorySourceFn = (
	source: MemoryProjectResource["source"],
): MemoryProjectResource["source"] => {
	if ("url" in source)
		return {
			url: source.url,
		};
	if ("path" in source)
		return {
			path: source.path,
		};
	return {
		resource: {
			...source.resource,
			bytes: new Uint8Array(source.resource.bytes),
		},
	};
};
