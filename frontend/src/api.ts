export type NodeData = {
  id: string
  repo_id: string
  type: string
  name: string
  path: string
  language?: string
  start_line?: number
  end_line?: number
  extension?: string
  size_bytes?: number
  preview?: string
  signature?: string
  docstring?: string
  external?: boolean
}
export type EdgeData = {
  source: string
  target: string
  type: string
  confidence?: string
}
export type GraphData = {
  nodes: NodeData[]
  edges: EdgeData[]
  total?: number
  has_more?: boolean
  truncated?: boolean
}
export type Repo = {
  id: string
  name: string
  url?: string
  status: string
  progress?: number
  stats?: Record<string, number | string>
}
export type NodeDetail = { node: NodeData; snippet: string }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }
  })
  const raw = await response.text()
  let data: any = {}
  try { data = raw ? JSON.parse(raw) : {} } catch { data = { detail: raw } }
  if (!response.ok) {
    const message = data.detail || data.message || `Request failed (${response.status})`
    throw new Error(typeof message === 'string' ? message : JSON.stringify(message))
  }
  return data as T
}

export const api = {
  health: () => request<{status:string;database:string}>('/api/health'),
  repos: () => request<Repo[]>('/api/repos'),
  addRepo: (url: string) => request<{id:string;name:string;status:string}>('/api/repos', {
    method: 'POST', body: JSON.stringify({url})
  }),
  status: (id: string) => request<any>(`/api/repos/${encodeURIComponent(id)}/status`),
  stats: (id: string) => request<any>(`/api/repos/${encodeURIComponent(id)}/stats`),
  graph: (id: string, mode: 'overview'|'all' = 'overview', limit = 450) =>
    request<GraphData>(`/api/repos/${encodeURIComponent(id)}/graph?mode=${mode}&limit=${limit}`),
  expand: (id: string, nodeId: string) =>
    request<GraphData>(`/api/repos/${encodeURIComponent(id)}/expand?node_id=${encodeURIComponent(nodeId)}&limit=120`),
  detail: (id: string, nodeId: string) =>
    request<NodeDetail>(`/api/repos/${encodeURIComponent(id)}/node?node_id=${encodeURIComponent(nodeId)}`),
  search: (id: string, q: string, mode: 'hybrid'|'semantic'|'keyword' = 'hybrid') =>
    request<{results:(NodeData & {score?:number;match?:string})[];mode:string;semantic_available:boolean}>(`/api/repos/${encodeURIComponent(id)}/search?q=${encodeURIComponent(q)}&mode=${mode}&limit=80`),
  ask: (id: string, question: string, history: {role:string;content:string}[]) =>
    request<{answer:string;sources:{id:string;name:string;type:string;path:string;start_line?:number;end_line?:number}[];model:string}>(`/api/repos/${encodeURIComponent(id)}/ask`, {method:'POST', body:JSON.stringify({question,history})}),
  deleteRepo: (id: string) => request<{deleted:string;local_clone_removed:boolean;graph_data_removed:boolean}>(`/api/repos/${encodeURIComponent(id)}`, {method:'DELETE'}),
  reindex: (id: string) => request<{id:string;status:string}>(`/api/repos/${encodeURIComponent(id)}/reindex`, {method:'POST'}),
  source: (id: string, nodeId: string) =>
    request<NodeDetail>(`/api/repos/${encodeURIComponent(id)}/node?node_id=${encodeURIComponent(nodeId)}`),
  files: (id: string, q = '') =>
    request<{files:NodeData[];total:number}>(`/api/repos/${encodeURIComponent(id)}/files?q=${encodeURIComponent(q)}&limit=500`)
}
