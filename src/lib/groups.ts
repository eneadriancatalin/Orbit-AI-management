import type { Group, Project } from "@/types/domain";

/** The group and every group nested in it, at any depth. */
export function subtreeIds(groups: Group[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const g of groups) if (g.parentId && out.has(g.parentId) && !out.has(g.id)) (out.add(g.id), (grew = true));
  }
  return out;
}

/** The group's ancestors, nearest first. */
export function ancestors(groups: Group[], id: string): Group[] {
  const out: Group[] = [];
  const seen = new Set([id]);
  let g = groups.find((x) => x.id === id);
  while (g?.parentId && !seen.has(g.parentId)) {
    seen.add(g.parentId);
    g = groups.find((x) => x.id === g!.parentId);
    if (g) out.push(g);
  }
  return out;
}

/** Projects in a group or in any group nested in it, by name: what a group agent sees. */
export function allMembers(projects: Project[], groups: Group[], id: string): Project[] {
  const ids = subtreeIds(groups, id);
  return projects.filter((p) => p.groupId && ids.has(p.groupId)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Sidebar order: the manual order, then by name. */
export const bySidebarOrder = (a: { sortOrder?: number; name: string }, b: { sortOrder?: number; name: string }) =>
  (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);

/** Groups directly inside `parentId` (null: top level, also for groups whose parent is gone), in sidebar order. */
export function childGroups(groups: Group[], parentId: string | null): Group[] {
  return groups.filter((g) => (parentId ? g.parentId === parentId : !g.parentId || !groups.some((x) => x.id === g.parentId))).sort(bySidebarOrder);
}
