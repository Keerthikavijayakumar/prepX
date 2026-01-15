/**
 * Centralized Input Validation Utilities
 * 
 * Provides reusable validation functions for common input patterns.
 * All validators return { valid: boolean, error?: string } for consistency.
 */

// ============================================================================
// Types
// ============================================================================

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export type Complexity = "beginner" | "intermediate" | "advanced";
export type Duration = 15 | 30;

// ============================================================================
// Constants
// ============================================================================

export const VALID_COMPLEXITIES: readonly Complexity[] = ["beginner", "intermediate", "advanced"];
export const VALID_DURATIONS: readonly Duration[] = [15, 30];

// UUID v4 regex pattern
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ============================================================================
// Validators
// ============================================================================

/**
 * Validate UUID format (v4)
 */
export function isValidUUID(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Validate complexity value
 */
export function isValidComplexity(value: unknown): value is Complexity {
  return typeof value === "string" && VALID_COMPLEXITIES.includes(value as Complexity);
}

/**
 * Validate duration value
 */
export function isValidDuration(value: unknown): value is Duration {
  return typeof value === "number" && VALID_DURATIONS.includes(value as Duration);
}

/**
 * Validate non-empty string
 */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Validate email format (basic)
 */
export function isValidEmail(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailPattern.test(value);
}

/**
 * Sanitize string input - trim and limit length
 */
export function sanitizeString(value: unknown, maxLength = 1000): string {
  if (typeof value !== "string") return "";
  return value.trim().substring(0, maxLength);
}

/**
 * Validate interview sections array
 */
export function validateSections(sections: unknown): ValidationResult {
  if (!Array.isArray(sections)) {
    return { valid: false, error: "Sections must be an array" };
  }

  if (sections.length === 0) {
    return { valid: false, error: "At least one section is required" };
  }

  if (sections.length > 10) {
    return { valid: false, error: "Maximum 10 sections allowed" };
  }

  // Validate each section
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    if (!section || typeof section !== "object") {
      return { valid: false, error: `Section ${i + 1} is invalid` };
    }

    if (!isNonEmptyString(section.name)) {
      return { valid: false, error: `Section ${i + 1} must have a name` };
    }

    if (typeof section.weight !== "number" || section.weight <= 0 || section.weight > 1) {
      return { valid: false, error: `Section ${i + 1} weight must be between 0 and 1` };
    }
  }

  // Validate total weight
  const totalWeight = sections.reduce((sum: number, s: any) => sum + (s.weight || 0), 0);
  if (Math.abs(totalWeight - 1.0) > 0.1) {
    return { valid: false, error: "Section weights must sum to approximately 1.0" };
  }

  return { valid: true };
}

/**
 * Validate interview configuration
 */
export function validateInterviewConfig(config: {
  complexity?: unknown;
  duration_minutes?: unknown;
  target_role?: unknown;
}): ValidationResult {
  if (!isValidComplexity(config.complexity)) {
    return { 
      valid: false, 
      error: "Invalid complexity. Must be beginner, intermediate, or advanced" 
    };
  }

  if (!isValidDuration(config.duration_minutes)) {
    return { 
      valid: false, 
      error: "Duration must be 15 or 30 minutes" 
    };
  }

  if (!isNonEmptyString(config.target_role)) {
    return { 
      valid: false, 
      error: "Target role is required" 
    };
  }

  return { valid: true };
}
