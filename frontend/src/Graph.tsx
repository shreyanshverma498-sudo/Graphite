import { useEffect, useRef } from 'react'
import cytoscape, { Core, ElementDefinition } from 'cytoscape'
import type { NodeData, EdgeData } from './api'

type Props = {
  nodes: NodeData[]
  edges: EdgeData[]
  selectedId?: string
  onSelect: (node: NodeData) => void
  onExpand: (node: NodeData) => void
  onBackground: () => void
}

const palette: Record<string, string> = {
  Repository: '#d6a8ff', Directory: '#7c8ca8', File: '#60a5fa',
  Function: '#4dd4ac', Method: '#4dd4ac', Class: '#c4a1ff',
  Interface: '#e5a6ff', Struct: '#e5a6ff', Enum: '#e5a6ff',
  External: '#f4ad68', Module: '#e5a6ff', Type: '#e5a6ff'
}

export default function Graph({nodes, edges, selectedId, onSelect, onExpand, onBackground}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const callbacks = useRef({onSelect, onExpand, onBackground})
  callbacks.current = {onSelect, onExpand, onBackground}

  useEffect(() => {
    if (!host.current) return
    const cy = cytoscape({
      container: host.current,
      elements: [],
      minZoom: 0.12,
      maxZoom: 3,
      wheelSensitivity: 0.22,
      style: [
        { selector: 'node', style: {
          'background-color': 'data(color)', 'label': 'data(label)',
          'color': '#dce6f5', 'font-size': 10, 'font-family': 'Inter, sans-serif',
          'font-weight': 500, 'text-wrap': 'ellipsis', 'text-max-width': 118,
          'text-valign': 'bottom', 'text-margin-y': 8,
          'width': 'mapData(weight, 1, 12, 18, 34)',
          'height': 'mapData(weight, 1, 12, 18, 34)',
          'border-width': 1.5, 'border-color': 'data(color)',
          'border-opacity': 0.65, 'background-opacity': 0.9
        }},
        { selector: 'node[type = "Repository"]', style: {
          'shape': 'round-rectangle', 'width': 64, 'height': 42,
          'font-size': 12, 'font-weight': 700, 'text-valign': 'center',
          'text-halign': 'center', 'background-opacity': 0.2, 'border-width': 2
        }},
        { selector: 'node[type = "Directory"]', style: {
          'shape': 'round-rectangle', 'width': 30, 'height': 24,
          'font-size': 8, 'text-valign': 'center', 'text-halign': 'center',
          'background-opacity': 0.25
        }},
        { selector: 'node[type = "File"]', style: {'shape': 'round-rectangle', 'width': 24, 'height': 20, 'font-size': 8, 'text-valign': 'center', 'text-halign': 'center', 'background-opacity': 0.28}},
        { selector: 'edge', style: {
          'curve-style': 'bezier', 'width': 1.15, 'line-color': '#41516b',
          'target-arrow-color': '#60738f', 'target-arrow-shape': 'triangle',
          'arrow-scale': 0.7, 'opacity': 0.68
        }},
        { selector: 'edge[type = "IMPORTS"]', style: {'line-color': '#4f9de8', 'target-arrow-color': '#4f9de8', 'line-style': 'dashed'}},
        { selector: 'edge[type = "CALLS"]', style: {'line-color': '#3bc8a0', 'target-arrow-color': '#3bc8a0'}},
        { selector: 'edge[type = "INHERITS"]', style: {'line-color': '#b38bf4', 'target-arrow-color': '#b38bf4'}},
        { selector: 'edge[type = "CONTAINS"]', style: {'line-color': '#35445b', 'target-arrow-color': '#35445b', 'opacity': 0.5}},
        { selector: 'node:selected', style: {'border-width': 4, 'border-color': '#ffffff', 'shadow-blur': 16, 'shadow-color': '#64a8ff', 'shadow-opacity': 0.55}},
        { selector: '.faded', style: {'opacity': 0.12}},
        { selector: '.focused', style: {'opacity': 1, 'border-width': 3}}
      ],
      layout: {name: 'cose', animate: false, randomize: true, fit: true, padding: 55, nodeRepulsion: () => 6000, idealEdgeLength: () => 95, gravity: 0.22, numIter: 500}
    })
    cyRef.current = cy
    cy.on('tap', 'node', evt => {
      const data = evt.target.data('raw') as NodeData
      callbacks.current.onSelect(data)
    })
    cy.on('dbltap', 'node', evt => {
      const data = evt.target.data('raw') as NodeData
      callbacks.current.onExpand(data)
    })
    cy.on('tap', evt => {
      if (evt.target === cy) callbacks.current.onBackground()
    })
    const resize = () => cy.resize()
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      cy.destroy()
      cyRef.current = null
    }
  }, [])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const elements: ElementDefinition[] = []
    for (const node of nodes) {
      elements.push({data: {
        id: node.id, label: node.type === 'Repository' ? node.name : (node.type === 'File' ? node.name : node.name),
        type: node.type, color: palette[node.type] || '#90a4bd',
        weight: node.type === 'Repository' ? 12 : node.type === 'Directory' ? 4 : node.type === 'File' ? 3 : 2,
        raw: node
      }})
    }
    const ids = new Set(nodes.map(n => n.id))
    for (const edge of edges) {
      if (!ids.has(edge.source) || !ids.has(edge.target)) continue
      elements.push({data: {
        id: `${edge.source}|${edge.type}|${edge.target}`,
        source: edge.source, target: edge.target, type: edge.type
      }})
    }
    const current = cy.elements().map(ele => ele.id()).join(',')
    const next = elements.map(ele => String(ele.data?.id)).join(',')
    if (current !== next) {
      cy.elements().remove()
      cy.add(elements)
      cy.layout({name: 'cose', animate: elements.length < 250, animationDuration: 300, fit: true, padding: 48, nodeRepulsion: () => 6000, idealEdgeLength: () => 95, gravity: 0.22, numIter: elements.length < 250 ? 500 : 250}).run()
    } else {
      cy.batch(() => {
        cy.nodes().forEach(ele => {
          const raw = ele.data('raw') as NodeData
          ele.data('label', raw.type === 'File' ? raw.name : raw.name)
        })
      })
    }
    cy.nodes().unselect()
    if (selectedId && cy.getElementById(selectedId).length) {
      cy.getElementById(selectedId).select()
      cy.animate({center: {eles: cy.getElementById(selectedId)}, duration: 250})
    }
  }, [nodes, edges, selectedId])

  return <div className="graph-host" ref={host} />
}
