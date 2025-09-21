import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { Box, Typography } from '@mui/material';

const KnowledgeGraph = ({ data, topicName, onNodeClick, width = 800, height = 600 }) => {
  const svgRef = useRef();

  useEffect(() => {
    if (!data || !data.nodes || data.nodes.length === 0) {
      return;
    }

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove(); // Clear previous render

    // Set up dimensions and margins
    const margin = { top: 20, right: 20, bottom: 20, left: 20 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    // Create main group
    const g = svg
      .attr('width', width)
      .attr('height', height)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Set up zoom behavior
    const zoom = d3.zoom()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        g.attr('transform', event.transform);
      });

    svg.call(zoom);

    // Process data and ensure all nodes have IDs
    let nodes = data.nodes.map((d, index) => ({ 
      id: d.id || d.label || d.name || `node-${index}`,
      label: d.label || d.name || d.id || `Node ${index}`,
      type: d.type || 'unknown',
      x: d.x || 0,
      y: d.y || 0,
      ...d 
    }));
    
    let links = data.links ? data.links.map(d => ({ ...d })) : [];
    
    // Create a node ID set for validation
    const nodeIds = new Set(nodes.map(n => n.id));
    
    // Filter out links that reference non-existent nodes and collect missing node IDs
    const missingNodeIds = new Set();
    links = links.filter(link => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
      const targetId = typeof link.target === 'object' ? link.target.id : link.target;
      
      const sourceExists = nodeIds.has(sourceId);
      const targetExists = nodeIds.has(targetId);
      
      if (!sourceExists && sourceId) {
        missingNodeIds.add(sourceId);
      }
      if (!targetExists && targetId) {
        missingNodeIds.add(targetId);
      }
      
      return sourceExists && targetExists;
    });
    
    // Create placeholder nodes for missing node references
    missingNodeIds.forEach(id => {
      if (id && !nodeIds.has(id)) {
        nodes.push({
          id: id,
          label: `${id}`,
          type: 'unknown',
          x: Math.random() * 200 - 100,
          y: Math.random() * 200 - 100
        });
        nodeIds.add(id); // Update the set
      }
    });
    
    console.log(`KnowledgeGraph: Processing ${nodes.length} nodes and ${links.length} links`);
    
    if (links.length === 0) {
      console.warn('KnowledgeGraph: No valid links found');
    }

    // Create simulation with the processed nodes and links
    const simulation = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(links).id(d => d.id).distance(100))
      .force('charge', d3.forceManyBody().strength(-300))
      .force('center', d3.forceCenter(innerWidth / 2, innerHeight / 2))
      .force('collision', d3.forceCollide().radius(40));

    // Color scale for different node types
    const colorScale = d3.scaleOrdinal()
      .domain(['topic', 'content', 'concept'])
      .range(['#1976d2', '#dc004e', '#388e3c']);

    // Create links
    const link = g.append('g')
      .selectAll('line')
      .data(links)
      .join('line')
      .attr('stroke', '#999')
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', 2);

    // Create node groups
    const node = g.append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .attr('cursor', 'pointer')
      .call(drag(simulation));

    // Add circles to nodes
    node.append('circle')
      .attr('r', d => d.id === topicName ? 25 : 20)
      .attr('fill', d => d.id === topicName ? '#ff5722' : colorScale(d.type || 'topic'))
      .attr('stroke', '#fff')
      .attr('stroke-width', d => d.id === topicName ? 3 : 2);

    // Add labels to nodes
    node.append('text')
      .text(d => d.label || d.id)
      .attr('font-size', d => d.id === topicName ? '14px' : '12px')
      .attr('font-weight', d => d.id === topicName ? 'bold' : 'normal')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .attr('fill', '#fff')
      .attr('pointer-events', 'none');

    // Add hover effects
    node.on('mouseenter', function(event, d) {
      d3.select(this).select('circle')
        .transition()
        .duration(200)
        .attr('r', d => d.id === topicName ? 30 : 25)
        .attr('stroke-width', 4);
    })
    .on('mouseleave', function(event, d) {
      d3.select(this).select('circle')
        .transition()
        .duration(200)
        .attr('r', d => d.id === topicName ? 25 : 20)
        .attr('stroke-width', d => d.id === topicName ? 3 : 2);
    })
    .on('click', function(event, d) {
      if (onNodeClick) {
        onNodeClick(d.id, d);
      }
    });

    // Update positions on simulation tick
    simulation.on('tick', () => {
      link
        .attr('x1', d => d.source.x)
        .attr('y1', d => d.source.y)
        .attr('x2', d => d.target.x)
        .attr('y2', d => d.target.y);

      node
        .attr('transform', d => `translate(${d.x},${d.y})`);
    });

    // Drag behavior
    function drag(simulation) {
      function dragstarted(event, d) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      }

      function dragged(event, d) {
        d.fx = event.x;
        d.fy = event.y;
      }

      function dragended(event, d) {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      }

      return d3.drag()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended);
    }

    // Initial zoom to fit content
    const bounds = g.node().getBBox();
    const fullWidth = bounds.width;
    const fullHeight = bounds.height;
    const midX = bounds.x + fullWidth / 2;
    const midY = bounds.y + fullHeight / 2;

    if (fullWidth > 0 && fullHeight > 0) {
      const scale = Math.min(innerWidth / fullWidth, innerHeight / fullHeight) * 0.8;
      const translate = [innerWidth / 2 - scale * midX, innerHeight / 2 - scale * midY];
      
      svg.call(
        zoom.transform,
        d3.zoomIdentity.translate(translate[0], translate[1]).scale(scale)
      );
    }

    // Cleanup
    return () => {
      simulation.stop();
    };
  }, [data, topicName, onNodeClick, width, height]);

  if (!data || !data.nodes || data.nodes.length === 0) {
    return (
      <Box sx={{ textAlign: 'center', py: 4 }}>
        <Typography variant="body1" color="text.secondary">
          No graph data available
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ textAlign: 'center' }}>
      <svg ref={svgRef} style={{ border: '1px solid #e0e0e0', borderRadius: 4 }} />
      <Typography variant="caption" display="block" sx={{ mt: 1 }} color="text.secondary">
        Drag nodes to rearrange • Click nodes to explore • Use mouse wheel to zoom
      </Typography>
    </Box>
  );
};

export default KnowledgeGraph;
