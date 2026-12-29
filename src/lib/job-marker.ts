// Public job fingerprint: no secrets, only the exact validated job record.
import { createHash } from 'node:crypto'
import type { Job } from './schema.ts'
export const jobMarker = (j: Job) => createHash('sha256').update(JSON.stringify(j)).digest('hex')
