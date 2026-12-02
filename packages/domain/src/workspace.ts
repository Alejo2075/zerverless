export type WorkspaceType = "personal" | "shared";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  type: WorkspaceType;
  ownerId: string;
  createdAt: string;
}

/**
 * Derives a URL-safe slug from a workspace name. Uniqueness is enforced by the
 * repository layer (GSI1 lookup on `SLUG#<slug>`), not here — this is pure formatting.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
