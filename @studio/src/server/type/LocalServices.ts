import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";

export type LocalServices = StudioLocalBackend | StudioMcpBackend | ProjectBackend;
