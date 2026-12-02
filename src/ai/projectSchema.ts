import { z } from 'zod'

const repoItem = z.object({
  repo: z.string().min(1).max(210),
  verdict: z.enum(['use', 'watch', 'skip']),
  alreadyExists: z.string().min(1).max(200),
  fitsIdea: z.string().min(1).max(200),
  doesNotFit: z.string().min(1).max(200),
})

export const projectReplySchema = z.object({
  readiness: z.enum(['start-now', 'start-with-caution', 'not-yet']),
  readinessReason: z.string().min(1).max(300),
  firstSteps: z.array(z.string().min(1).max(200)).min(3).max(5),
  repos: z.array(repoItem).min(2).max(10),
  missing: z.array(z.string().min(1).max(200)).max(5),
  checkOut: z.array(z.string().min(1).max(200)).max(5),
  beforeYouDecide: z.array(z.string().min(1).max(200)).max(5),
  overall: z.string().min(1).max(400),
})
