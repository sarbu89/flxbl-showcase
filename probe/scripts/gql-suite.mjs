import fs from 'node:fs';
import { loadCred, raw, makeRecorder } from './lib.mjs';
const a = loadCred('alpha');
const { rec, save } = makeRecorder('graphql');
const G = `/api/v1/dynamic-gql/${a.tenantId}`;
async function gql(query, variables) { return raw('POST', G, { token: a.jwt, body: { query, variables } }); }
function names(r) { const arr = r.json?.data?.tasks; return arr ? arr.map(x => x.title).join('|') : (r.json ? JSON.stringify(r.json).slice(0, 400) : r.text.slice(0, 300)); }
const cases = [];
cases.push(['G01 basic tasks', `query { tasks(where:{title:{startsWith:"QA1 "}}, orderBy:[{field:"title",direction:ASC}], limit:10){ id title priority done dueAt estimateHours } }`]);
cases.push(['G02 where equals done', `query { tasks(where:{done:{equals:false}}, limit:20){ title } }`]);
cases.push(['G03 where not', `query { tasks(where:{priority:{not:low}}, limit:20){ title } }`]);
cases.push(['G04 where enum direct', `query { tasks(where:{priority:high}, limit:20){ title } }`]);
cases.push(['G05 where enum object (expected error)', `query { tasks(where:{priority:{equals:"high"}}, limit:20){ title } }`]);
cases.push(['G06 strings in', `query { tasks(where:{title:{in:["QA1 banana task","QA1 date task"]}}, limit:20){ title } }`]);
cases.push(['G07 isNull dueAt', `query { tasks(where:{dueAt:{isNull:true}}, limit:20){ title } }`]);
cases.push(['G08 number gt', `query { tasks(where:{estimateHours:{gt:2}}, limit:20){ title } }`]);
cases.push(['G09 AND OR', `query { tasks(where:{AND:[{OR:[{priority:low},{priority:high}]},{done:{equals:true}}]}, limit:20){ title } }`]);
cases.push(['G10 search apple', `query { tasks(search:"apple", limit:20){ title } }`]);
cases.push(['G11 search + where', `query { tasks(search:"apple", where:{done:{equals:true}}, limit:20){ title } }`]);
cases.push(['G12 count', `query { tasksCount(where:{title:{startsWith:"QA1 "}}) }`]);
cases.push(['G13 connection first2', `query { tasksConnection(first:2, where:{title:{startsWith:"QA1 "}}, orderBy:[{field:"title",direction:ASC}]){ edges { cursor node { title } } pageInfo { hasNextPage hasPreviousPage startCursor endCursor } totalCount } }`]);
cases.push(['G14 aggregate', `query { tasksAggregate(where:{title:{startsWith:"QA1 "}}){ count _sum{ estimateHours } _avg{ estimateHours } _min{ dueAt } _max{ dueAt } } }`]);
cases.push(['G15 nested traversal', `query { workspaces(where:{name:{startsWith:"QA1 "}}){ name tasks(where:{title:{contains:"apple"}}){ title } notes { body } } }`]);
cases.push(['G16 introspection', `query { __schema { queryType { name } mutationType { name } } }`]);
cases.push(['G17 unknown field', `query { tasks { nope } }`]);
cases.push(['G18 invalid enum', `query { tasks(where:{priority:"urgent"}){ title } }`]);
cases.push(['G19 wrong arg type', `query { tasks(limit:"ten"){ title } }`]);
cases.push(['G20 missing required arg mutation', `mutation { createTask(input:{title:"x"}){ id } }`]);
cases.push(['G21 syntax error', `query { tasks { title }`]);
cases.push(['G22 single task by id', `query { task(id:"${JSON.parse(fs.readFileSync('/tmp/flxbl-probe/secrets/alpha-qa-data.json','utf8')).taskIds[0]}"){ title priority } }`]);
cases.push(['G23 task not found', `query { task(id:"node_0000000000000_doesnotexist"){ title } }`]);
cases.push(['G24 createTask mutation', `mutation { createTask(input:{title:"QA1 gql created", done:false, priority:"medium", estimateHours:1.5}){ id title priority estimateHours } }`]);
let createdId = null;
for (const [id, query, variables] of cases) {
  const r = await gql(query, variables);
  let detail;
  if (id.startsWith('G01') || id.startsWith('G02') || id.startsWith('G03') || id.startsWith('G04') || id.startsWith('G06') || id.startsWith('G07') || id.startsWith('G08') || id.startsWith('G09') || id.startsWith('G10') || id.startsWith('G11')) detail = names(r);
  else if (id.startsWith('G13')) detail = r.json?.data?.tasksConnection ? { titles: r.json.data.tasksConnection.edges.map(e=>e.node.title), pageInfo: r.json.data.tasksConnection.pageInfo, totalCount: r.json.data.tasksConnection.totalCount } : r.text.slice(0,300);
  else if (id.startsWith('G15')) detail = r.json?.data?.workspaces?.map(w=>({name:w.name, tasks:w.tasks.map(t=>t.title), notes:w.notes.map(n=>n.body)}));
  else if (id.startsWith('G16')) detail = r.json?.data ? Object.keys(r.json.data.__schema||{}) : r.text.slice(0,200);
  else detail = r.text.slice(0, 700);
  if (id.startsWith('G24') && r.json?.data?.createTask?.id) createdId = r.json.data.createTask.id;
  rec(id, query.slice(0, 70), r, { detail: typeof detail === 'string' ? detail.slice(0,700) : detail });
}
// mutation lifecycle
if (createdId) {
  let r = await gql(`mutation($id:ID!){ updateTask(id:$id, input:{title:"QA1 gql updated", done:true}){ id title done priority } }`, { id: createdId });
  rec('G25', 'updateTask mutation', r, { detail: r.text.slice(0, 400) });
  r = await gql(`mutation($id:ID!){ deleteTask(id:$id) }`, { id: createdId });
  rec('G26', 'deleteTask mutation', r, { detail: r.text.slice(0, 400) });
  r = await gql(`query($id:ID!){ task(id:$id){ id title } }`, { id: createdId });
  rec('G27', 'task after delete', r, { detail: r.text.slice(0, 400) });
}
// wrong tenant path (uses alpha jwt on a random tenant id, and on beta when exists)
let r = await gql('query { tasks { title } }');
rec('G28', 'sanity direct', r, { detail: r.text.slice(0, 100) });
for (const [id, path, label] of [
  ['G29', '/api/v1/dynamic-gql/00000000-0000-0000-0000-000000000001', 'random tenant path with alpha jwt'],
  ['G30', '/api/v1/dynamic-gql/not-a-uuid', 'malformed tenant path'],
]) {
  const rr = await raw('POST', path, { token: a.jwt, body: { query: 'query { tasks { title } }' } });
  rec(id, label, rr, { detail: rr.text.slice(0, 400) });
}
save({ createdId });
