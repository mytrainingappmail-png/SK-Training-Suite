// src/types/realEstateProject.ts
//
// A genuinely separate content type from Course — a Project is just
// browsable reference material (a property/developer briefing).
// No pass percentage, no duration gating, no certificate — an
// employee can read it whenever they like, as many times as they like.

export interface RealEstateProjectCategory {
  id: string;
  company_id: string;
  category_name: string;
  description: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type RealEstateProjectCategoryForm = Omit<RealEstateProjectCategory, 'id' | 'created_at' | 'updated_at'>;

export interface RealEstateProjectBrochure {
  id: string;
  project_id: string;
  title: string;
  file_url: string;
  created_at: string;
}

export type RealEstateProjectBrochureForm = Omit<RealEstateProjectBrochure, 'id' | 'created_at'>;

export interface RealEstateProject {
  id: string;
  company_id: string;
  // Category was a required grouping step that added no real value (every
  // project ended up with its own one-to-one category) - kept nullable so
  // old categorized projects still resolve, but no longer required or
  // shown when adding a new project.
  category_id: string | null;
  project_name: string;
  short_description: string;
  full_description: string;
  thumbnail_url: string;
  active: boolean;
  display_order: number;
  // null = shared across every branch (the default). Set = visible only
  // to employees in that one branch.
  branch_id: string | null;
  // Set only on a row created via "Clone to Branch" -- points back at the
  // generic (branch_id null) project it was cloned from, so the
  // employee-facing query can prefer this branch's own customized clone
  // over the generic version instead of showing both.
  source_id: string | null;
  // Set = this project lives only inside that Induction "Focused projects" card (hidden from the main
  // Projects list, removed with the card). null = an ordinary project.
  induction_section_id: string | null;
  // Where the project is on the map (all optional) - employees see it as a 3D map with the surroundings.
  latitude?: number | null;
  longitude?: number | null;
  location_label?: string;
  // Schools, hospitals, metro ... near the project, looked up once when the location was set.
  nearby_places?: { id: string; kind: string; name: string; lat: number; lng: number; metres: number }[] | null;
  created_at: string;
  updated_at: string;
}

export type RealEstateProjectForm = Omit<RealEstateProject, 'id' | 'created_at' | 'updated_at'>;

export const defaultRealEstateProjectForm: RealEstateProjectForm = {
  company_id: '',
  category_id: null,
  project_name: '',
  short_description: '',
  full_description: '',
  thumbnail_url: '',
  active: true,
  display_order: 0,
  branch_id: null,
  source_id: null,
  induction_section_id: null,
};
