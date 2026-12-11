import type { Category } from "../../types/category";
import type { CategoryForm } from "../../types/category";

import {
  getCategories,
  createCategory as repositoryCreateCategory,
  updateCategory,
  deleteCategory,
  toggleCategoryStatus as repositoryToggleCategoryStatus,
} from "../../repositories/category/categoryRepository";

export async function loadCategories(): Promise<Category[]> {
  return await getCategories();
}

export async function createCategory(data: CategoryForm): Promise<Category> {
  if (!data.company_id)            throw new Error("Company is required.");
  if (!data.category_name?.trim()) throw new Error("Category Name is required.");

  return await repositoryCreateCategory(data);
}

export async function saveCategory(
  id: string,
  data: Partial<CategoryForm>
): Promise<Category> {
  if (!id)                          throw new Error("Invalid Category ID.");
  if (!data.company_id)             throw new Error("Company is required.");
  if (!data.category_name?.trim())  throw new Error("Category Name is required.");

  return await updateCategory(id, data);
}

export async function removeCategory(id: string): Promise<void> {
  if (!id) throw new Error("Invalid Category ID.");
  await deleteCategory(id);
}

export async function toggleCategoryStatus(
  id: string,
  active: boolean
): Promise<Category> {
  if (!id) throw new Error("Invalid Category ID.");
  return await repositoryToggleCategoryStatus(id, active);
}

// ── Category order (Course Catalog sections + Reorder Courses) ──────────────

/** Categories in the order an admin set (display_order), ties broken by name. Does not change the list passed in. */
export function sortCategoriesByOrder(categories: Category[]): Category[] {
  return [...categories].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || a.category_name.localeCompare(b.category_name)
  );
}

/** Saves a new category order: the first category in the list gets display_order 1, the next 2, and so on. */
export async function reorderCategories(ordered: Category[]): Promise<void> {
  if (ordered.length === 0) return;
  await Promise.all(ordered.map((c, i) => updateCategory(c.id, { display_order: i + 1 })));
}
