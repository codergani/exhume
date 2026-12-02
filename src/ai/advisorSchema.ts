import { z } from 'zod'

export const advisorReplySchema = z.object({
  repos: z
    .array(
      z.object({
        repo: z.string().min(1).max(201),
        verdict: z.enum(['use', 'watch', 'skip']),
        alreadyExists: z.string().min(1).max(200),
        risks: z.string().min(1).max(200),
        nextStep: z.string().min(1).max(200),
      }),
    )
    .min(2)
    .max(3),
  overall: z.string().min(1).max(400),
})
