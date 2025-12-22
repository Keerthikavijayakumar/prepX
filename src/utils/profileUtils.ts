/**
 * Shared utilities for profile data management
 * Used by both profile.ts and resumes.ts routes
 */

/**
 * Calculate profile completion percentage based on weighted sections
 */
export function calculateProfileCompletion(profile: any): number {
  let totalWeight = 0;
  let completedWeight = 0;

  // Basic info (weight: 30)
  totalWeight += 30;
  if (profile.basic_info?.first_name && 
      profile.basic_info?.last_name && 
      profile.basic_info?.email && 
      profile.basic_info?.summary) {
    completedWeight += 30;
  }

  // Work experience (weight: 25)
  totalWeight += 25;
  if (profile.work_experience && profile.work_experience.length > 0) {
    completedWeight += 25;
  }

  // Education (weight: 20)
  totalWeight += 20;
  if (profile.education && profile.education.length > 0) {
    completedWeight += 20;
  }

  // Skills (weight: 15)
  totalWeight += 15;
  if (profile.skills && profile.skills.length > 0) {
    completedWeight += 15;
  }

  // Projects (weight: 10)
  totalWeight += 10;
  if (profile.projects && profile.projects.length > 0) {
    completedWeight += 10;
  }

  return Math.round((completedWeight / totalWeight) * 100);
}

/**
 * Get list of missing profile items needed for 100% completion
 */
export function getMissingProfileItems(profile: any): string[] {
  const missing: string[] = [];

  // Check basic info
  if (!profile.basic_info?.first_name || 
      !profile.basic_info?.last_name || 
      !profile.basic_info?.email || 
      !profile.basic_info?.summary) {
    missing.push('Complete Basic Info');
  }

  // Check work experience
  if (!profile.work_experience || profile.work_experience.length === 0) {
    missing.push('Add Work Experience');
  }

  // Check education
  if (!profile.education || profile.education.length === 0) {
    missing.push('Add Education');
  }

  // Check skills
  if (!profile.skills || profile.skills.length === 0) {
    missing.push('Add Skills');
  }

  // Check projects
  if (!profile.projects || profile.projects.length === 0) {
    missing.push('Add Projects');
  }

  return missing;
}

/**
 * Validate profile data for mandatory fields
 * Only validates sections that have at least one non-empty entry
 */
export function validateProfile(profile: any, editingSection?: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Helper to check if a section should be validated
  const shouldValidateSection = (section: string) => {
    if (!editingSection) return true; // Validate all if no specific section
    return editingSection === section;
  };

  // Helper to check if an entry has any filled fields (not just empty strings)
  const hasFilledFields = (entry: any, requiredFields: string[]) => {
    return requiredFields.some(field => entry[field]?.trim());
  };

  // Validate basic info (always validate if present)
  if (shouldValidateSection('basic') && profile.basic_info) {
    if (!profile.basic_info.first_name?.trim()) {
      errors.push('First Name is required');
    }
    if (!profile.basic_info.last_name?.trim()) {
      errors.push('Last Name is required');
    }
    if (!profile.basic_info.email?.trim()) {
      errors.push('Email is required');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.basic_info.email)) {
      errors.push('Email must be valid');
    }
    if (!profile.basic_info.summary?.trim()) {
      errors.push('Professional Summary is required');
    } else if (profile.basic_info.summary.length < 50) {
      errors.push('Professional Summary must be at least 50 characters');
    }
  }

  // Validate work experience entries (only if they have filled fields)
  if (shouldValidateSection('experience') && profile.work_experience && Array.isArray(profile.work_experience)) {
    profile.work_experience.forEach((exp: any, index: number) => {
      const requiredFields = ['job_title', 'company', 'start_date', 'end_date'];
      if (hasFilledFields(exp, requiredFields)) {
        if (!exp.job_title?.trim()) {
          errors.push(`Work Experience ${index + 1}: Job Title is required`);
        }
        if (!exp.company?.trim()) {
          errors.push(`Work Experience ${index + 1}: Company is required`);
        }
        if (!exp.start_date?.trim()) {
          errors.push(`Work Experience ${index + 1}: Start Date is required`);
        }
        if (!exp.end_date?.trim()) {
          errors.push(`Work Experience ${index + 1}: End Date is required`);
        }
      }
    });
  }

  // Validate education entries (only if they have filled fields)
  if (shouldValidateSection('education') && profile.education && Array.isArray(profile.education)) {
    profile.education.forEach((edu: any, index: number) => {
      const requiredFields = ['institution', 'degree', 'field_of_study', 'start_date', 'end_date'];
      if (hasFilledFields(edu, requiredFields)) {
        if (!edu.institution?.trim()) {
          errors.push(`Education ${index + 1}: Institution is required`);
        }
        if (!edu.degree?.trim()) {
          errors.push(`Education ${index + 1}: Degree is required`);
        }
        if (!edu.field_of_study?.trim()) {
          errors.push(`Education ${index + 1}: Field of Study is required`);
        }
        if (!edu.start_date?.trim()) {
          errors.push(`Education ${index + 1}: Start Date is required`);
        }
        if (!edu.end_date?.trim()) {
          errors.push(`Education ${index + 1}: End Date is required`);
        }
      }
    });
  }

  // Validate project entries (only if they have filled fields)
  if (shouldValidateSection('projects') && profile.projects && Array.isArray(profile.projects)) {
    profile.projects.forEach((proj: any, index: number) => {
      const requiredFields = ['title', 'role', 'description'];
      if (hasFilledFields(proj, requiredFields)) {
        if (!proj.title?.trim()) {
          errors.push(`Project ${index + 1}: Title is required`);
        }
        if (!proj.role?.trim()) {
          errors.push(`Project ${index + 1}: Role is required`);
        }
        if (!proj.description?.trim()) {
          errors.push(`Project ${index + 1}: Description is required`);
        }
      }
    });
  }

  return { valid: errors.length === 0, errors };
}
