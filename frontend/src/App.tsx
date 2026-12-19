import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, Boxes, Braces, Check, MessageCircle, Send, Sparkles,
  ChevronDown, ChevronRight, CircleHelp, Code2, Command, Database, FileCode2,
  FileSearch, Folder, GitBranch, GitCommitHorizontal, GitFork, Github, Layers3,
  LoaderCircle, Maximize2, Network, PanelLeftClose, PanelRightClose, Plus,
  RefreshCw, Search, Settings2, ShieldCheck, Terminal, Trash2,
  UploadCloud, X, Zap
} from 'lucide-react'
import Graph from './Graph'
import { api, type EdgeData, type GraphData, type NodeData, type Repo } from './api'

type Tab = 'overview' | 'graph' | 'files' | 'search' | 'assistant'
const emptyGraph: GraphData = {nodes: [], edges: []}

function formatNumber(value: unknown) {
  return typeof value === 'number' ? value.toLocaleString() : '—'
}
function statusLabel(status?: string) {
  if (status === 'ready') return 'Indexed'
  if (status === 'error') return 'Failed'
  if (status === 'cloning') return 'Cloning'
  if (status === 'parsing') return 'Analyzing'
  if (status === 'writing') return 'Building graph'
  if (status === 'queued') return 'Queued'
  return 'Connecting'
}

export default function App() {
  const [repos, setRepos] = useState<Repo[]>([])
  const [selectedRepo, setSelectedRepo] = useState<string>('')
  const [tab, setTab] = useState<Tab>('overview')
  const [graph, setGraph] = useState<GraphData>(emptyGraph)
  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null)
  const [snippet, setSnippet] = useState('')
  const [repoUrl, setRepoUrl] = useState('')
  const [searchText, setSearchText] = useState('')
  const [searchMode, setSearchMode] = useState<'hybrid'|'semantic'|'keyword'>('hybrid')
  const [searchModeStatus, setSearchModeStatus] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState<{role:'user'|'assistant';content:string;sources?:any[]}[]>([])
  const [chatBusy, setChatBusy] = useState(false)
  const [reindexBusy, setReindexBusy] = useState(false)
  const [searchResults, setSearchResults] = useState<NodeData[]>([])
  const [searchSelection, setSearchSelection] = useState<NodeData | null>(null)
  const [searchSnippet, setSearchSnippet] = useState('')
  const [searchSnippetLoading, setSearchSnippetLoading] = useState(false)
  const [searchSnippetError, setSearchSnippetError] = useState('')
  const [files, setFiles] = useState<NodeData[]>([])
  const [fileFilter, setFileFilter] = useState('')
  const [health, setHealth] = useState<'checking'|'online'|'offline'>('checking')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [showConnect, setShowConnect] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [showDetails, setShowDetails] = useState(true)
  const [filterTypes, setFilterTypes] = useState<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const activeRepo = repos.find(r => r.id === selectedRepo)
  const activeStatus = activeRepo?.status || 'ready'
  const isIndexing = ['queued','cloning','parsing','writing'].includes(activeStatus)

  const refreshRepos = useCallback(async () => {
    try {
      const [items, ping] = await Promise.all([api.repos(), api.health()])
      setRepos(items)
      setHealth(ping.status === 'ok' ? 'online' : 'offline')
      setSelectedRepo(current => current || items.find(x => x.status !== 'error')?.id || '')
    } catch {
      setHealth('offline')
    }
  }, [])

  useEffect(() => { refreshRepos() }, [refreshRepos])
  useEffect(() => { setChatMessages([]); setSearchSelection(null); setSearchSnippet('') }, [selectedRepo])
  useEffect(() => {
    const id = window.setInterval(refreshRepos, 7000)
    return () => window.clearInterval(id)
  }, [refreshRepos])

  const loadGraph = useCallback(async (repoId: string) => {
    if (!repoId) return
    try {
      const data = await api.graph(repoId, 'overview', 450)
      setGraph(data)
    } catch (e) { setError((e as Error).message) }
  }, [])

  useEffect(() => {
    if (selectedRepo && activeStatus === 'ready') loadGraph(selectedRepo)
    else if (!selectedRepo) setGraph(emptyGraph)
  }, [selectedRepo, activeStatus, loadGraph])

  useEffect(() => {
    if (!selectedRepo || !isIndexing) return
    let live = true
    const poll = async () => {
      try {
        const status = await api.status(selectedRepo)
        if (!live) return
        setRepos(old => old.map(repo => repo.id === selectedRepo ? {...repo, ...status} : repo))
        if (status.status === 'ready') {
          await loadGraph(selectedRepo)
          setToast('Repository indexed successfully')
          window.setTimeout(() => setToast(''), 3500)
        }
        if (status.status === 'error') setError(status.error || 'Indexing failed. Check API logs.')
      } catch (e) { if (live) setError((e as Error).message) }
    }
    poll()
    const id = window.setInterval(poll, 1800)
    return () => { live = false; window.clearInterval(id) }
  }, [selectedRepo, isIndexing, loadGraph])

  useEffect(() => {
    if (!selectedRepo || !selectedNode) { setSnippet(''); return }
    let live = true
    api.detail(selectedRepo, selectedNode.id).then(result => {
      if (live) setSnippet(result.snippet)
    }).catch(() => { if (live) setSnippet('') })
    return () => { live = false }
  }, [selectedRepo, selectedNode?.id])

  useEffect(() => {
    if (tab !== 'search' || !selectedRepo || !searchText.trim()) {
      setSearchResults([])
      setSearchSelection(null)
      setSearchSnippet('')
      setSearchSnippetError('')
      setSearchModeStatus('')
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      api.search(selectedRepo, searchText.trim(), searchMode).then(r => {
        if (!live) return
        setSearchResults(r.results)
        setSearchModeStatus(r.semantic_available ? 'Semantic ranking active' : searchMode === 'keyword' ? 'Keyword search active' : 'Keyword fallback · reindex this repository to build local semantic embeddings')
        if (searchSelection && !r.results.some(item => item.id === searchSelection.id)) {
          setSearchSelection(null)
          setSearchSnippet('')
          setSearchSnippetError('')
        }
      }).catch(e => { if (live) { setSearchSnippetError((e as Error).message); setSearchModeStatus((e as Error).message) } })
    }, 220)
    return () => { live = false; window.clearTimeout(timer) }
  }, [tab, selectedRepo, searchText, searchMode])

  useEffect(() => {
    if (tab !== 'files' || !selectedRepo) return
    let live = true
    api.files(selectedRepo, fileFilter).then(r => { if (live) setFiles(r.files) })
      .catch(e => { if (live) setError((e as Error).message) })
    return () => { live = false }
  }, [tab, selectedRepo, fileFilter])

  const addRepository = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!repoUrl.trim()) return
    setBusy(true); setError('')
    try {
      const result = await api.addRepo(repoUrl.trim())
      setSelectedRepo(result.id)
      setRepoUrl('')
      setShowConnect(false)
      setTab('overview')
      setRepos(old => [{id: result.id, name: result.name, status: 'queued', progress: 0}, ...old.filter(r => r.id !== result.id)])
      setToast('Repository queued for indexing')
      window.setTimeout(() => setToast(''), 3000)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  const handleExpand = async (node: NodeData) => {
    if (!selectedRepo) return
    try {
      const result = await api.expand(selectedRepo, node.id)
      setGraph(old => {
        const map = new Map(old.nodes.map(n => [n.id, n]))
        result.nodes.forEach(n => map.set(n.id, n))
        const edgeMap = new Map<string, EdgeData>()
        ;[...old.edges, ...result.edges].forEach(e => edgeMap.set(`${e.source}|${e.type}|${e.target}`, e))
        return {...old, nodes: [...map.values()], edges: [...edgeMap.values()]}
      })
      setSelectedNode(node)
      setTab('graph')
      if (result.truncated) setToast('Showing the first 120 nearby relationships')
    } catch (e) { setError((e as Error).message) }
  }

  const selectNode = (node: NodeData) => {
    setSelectedNode(node)
    setShowDetails(true)
  }

  const visibleGraph = useMemo(() => {
    if (!filterTypes.length) return graph
    const nodes = graph.nodes.filter(n => filterTypes.includes(n.type))
    const ids = new Set(nodes.map(n => n.id))
    return {...graph, nodes, edges: graph.edges.filter(e => ids.has(e.source) && ids.has(e.target))}
  }, [graph, filterTypes])

  const loadSearchSnippet = async (node: NodeData) => {
    if (!selectedRepo) return
    setSearchSelection(node)
    setSearchSnippet('')
    setSearchSnippetError('')
    setSearchSnippetLoading(true)
    try {
      const detail = await api.source(selectedRepo, node.id)
      setSearchSnippet(detail.snippet || '')
      if (!detail.snippet) setSearchSnippetError('No source preview is available for this item.')
    } catch (e) {
      setSearchSnippetError((e as Error).message)
    } finally {
      setSearchSnippetLoading(false)
    }
  }

  const copySearchSnippet = async () => {
    if (!searchSnippet) return
    try {
      await navigator.clipboard.writeText(searchSnippet)
      setToast('Source snippet copied')
      window.setTimeout(() => setToast(''), 2200)
    } catch {
      setSearchSnippetError('Clipboard access is unavailable in this browser context.')
    }
  }

  const focusSearchResult = async (node: NodeData) => {
    selectNode(node)
    setTab('graph')
    if (!graph.nodes.some(n => n.id === node.id)) await handleExpand(node)
  }

  const sendChatMessage = async (event: React.FormEvent) => {
    event.preventDefault()
    const question = chatInput.trim()
    if (!question || !selectedRepo || chatBusy) return
    const prior = chatMessages.map(m => ({role:m.role, content:m.content}))
    setChatMessages(old => [...old, {role:'user', content:question}])
    setChatInput(''); setChatBusy(true); setError('')
    try {
      const result = await api.ask(selectedRepo, question, prior)
      setChatMessages(old => [...old, {role:'assistant', content:result.answer, sources:result.sources}])
    } catch (e) {
      setChatMessages(old => [...old, {role:'assistant', content:`I couldn't complete that request: ${(e as Error).message}`}])
    } finally { setChatBusy(false) }
  }

  const reindexRepository = async () => {
    if (!selectedRepo || reindexBusy || isIndexing) return
    setReindexBusy(true); setError('')
    try {
      await api.reindex(selectedRepo)
      setRepos(old => old.map(repo => repo.id === selectedRepo ? {...repo, status:'queued', progress:0, message:'Reindex queued…'} : repo))
      setToast('Repository reindex queued')
    } catch (e) { setError((e as Error).message) }
    finally { setReindexBusy(false) }
  }

  const removeRepository = async () => {
    if (!selectedRepo || !window.confirm('Remove this repository from Graphite? Its local clone, graph nodes and semantic index will be deleted.')) return
    try {
      await api.deleteRepo(selectedRepo)
      setRepos(old => old.filter(r => r.id !== selectedRepo))
      setSelectedRepo('')
      setSelectedNode(null)
      setGraph(emptyGraph)
      setSearchResults([]); setSearchSelection(null); setSearchSnippet(''); setChatMessages([])
      setToast('Repository and its local data removed')
    } catch (e) { setError((e as Error).message) }
  }

  const nav = [
    {id:'overview' as Tab, label:'Overview', icon:Layers3},
    {id:'graph' as Tab, label:'Dependency graph', icon:Network},
    {id:'files' as Tab, label:'Files', icon:Folder},
    {id:'search' as Tab, label:'Code search', icon:Search},
    {id:'assistant' as Tab, label:'Ask Graphite', icon:MessageCircle}
  ]

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="mobile-menu icon-button" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle navigation"><Command size={18}/></button>
        <div className="brand">
          <div className="brand-mark"><Braces size={19}/></div>
          <span>graphite</span><span className="brand-version">4.0</span>
        </div>
        <div className="topbar-center"><span className="workspace-dot"/><span>Workspace</span><ChevronRight size={13}/><span className="muted">{activeRepo?.name || 'No repository selected'}</span></div>
        <div className="topbar-actions">
          <div className={`connection ${health}`}><span className="connection-dot"/>{health === 'online' ? 'API connected' : health === 'offline' ? 'API offline' : 'Connecting'}</div>
          <button className="icon-button" title="Refresh repositories" onClick={refreshRepos}><RefreshCw size={16}/></button>
          <a className="icon-button" title="API documentation" href="/docs" target="_blank" rel="noreferrer"><CircleHelp size={17}/></a>
          <div className="avatar">G</div>
        </div>
      </header>

      <div className={`workspace ${mobileNav ? 'nav-open' : ''}`}>
        <aside className="sidebar">
          <div className="sidebar-top">
            <div className="section-kicker">WORKSPACE</div>
            <button className="workspace-switch"><span className="workspace-icon"><Layers3 size={15}/></span><span>Personal workspace</span><ChevronDown size={14}/></button>
          </div>
          <div className="sidebar-section">
            <div className="section-heading"><span>Repositories</span><button className="tiny-icon" onClick={() => setShowConnect(true)} title="Add repository"><Plus size={15}/></button></div>
            {repos.length === 0 && <div className="empty-repos">No repositories yet.<br/>Connect a Git repository to begin.</div>}
            <div className="repo-list">
              {repos.map(repo => <button key={repo.id} className={`repo-item ${selectedRepo === repo.id ? 'active' : ''}`} onClick={() => {setSelectedRepo(repo.id);setSelectedNode(null);setMobileNav(false)}}>
                <span className="repo-icon"><Github size={15}/></span><span className="repo-copy"><span className="repo-name">{repo.name}</span><span className="repo-sub">{statusLabel(repo.status)}</span></span>
                <span className={`repo-state ${repo.status === 'ready' ? 'ready' : repo.status === 'error' ? 'error' : 'working'}`}/>
              </button>)}
            </div>
            <button className="add-repo-button" onClick={() => setShowConnect(true)}><Plus size={15}/> Add repository</button>
          </div>
          <div className="sidebar-section nav-section">
            <div className="section-kicker">EXPLORE</div>
            {nav.map(item => {
              const Icon = item.icon
              return <button key={item.id} className={`nav-item ${tab === item.id ? 'active' : ''}`} onClick={() => {setTab(item.id);setMobileNav(false)}}>
                <Icon size={16}/><span>{item.label}</span>{item.id === 'graph' && <span className="nav-shortcut">G</span>}
              </button>
            })}
          </div>
          <div className="sidebar-bottom">
            <div className="sidebar-promo"><div className="promo-icon"><GitBranch size={15}/></div><div><strong>Static analysis</strong><span>Repository structure and inferred dependencies.</span></div></div>
            <div className="sidebar-footer"><span>GRAPHITE ENGINE</span><span className="engine-status"><span/> OPERATIONAL</span></div>
          </div>
        </aside>

        <main className="main-content">
          {!selectedRepo ? (
            <div className="welcome-wrap">
              <div className="welcome-glow"/>
              <div className="welcome-content">
                <div className="eyebrow"><span className="eyebrow-line"/> CODE GRAPH WORKBENCH</div>
                <div className="welcome-icon"><Network size={28}/></div>
                <h1>Understand your code<br/><span>at every layer.</span></h1>
                <p>Map a repository into files, symbols and dependencies. Follow relationships, inspect implementation details and find the right code faster.</p>
                <form className="connect-form welcome-form" onSubmit={addRepository}>
                  <Github size={18}/><input value={repoUrl} onChange={e => setRepoUrl(e.target.value)} placeholder="https://github.com/owner/repository.git" aria-label="Git repository URL"/>
                  <button type="submit" disabled={busy || !repoUrl.trim()}>{busy ? <LoaderCircle className="spin" size={16}/> : <><span>Analyze repository</span><ArrowRight size={16}/></>}</button>
                </form>
                <div className="welcome-foot"><span><ShieldCheck size={14}/> Public HTTP(S) Git repositories</span><span><Zap size={14}/> Static analysis · No code execution</span></div>
                {error && <div className="error-banner">{error}</div>}
              </div>
            </div>
          ) : (
            <>
              <div className="page-heading">
                <div className="page-heading-copy">
                  <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={13}/><strong>{activeRepo?.name || selectedRepo}</strong></div>
                  <h1>{tab === 'overview' ? 'Repository overview' : tab === 'graph' ? 'Dependency graph' : tab === 'files' ? 'File explorer' : tab === 'search' ? 'Code search' : 'Ask Graphite'}</h1>
                  <p>{tab === 'overview' ? 'A high-level map of your repository structure.' : tab === 'graph' ? 'Explore how files and code symbols connect.' : tab === 'files' ? 'Browse indexed source files and configuration.' : tab === 'search' ? 'Find code by intent, symbol, filename or path.' : 'Ask questions and follow the evidence back to source.'}</p>
                </div>
                <div className="heading-actions">
                  <span className={`status-pill ${activeStatus}`}><span/>{statusLabel(activeStatus)}</span>
                  <button className="secondary-button" onClick={() => loadGraph(selectedRepo)}><RefreshCw size={14}/> Refresh</button>
                  <button className="secondary-button" onClick={reindexRepository} disabled={isIndexing||reindexBusy}>{reindexBusy?<LoaderCircle className="spin" size={14}/>:<GitCommitHorizontal size={14}/>} Reindex</button>
                  <button className="secondary-button danger-button" onClick={removeRepository}><Trash2 size={14}/> Remove</button>
                  <button className="primary-button" onClick={() => setShowConnect(true)}><Plus size={15}/> Add repo</button>
                </div>
              </div>

              {isIndexing && <div className="indexing-banner"><div className="indexing-symbol"><LoaderCircle className="spin" size={18}/></div><div className="indexing-copy"><strong>{activeRepo?.message || 'Indexing repository…'}</strong><span>Graphite is cloning, parsing and building the repository map.</span></div><div className="progress-wrap"><div className="progress-track"><span style={{width:`${activeRepo?.progress || 8}%`}}/></div><b>{activeRepo?.progress || 8}%</b></div></div>}
              {activeStatus === 'error' && <div className="error-banner"><strong>Indexing failed.</strong> {activeRepo?.error || 'Open API logs for the underlying error.'}</div>}
              {error && <div className="error-banner"><span>{error}</span><button onClick={() => setError('')}><X size={14}/></button></div>}

              {tab === 'overview' && (
                <div className="overview-view">
                  <div className="metric-grid">
                    <Metric icon={<Folder size={17}/>} label="Source files" value={formatNumber(activeRepo?.stats?.scanned_files ?? graph.nodes.filter(n=>n.type==='File').length)} tint="blue"/>
                    <Metric icon={<Braces size={17}/>} label="Code symbols" value={formatNumber(activeRepo?.stats?.symbols)} tint="green"/>
                    <Metric icon={<GitBranch size={17}/>} label="Relationships" value={formatNumber(activeRepo?.stats?.relationships ?? graph.edges.length)} tint="purple"/>
                    <Metric icon={<Database size={17}/>} label="Graph nodes" value={formatNumber(activeRepo?.stats?.nodes ?? graph.total)} tint="orange"/>
                  </div>
                  <div className="overview-grid">
                    <section className="panel graph-preview-panel">
                      <div className="panel-heading"><div><div className="panel-title">Repository structure</div><div className="panel-subtitle">Files and folders at a glance</div></div><button className="text-button" onClick={() => setTab('graph')}>Open graph <ArrowRight size={14}/></button></div>
                      {graph.nodes.length ? <div className="mini-graph"><Graph nodes={graph.nodes.slice(0,180)} edges={graph.edges} onSelect={selectNode} onExpand={handleExpand} onBackground={() => setSelectedNode(null)}/></div> : <EmptyPanel text={isIndexing ? 'Building your repository map…' : 'No graph data yet. Connect a repository to begin.'}/>}
                    </section>
                    <section className="panel summary-panel">
                      <div className="panel-heading"><div><div className="panel-title">Index summary</div><div className="panel-subtitle">Repository inventory</div></div><Activity size={17} className="panel-muted-icon"/></div>
                      <div className="summary-list">
                        <SummaryRow label="Directories" value={activeRepo?.stats?.directories}/>
                        <SummaryRow label="Scanned files" value={activeRepo?.stats?.scanned_files}/>
                        <SummaryRow label="Extracted symbols" value={activeRepo?.stats?.symbols}/>
                        <SummaryRow label="Relationships" value={activeRepo?.stats?.relationships}/>
                        <SummaryRow label="Skipped files" value={activeRepo?.stats?.skipped_files}/>
                      </div>
                      <div className="summary-note"><ShieldCheck size={15}/><span>Static analysis only. Graphite does not execute repository code.</span></div>
                      <button className="outline-wide" onClick={() => setTab('files')}>Browse indexed files <ArrowRight size={14}/></button>
                    </section>
                  </div>
                  <section className="panel recent-panel"><div className="panel-heading"><div><div className="panel-title">Explore by type</div><div className="panel-subtitle">Jump into the part of the codebase you need</div></div></div><div className="type-tiles">
                    <TypeTile icon={<Folder size={18}/>} title="Files" value={graph.nodes.filter(n=>n.type==='File').length} onClick={()=>setTab('files')}/>
                    <TypeTile icon={<Braces size={18}/>} title="Functions & methods" value={graph.nodes.filter(n=>['Function','Method'].includes(n.type)).length} onClick={()=>{setFilterTypes(['Function','Method']);setTab('graph')}}/>
                    <TypeTile icon={<Boxes size={18}/>} title="Classes & types" value={graph.nodes.filter(n=>['Class','Interface','Struct','Enum','Type'].includes(n.type)).length} onClick={()=>{setFilterTypes(['Class','Interface','Struct','Enum','Type']);setTab('graph')}}/>
                    <TypeTile icon={<GitFork size={18}/>} title="Dependencies" value={graph.edges.filter(e=>e.type==='IMPORTS').length} onClick={()=>setTab('graph')}/>
                  </div></section>
                </div>
              )}

              {tab === 'graph' && (
                <div className={`graph-workspace ${showDetails ? '' : 'details-hidden'}`}>
                  <div className="graph-toolbar">
                    <div className="graph-toolbar-left"><span className="graph-count">{visibleGraph.nodes.length} <small>visible nodes</small></span><span className="toolbar-divider"/><span className="graph-count">{visibleGraph.edges.length} <small>edges</small></span></div>
                    <div className="graph-toolbar-right">
                      <div className="filter-wrap"><Settings2 size={14}/><select value={filterTypes.join(',')} onChange={e=>setFilterTypes(e.target.value ? e.target.value.split(',') : [])}><option value="">All node types</option><option value="Repository,Directory,File">Files & folders</option><option value="Function,Method">Functions & methods</option><option value="Class,Interface,Struct,Enum,Type">Classes & types</option><option value="External">External modules</option></select></div>
                      <button className="icon-button" title="Toggle details" onClick={()=>setShowDetails(!showDetails)}><PanelRightClose size={16}/></button>
                    </div>
                  </div>
                  <div className="graph-stage">
                    {visibleGraph.nodes.length ? <Graph nodes={visibleGraph.nodes} edges={visibleGraph.edges} selectedId={selectedNode?.id} onSelect={selectNode} onExpand={handleExpand} onBackground={()=>setSelectedNode(null)}/> : <EmptyPanel text={isIndexing ? 'The graph will appear when indexing finishes.' : 'No nodes to display.'}/>}
                    <div className="graph-legend"><span><i className="legend-dot file"/> Files</span><span><i className="legend-dot function"/> Functions</span><span><i className="legend-dot class"/> Types</span><span><i className="legend-line import"/> Imports</span><span><i className="legend-line calls"/> Calls</span></div>
                    <div className="graph-hint">Click a node to inspect · Double-click to expand its neighborhood</div>
                  </div>
                  {showDetails && <aside className="details-panel">
                    <div className="details-heading"><div><span className="section-kicker">INSPECTOR</span><h3>{selectedNode?.name || 'Node details'}</h3></div><button className="tiny-icon" onClick={()=>setShowDetails(false)}><X size={16}/></button></div>
                    {selectedNode ? <div className="node-details">
                      <span className={`node-type-badge ${selectedNode.type.toLowerCase()}`}>{selectedNode.type}</span>
                      <div className="detail-block"><label>LOCATION</label><div className="path-value">{selectedNode.path || 'Repository root'}</div></div>
                      <div className="detail-pair"><div><label>LANGUAGE</label><span>{selectedNode.language || '—'}</span></div><div><label>LINE</label><span>{selectedNode.start_line ? `${selectedNode.start_line}${selectedNode.end_line && selectedNode.end_line !== selectedNode.start_line ? `–${selectedNode.end_line}` : ''}` : '—'}</span></div></div>
                      {selectedNode.preview && <div className="detail-block"><label>PREVIEW</label><p className="preview-text">{selectedNode.preview}</p></div>}
                      {selectedNode.docstring && <div className="detail-block"><label>DOCSTRING</label><p className="preview-text">{selectedNode.docstring}</p></div>}
                      <div className="detail-actions"><button className="primary-button full" onClick={()=>handleExpand(selectedNode)}><Maximize2 size={14}/> Expand neighborhood</button></div>
                      {snippet && <div className="code-preview"><div className="code-preview-head"><span><Code2 size={13}/> SOURCE PREVIEW</span><span>±5 lines</span></div><pre>{snippet}</pre></div>}
                    </div> : <div className="inspector-empty"><Network size={26}/><strong>Select a graph node</strong><span>Inspect its path, language, line range and nearby relationships.</span></div>}
                  </aside>}
                </div>
              )}

              {tab === 'files' && <div className="panel file-browser"><div className="file-toolbar"><div><div className="panel-title">Indexed files</div><div className="panel-subtitle">{files.length.toLocaleString()} files loaded</div></div><div className="search-input small"><Search size={15}/><input value={fileFilter} onChange={e=>setFileFilter(e.target.value)} placeholder="Filter paths…"/></div></div><div className="file-list">{files.map(file=><button className="file-row" key={file.id} onClick={()=>{selectNode(file);setTab('graph');handleExpand(file)}}><span className="file-type-icon"><FileCode2 size={16}/></span><span className="file-name-block"><strong>{file.name}</strong><small>{file.path}</small></span><span className="file-language">{file.language}</span><ChevronRight size={15}/></button>)}{!files.length && <EmptyPanel text="No matching files found." />}</div></div>}

              {tab === 'search' && <div className="search-workspace">
                <section className="panel search-page">
                  <div className="search-page-head">
                    <div className="panel-title">Search the codebase</div>
                    <div className="panel-subtitle">Describe what you are looking for, or search by symbol and path.</div>
                    <div className="search-input large"><Search size={18}/><input ref={searchRef} autoFocus value={searchText} onChange={e=>setSearchText(e.target.value)} placeholder="e.g. where is user authentication handled?"/><kbd>{searchResults.length} results</kbd></div>
                    <div className="search-mode-row"><label>Search mode</label><select value={searchMode} onChange={e=>setSearchMode(e.target.value as any)}><option value="hybrid">Hybrid · recommended</option><option value="semantic">Semantic</option><option value="keyword">Keyword</option></select><span>{searchModeStatus || (searchMode === "keyword" ? "Exact terms and identifiers" : "Semantic ranking requires an API key and a fresh index")}</span></div>
                  </div>
                  <div className="search-results">
                    {searchResults.map(result=><div className={`search-result-row ${searchSelection?.id === result.id ? 'selected' : ''}`} key={result.id}>
                      <button className="search-result-main" onClick={()=>loadSearchSnippet(result)}>
                        <span className={`result-icon ${result.type.toLowerCase()}`}>{result.type==='File'?<FileCode2 size={17}/>:result.type==='Function'||result.type==='Method'?<Braces size={17}/>:<Boxes size={17}/>}</span>
                        <span className="result-copy"><strong>{result.name}</strong><small>{result.path || 'Repository root'}{result.start_line ? ` · line ${result.start_line}` : ''}</small></span>
                        <span className="result-kind">{result.type}</span>{(result as any).match && <span className="match-kind">{(result as any).match}</span>}
                      </button>
                      <button className="result-open-graph" title="Open in dependency graph" onClick={()=>focusSearchResult(result)}><Network size={15}/></button>
                    </div>)}
                    {searchText && !searchResults.length && <EmptyPanel text="No matching symbols or paths. Try a broader query."/>}
                    {!searchText && <EmptyPanel text="Describe a feature, behavior, symbol or file to find relevant code."/>}
                  </div>
                </section>
                <section className="panel search-source-panel">
                  <div className="search-source-heading"><div><div className="panel-title">Source preview</div><div className="panel-subtitle">Select a search result to inspect its code.</div></div>
                    {searchSelection && <div className="source-heading-actions"><span className="source-language">{searchSelection.language || searchSelection.type}</span><button className="secondary-button" onClick={copySearchSnippet} disabled={!searchSnippet}><Code2 size={13}/> Copy code</button></div>}
                  </div>
                  {searchSelection && <div className="source-file-meta"><strong>{searchSelection.name}</strong><span>{searchSelection.path}</span><span>{searchSelection.start_line ? `Lines ${searchSelection.start_line}${searchSelection.end_line && searchSelection.end_line !== searchSelection.start_line ? `–${searchSelection.end_line}` : ''}` : 'File source'}</span></div>}
                  {searchSnippetLoading ? <div className="source-empty"><LoaderCircle className="spin" size={18}/> Loading source…</div>
                    : searchSnippet ? <pre className="search-source-code"><code>{searchSnippet}</code></pre>
                    : <div className="source-empty">{searchSnippetError || 'Code will appear here when you select a result.'}</div>}
                </section>
              </div>}

              {tab === 'assistant' && <section className="panel assistant-panel">
                <div className="assistant-header"><div className="assistant-mark"><MessageCircle size={19}/></div><div><div className="panel-title">Ask about this repository</div><div className="panel-subtitle">Answers are grounded in indexed source files and symbols.</div></div><span className="assistant-model">CODE-AWARE</span></div>
                <div className="assistant-messages">
                  {!chatMessages.length && <div className="assistant-empty"><div className="assistant-empty-icon"><Sparkles size={22}/></div><h3>Explore the code, in plain language.</h3><p>Ask how a feature works, where data is validated, or which modules depend on a component.</p><div className="prompt-suggestions"><button onClick={()=>setChatInput('Where does the application handle user authentication?')}>Where is authentication handled?</button><button onClick={()=>setChatInput('Explain the main request flow from the API route to the database.')}>Explain the request flow</button><button onClick={()=>setChatInput('Which files would I need to change to add a new feature?')}>How do I add a feature?</button></div></div>}
                  {chatMessages.map((message, index)=><div className={`chat-message ${message.role}`} key={index}><div className="chat-role">{message.role === 'user' ? 'YOU' : 'GRAPHITE'}</div><div className="chat-bubble">{message.content}</div>{message.sources?.length ? <div className="chat-sources"><span>REFERENCES</span>{message.sources.map((source:any)=><button key={source.id} onClick={()=>{setSearchText(source.name || source.path);setTab('search')}}><Code2 size={12}/>{source.path}{source.start_line ? `:${source.start_line}` : ''}</button>)}</div> : null}</div>)}
                  {chatBusy && <div className="chat-message assistant"><div className="chat-role">GRAPHITE</div><div className="chat-bubble thinking"><LoaderCircle className="spin" size={15}/> Reading repository context…</div></div>}
                </div>
                <form className="assistant-composer" onSubmit={sendChatMessage}><textarea value={chatInput} onChange={e=>setChatInput(e.target.value)} placeholder="Ask a question about this codebase…" rows={2} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();(e.currentTarget.form as HTMLFormElement)?.requestSubmit()}}}/><button className="primary-button" type="submit" disabled={!chatInput.trim()||chatBusy}><Send size={15}/> Send</button></form>
                <div className="assistant-footnote"><ShieldCheck size={13}/> Uses retrieved repository context. Source excerpts are sent to Google Gemini when chat is enabled.</div>
              </section>}
            </>
          )}
        </main>
      </div>

      {showConnect && <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowConnect(false)}}><div className="connect-modal"><div className="modal-top"><div><span className="section-kicker">NEW REPOSITORY</span><h2>Connect a codebase</h2><p>Paste a Git clone URL. Graphite will map and index it in the background.</p></div><button className="icon-button" onClick={()=>setShowConnect(false)}><X size={18}/></button></div><form onSubmit={addRepository}><label className="input-label">GIT REPOSITORY URL</label><div className="connect-form modal-input"><Github size={17}/><input autoFocus value={repoUrl} onChange={e=>setRepoUrl(e.target.value)} placeholder="https://github.com/owner/repository.git"/></div><div className="modal-note"><ShieldCheck size={14}/> Public HTTP(S) repositories are supported in this build. SSH/private token auth is not configured.</div>{error && <div className="error-banner">{error}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setShowConnect(false)}>Cancel</button><button className="primary-button" type="submit" disabled={busy||!repoUrl.trim()}>{busy?<LoaderCircle className="spin" size={15}/>:<UploadCloud size={15}/>} Start indexing</button></div></form></div></div>}
      {toast && <div className="toast"><Check size={15}/>{toast}</div>}
    </div>
  )
}

function Metric({icon,label,value,tint}:{icon:React.ReactNode;label:string;value:string;tint:string}) {
  return <div className="metric-card"><div className={`metric-icon ${tint}`}>{icon}</div><div><span>{label}</span><strong>{value}</strong></div><div className="metric-spark"/></div>
}
function SummaryRow({label,value}:{label:string;value:unknown}) {
  return <div className="summary-row"><span>{label}</span><strong>{formatNumber(value)}</strong></div>
}
function EmptyPanel({text}:{text:string}) { return <div className="empty-panel"><div className="empty-panel-icon"><Network size={21}/></div><span>{text}</span></div> }
function TypeTile({icon,title,value,onClick}:{icon:React.ReactNode;title:string;value:number;onClick:()=>void}) {
  return <button className="type-tile" onClick={onClick}><span className="type-tile-icon">{icon}</span><span className="type-tile-copy"><strong>{title}</strong><small>{value.toLocaleString()} detected</small></span><ArrowRight size={15}/></button>
}
