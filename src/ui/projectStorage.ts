import { projectReplySchema } from '../ai/projectSchema'
import { autopsyReportSchema } from '../ai/schema'
import { PROJECTS_KEY, parseProjects, serializeProjects, type Project } from '../lib/projects'

/** Reads the projects. Never throws and never logs; unreadable storage gives `available: false`. */
export function readProjects(): { projects: Project[]; available: boolean } {
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY)
    return { projects: parseProjects(raw, autopsyReportSchema, projectReplySchema), available: true }
  } catch {
    return { projects: [], available: false }
  }
}

/** Writes the projects. Returns false when the browser refuses; never throws. */
export function writeProjects(projects: Project[]): boolean {
  try {
    window.localStorage.setItem(PROJECTS_KEY, serializeProjects(projects))
    return true
  } catch {
    return false
  }
}

let counter = 0

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    // fall through to the counter id
  }
  counter += 1
  return `${Date.now().toString(36)}-${counter.toString(36)}`
}

/** A fresh project id matching ^[A-Za-z0-9-]{1,64}$. */
export function newProjectId(): string {
  return newId()
}

/** A fresh project-repo id matching ^[A-Za-z0-9-]{1,64}$. */
export function newRepoId(): string {
  return newId()
}
