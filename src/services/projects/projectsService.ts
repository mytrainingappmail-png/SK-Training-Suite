// src/services/projects/projectsService.ts
//
// "Projects" reads from the dedicated real_estate_projects system —
// genuinely separate from Course. No pass %, no duration, no
// certificate gating — every employee can browse every active project
// and its brochures whenever they like. A flat list — no category
// grouping, since in practice every project ended up with its own
// one-to-one category that added no real value.

import { loadProjects } from '../realEstateProject/realEstateProjectService';
import { loadAllBrochures } from '../realEstateProject/realEstateProjectService';
import { loadAllSections } from '../realEstateProject/realEstateProjectService';
import { resolveForBranch } from '../../utils/branchScoping';
import type { RealEstateProjectSection } from '../../types/realEstateProjectSection';

export interface ProjectBrochure {
  resourceId: string;
  title: string;
  fileUrl: string;
}

import type { NearbyPlace } from '../../utils/nearbyPlaces';

export interface Project {
  projectId: string;
  projectName: string;
  shortDescription: string;
  fullDescription: string;
  thumbnail: string;
  latitude?: number | null;
  longitude?: number | null;
  locationLabel?: string;
  nearbyPlaces?: NearbyPlace[] | null;
  brochures: ProjectBrochure[];
  sections: RealEstateProjectSection[];
}

export async function loadProjectsForEmployee(
  _employeeId: string,
  employeeBranchId: string | null = null,
  opts: { includeInduction?: boolean } = {},
): Promise<Project[]> {
  const [projects, brochures, sections] = await Promise.all([
    loadProjects({ includeInduction: opts.includeInduction }),
    loadAllBrochures(),
    loadAllSections(),
  ]);

  return resolveForBranch(projects, employeeBranchId)
    .filter((p) => p.active)
    .map((p) => ({
      projectId: p.id,
      projectName: p.project_name,
      shortDescription: p.short_description,
      fullDescription: p.full_description,
      thumbnail: p.thumbnail_url,
      latitude: p.latitude ?? null,
      longitude: p.longitude ?? null,
      locationLabel: p.location_label ?? '',
      nearbyPlaces: (p.nearby_places as NearbyPlace[] | null | undefined) ?? null,
      brochures: brochures
        .filter((b) => b.project_id === p.id)
        .map((b) => ({ resourceId: b.id, title: b.title, fileUrl: b.file_url })),
      sections: sections
        .filter((s) => s.project_id === p.id)
        .sort((a, b) => a.display_order - b.display_order),
    }));
}
