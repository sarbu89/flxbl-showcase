import type { TypedFlxblClient, Client, Project } from '../flxbl/_generated';

export interface ProjectWithFeedbackIds extends Project {
  feedbackIds: string[];
}

export interface WorkspaceStructure {
  clients: Client[];
  projects: ProjectWithFeedbackIds[];
  /** feedbackId -> its project and client (from the HAS_FEEDBACK / HAS_PROJECT graph). */
  feedbackProject: Record<string, { project: ProjectWithFeedbackIds; client: Client | null }>;
  projectsByClient: Record<string, ProjectWithFeedbackIds[]>;
  clientByProject: Record<string, Client>;
}

interface RawProject extends Project {
  feedbacks?: Array<{ id: string }>;
}
interface RawClient extends Client {
  projects?: RawProject[];
}

const STRUCTURE_QUERY = `
  query RelayDeskStructure {
    clients(limit: 100, orderBy: [{ field: "name", direction: ASC }]) {
      id
      createdAt
      updatedAt
      name
      industry
      contactEmail
      status
      notes
      projects(limit: 100, orderBy: [{ field: "name", direction: ASC }]) {
        id
        createdAt
        updatedAt
        name
        summary
        ownerName
        status
        targetDate
        feedbacks(limit: 200) {
          id
        }
      }
    }
  }
`;

function build(
  rawClients: Array<Omit<Client, 'createdAt' | 'updatedAt'> & Partial<Pick<Client, 'createdAt' | 'updatedAt'>> & { projects?: RawProject[] }>,
): WorkspaceStructure {
  const clients: Client[] = [];
  const projects: ProjectWithFeedbackIds[] = [];
  const feedbackProject: WorkspaceStructure['feedbackProject'] = {};
  const projectsByClient: Record<string, ProjectWithFeedbackIds[]> = {};
  const clientByProject: Record<string, Client> = {};

  for (const raw of rawClients) {
    const client: Client = {
      id: raw.id,
      name: raw.name,
      industry: raw.industry,
      contactEmail: raw.contactEmail,
      status: raw.status,
      notes: raw.notes,
      createdAt: raw.createdAt ?? '',
      updatedAt: raw.updatedAt ?? '',
    };
    clients.push(client);
    projectsByClient[client.id] = [];

    for (const rp of raw.projects ?? []) {
      const { feedbacks = [], ...rest } = rp;
      const project: ProjectWithFeedbackIds = {
        id: rest.id,
        name: rest.name,
        summary: rest.summary,
        ownerName: rest.ownerName,
        status: rest.status,
        targetDate: rest.targetDate,
        createdAt: rest.createdAt ?? '',
        updatedAt: rest.updatedAt ?? '',
        feedbackIds: feedbacks.map((f) => f.id),
      };
      projects.push(project);
      projectsByClient[client.id].push(project);
      clientByProject[project.id] = client;
      for (const fid of project.feedbackIds) feedbackProject[fid] = { project, client };
    }
  }
  return { clients, projects, feedbackProject, projectsByClient, clientByProject };
}

/**
 * Load clients, projects and the feedback->project mapping in one GraphQL request
 * (the schema exposes Client.projects -> Project.feedbacks). Falls back to the
 * generated REST collections + relationship helpers if GraphQL is unavailable.
 */
export async function loadStructure(client: TypedFlxblClient, tenantId: string): Promise<WorkspaceStructure> {
  try {
    const res = await client.graphql<{ clients?: RawClient[] }>(tenantId, STRUCTURE_QUERY);
    if (res.errors?.length) throw new Error(res.errors[0].message);
    if (res.data?.clients) {
      const structure = build(res.data.clients);
      if (structure.clients.length > 0) return structure;
    }
  } catch {
    /* fall through to REST below */
  }

  const [clientsRes, projectsRes] = await Promise.all([
    client.clients.findMany({ orderBy: 'name', orderDirection: 'ASC', limit: 100 }),
    client.projects.findMany({ orderBy: 'name', orderDirection: 'ASC', limit: 100 }),
  ]);
  const clients = (clientsRes.items ?? []).map((c) => ({ ...c, createdAt: c.createdAt ?? '', updatedAt: c.updatedAt ?? '' }));
  const projectsBase = projectsRes.items ?? [];
  const byProject: Record<string, ProjectWithFeedbackIds> = {};
  for (const p of projectsBase) byProject[p.id] = { ...p, feedbackIds: [] };
  const rawClients = clients.map((c) => ({ ...c, projects: [] as RawProject[] }));
  for (const c of rawClients) {
    try {
      const rel = await client.clients.relationships(c.id).hasProject.list({ direction: 'out', limit: 100 });
      for (const p of rel.items) {
        const target = byProject[p.id];
        if (!target) continue;
        c.projects.push({ ...target } as RawProject);
        try {
          const frel = await client.projects.relationships(p.id).hasFeedback.list({ direction: 'out', limit: 200 });
          target.feedbackIds = frel.items.map((f) => f.id);
        } catch {
          /* leave empty */
        }
      }
    } catch {
      /* leave empty */
    }
  }
  return build(rawClients);
}
