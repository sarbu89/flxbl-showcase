import type {
  Application,
  ApplicationStage,
  Candidate,
  CandidateSource,
  Client,
  ClientTier,
  Interview,
  InterviewFormat,
  InterviewOutcome,
  Job,
  JobEmploymentType,
  JobSeniority,
  JobStatus,
  JobWorkMode,
  TypedFlxblClient,
} from '../flxbl/_generated';

/**
 * Write flows built on the generated client's Dynamic REST collections and
 * typed relationship helpers. Each multi-step flow is explicit about ordering
 * and rolls the node back if a relationship write fails, so the graph is not
 * left with a half-linked application.
 */

export interface NewClientInput {
  companyName: string;
  industry?: string;
  contactName?: string;
  contactEmail?: string;
  tier: ClientTier;
  notes?: string;
}

export interface NewJobInput {
  clientId: string;
  title: string;
  location?: string;
  employmentType: JobEmploymentType;
  seniority: JobSeniority;
  status: JobStatus;
  salaryMin?: number;
  salaryMax?: number;
  openedAt?: string;
  workMode: JobWorkMode;
  equityBand?: string;
}

export interface NewCandidateInput {
  name: string;
  email?: string;
  headline?: string;
  skills?: string[];
  location?: string;
  source: CandidateSource;
  yearsExperience?: number;
  visaSponsorship?: boolean;
}

export interface NewApplicationInput {
  candidateId: string;
  jobId: string;
  stage: ApplicationStage;
  score?: number;
  notes?: string;
  appliedAt?: string;
}

export interface NewInterviewInput {
  applicationId: string;
  scheduledAt: string;
  format: InterviewFormat;
  interviewer?: string;
  outcome?: InterviewOutcome;
  feedback?: string;
  /** Move a sourced/screening application into the Interview stage. */
  advanceStage?: boolean;
  applicationStage?: ApplicationStage;
}

function tidy<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out as T;
}

export async function createClient(db: TypedFlxblClient, input: NewClientInput): Promise<Client> {
  return db.clients.create(tidy({ ...input }) as never);
}

export async function createJob(db: TypedFlxblClient, input: NewJobInput): Promise<Job> {
  const { clientId, ...fields } = input;
  if (!clientId) throw new Error('Choose a client for this role.');
  const job = await db.jobs.create(tidy({ ...fields }) as never);
  try {
    await db.clients.relationships(clientId).hasJob.create(job.id);
  } catch (err) {
    try {
      await db.jobs.delete(job.id);
    } catch {
      /* rollback is best-effort; surface the original error */
    }
    throw err;
  }
  return job;
}

export async function createCandidate(db: TypedFlxblClient, input: NewCandidateInput): Promise<Candidate> {
  const payload = tidy({ ...input }) as never;
  return db.candidates.create(payload);
}

export async function createApplication(
  db: TypedFlxblClient,
  input: NewApplicationInput,
): Promise<Application> {
  if (!input.candidateId || !input.jobId) throw new Error('Choose both a candidate and a role.');
  const { candidateId, jobId, ...fields } = input;
  const app = await db.applications.create(tidy({ ...fields }) as never);
  try {
    await db.jobs.relationships(jobId).hasApplication.create(app.id);
    await db.candidates.relationships(candidateId).submittedApplication.create(app.id);
  } catch (err) {
    // Fail fast and roll back the orphaned application node.
    try {
      await db.applications.delete(app.id);
    } catch {
      /* best effort */
    }
    throw err;
  }
  return app;
}

export async function scheduleInterview(
  db: TypedFlxblClient,
  input: NewInterviewInput,
): Promise<{ interview: Interview; application?: Application }> {
  const { applicationId, advanceStage, applicationStage, ...fields } = input;
  if (!applicationId) throw new Error('Choose an application for this interview.');
  const interview = await db.interviews.create(
    tidy({
      scheduledAt: fields.scheduledAt,
      format: fields.format,
      interviewer: fields.interviewer,
      outcome: fields.outcome ?? 'pending',
      feedback: fields.feedback,
    }) as never,
  );
  try {
    await db.applications.relationships(applicationId).hasInterview.create(interview.id);
  } catch (err) {
    try {
      await db.interviews.delete(interview.id);
    } catch {
      /* best effort */
    }
    throw err;
  }
  let application: Application | undefined;
  if (advanceStage && (applicationStage === 'sourced' || applicationStage === 'screening')) {
    application = await db.applications.update(applicationId, { stage: 'interview' });
  }
  return { interview, application };
}

export async function recordInterviewOutcome(
  db: TypedFlxblClient,
  interviewId: string,
  input: { outcome: InterviewOutcome; feedback?: string; interviewer?: string },
): Promise<Interview> {
  return db.interviews.update(interviewId, tidy({ ...input }) as never);
}

export async function updateApplication(
  db: TypedFlxblClient,
  applicationId: string,
  patch: { stage?: ApplicationStage; score?: number; notes?: string },
): Promise<Application> {
  return db.applications.update(applicationId, tidy({ ...patch }) as never);
}

export async function updateJobStatus(
  db: TypedFlxblClient,
  jobId: string,
  patch: { status?: JobStatus },
): Promise<Job> {
  return db.jobs.update(jobId, patch as never);
}

export async function updateJob(
  db: TypedFlxblClient,
  jobId: string,
  patch: Partial<NewJobInput>,
): Promise<Job> {
  const { clientId: _clientId, ...fields } = patch;
  return db.jobs.update(jobId, tidy({ ...fields }) as never);
}
