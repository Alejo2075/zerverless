import { awsRegionSchema, environmentNameSchema, projectNameSchema } from "@zerverless/validation";
import { z } from "zod";

export const createProjectRequestSchema = z.object({
  name: projectNameSchema,
});
export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;

export const environmentResponseSchema = z.object({
  projectId: z.string(),
  name: environmentNameSchema,
  /** `configured` once an AWS connection and region are assigned (Phase 4 — Connect). */
  status: z.enum(["unconfigured", "configured"]),
  awsConnectionId: z.string().optional(),
  region: z.string().optional(),
});
export type EnvironmentResponse = z.infer<typeof environmentResponseSchema>;

/**
 * Assigning an AWS account to an environment is a `services/identity` route,
 * not a `services/connections` one: Environment is identity's entity and
 * ADR 007 forbids cross-service writes. Identity reads the connection item
 * directly from the shared table to validate it, which reads are allowed to do.
 */
export const assignEnvironmentAccountRequestSchema = z.object({
  awsConnectionId: z.string().min(1),
  region: awsRegionSchema,
});
export type AssignEnvironmentAccountRequest = z.infer<typeof assignEnvironmentAccountRequestSchema>;

export const projectResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  name: z.string(),
  slug: z.string(),
  createdAt: z.string(),
});
export type ProjectResponse = z.infer<typeof projectResponseSchema>;

export const projectWithEnvironmentsResponseSchema = projectResponseSchema.extend({
  environments: z.array(environmentResponseSchema),
});
export type ProjectWithEnvironmentsResponse = z.infer<typeof projectWithEnvironmentsResponseSchema>;

export const listProjectsResponseSchema = z.object({
  projects: z.array(projectResponseSchema),
});
export type ListProjectsResponse = z.infer<typeof listProjectsResponseSchema>;
