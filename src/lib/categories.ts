import type { CategoryId, Priority, TaskKind } from "../../shared/types";

export interface CategoryInfo {
  id: CategoryId;
  label: string;
  short: string;
  color: string; // muted tone used for the dot / rail
  tint: string; // very light background
  examples: string;
}

export const CATEGORIES: Record<CategoryId, CategoryInfo> = {
  spiritual: { id: "spiritual", label: "Spiritual Growth", short: "Spiritual", color: "#B08D57", tint: "#F5EEDF", examples: "Prayer, Bible study, worship, church" },
  education: { id: "education", label: "Education", short: "Education", color: "#5E6E86", tint: "#ECEFF3", examples: "Lectures, assignments, studying" },
  business: { id: "business", label: "Business", short: "Business", color: "#6B6B3A", tint: "#EEEEE2", examples: "Projects, clients, development" },
  career: { id: "career", label: "Career", short: "Career", color: "#4F7471", tint: "#E7EFEE", examples: "Applications, networking, growth" },
  health: { id: "health", label: "Health", short: "Health", color: "#7E9474", tint: "#EDF1EA", examples: "Gym, nutrition, rest" },
  personal: { id: "personal", label: "Personal Development", short: "Personal", color: "#A36F55", tint: "#F4ECE7", examples: "Reading, learning, reflection" },
  relationships: { id: "relationships", label: "Relationships", short: "Relationships", color: "#A0697A", tint: "#F3EAED", examples: "Family, friends, commitments" },
  finances: { id: "finances", label: "Finances", short: "Finances", color: "#7A6A4F", tint: "#F0ECE4", examples: "Budgeting, saving, bills" },
};

export const PRIORITY_LABEL: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };
export const KIND_LABEL: Record<TaskKind, string> = {
  task: "Task",
  appointment: "Appointment",
  deadline: "Deadline",
  break: "Break / meal",
};
