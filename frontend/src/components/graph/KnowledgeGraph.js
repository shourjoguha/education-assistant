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

    // Define gradients and shadows for 3D effect
    const defs = svg.append('defs');
    
    // Create drop shadow filter
    const dropShadow = defs.append('filter')
      .attr('id', 'drop-shadow')
      .attr('x', '-50%')
      .attr('y', '-50%')
      .attr('width', '200%')
      .attr('height', '200%');
    
    dropShadow.append('feDropShadow')
      .attr('dx', 2)
      .attr('dy', 2)
      .attr('stdDeviation', 3)
      .attr('flood-color', 'rgba(0,0,0,0.3)');

    // Create radial gradients for 3D effect
    const createGradient = (id, color) => {
      const gradient = defs.append('radialGradient')
        .attr('id', id)
        .attr('cx', '30%')
        .attr('cy', '30%')
        .attr('r', '70%');
      
      gradient.append('stop')
        .attr('offset', '0%')
        .attr('stop-color', d3.color(color).brighter(0.8));
      
      gradient.append('stop')
        .attr('offset', '70%')
        .attr('stop-color', color);
      
      gradient.append('stop')
        .attr('offset', '100%')
        .attr('stop-color', d3.color(color).darker(0.5));
      
      return `url(#${id})`;
    };

    // Color scale for different node types with earthy theme colors
    const nodeColors = {
      topic: '#B85450',      // Terracotta
      content: '#7A8471',    // Sage green  
      concept: '#8B9A5B',    // Moss green
      unknown: '#A8A8A8'     // Stone gray
    };

    // Create gradients for each node type
    Object.entries(nodeColors).forEach(([type, color]) => {
      createGradient(`gradient-${type}`, color);
    });
    
    // Special gradient for highlighted topic
    createGradient('gradient-highlight', '#D4756F');

    // Color scale function
    const getNodeFill = (d) => {
      if (d.id === topicName) {
        return 'url(#gradient-highlight)';
      }
      const type = d.type || 'unknown';
      return `url(#gradient-${type})`;
    };

    // Function to determine text color based on node color for better contrast
    const getTextColor = (d) => {
      const type = d.type || 'unknown';
      const baseColor = d.id === topicName ? '#D4756F' : nodeColors[type];
      const brightness = d3.color(baseColor).rgb();
      const luminance = (0.299 * brightness.r + 0.587 * brightness.g + 0.114 * brightness.b) / 255;
      return luminance > 0.5 ? '#2C2C2C' : '#FFFFFF';
    };

    // Create links
    const link = g.append('g')
      .selectAll('line')
      .data(links)
      .join('line')
      .attr('stroke', '#8B8B8B')
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', 2);

    // Create node groups
    const node = g.append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .attr('cursor', 'pointer')
      .call(drag(simulation));

    // Add circles to nodes with 3D effect
    node.append('circle')
      .attr('r', d => d.id === topicName ? 25 : 20)
      .attr('fill', getNodeFill)
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', d => d.id === topicName ? 3 : 2)
      .attr('filter', 'url(#drop-shadow)');

    // Add text background for better readability
    node.append('circle')
      .attr('r', d => {
        const text = d.label || d.id;
        const fontSize = d.id === topicName ? 14 : 12;
        return Math.max(text.length * fontSize * 0.3, d.id === topicName ? 20 : 16);
      })
      .attr('fill', 'rgba(255, 255, 255, 0.9)')
      .attr('stroke', 'rgba(0, 0, 0, 0.1)')
      .attr('stroke-width', 1)
      .style('opacity', 0);

    // Add labels to nodes with better contrast
    node.append('text')
      .text(d => d.label || d.id)
      .attr('font-size', d => d.id === topicName ? '14px' : '12px')
      .attr('font-weight', d => d.id === topicName ? 'bold' : '600')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .attr('fill', getTextColor)
      .attr('stroke', d => getTextColor(d) === '#FFFFFF' ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.9)')
      .attr('stroke-width', '0.8px')
      .attr('paint-order', 'stroke fill')
      .attr('pointer-events', 'none')
      .style('font-family', 'Inter, system-ui, sans-serif')
      .style('text-shadow', d => getTextColor(d) === '#FFFFFF' ? '1px 1px 2px rgba(0,0,0,0.5)' : '1px 1px 2px rgba(255,255,255,0.8)');

    // Add hover effects
    node.on('mouseenter', function(event, d) {
      const nodeGroup = d3.select(this);
      
      // Enhance the main circle
      nodeGroup.select('circle:first-child')
        .transition()
        .duration(200)
        .attr('r', d => d.id === topicName ? 30 : 25)
        .attr('stroke-width', 4)
        .attr('stroke', '#FFD700'); // Gold highlight
      
      // Show text background
      nodeGroup.select('circle:nth-child(2)')
        .transition()
        .duration(200)
        .style('opacity', 0.9);
      
      // Enhance text
      nodeGroup.select('text')
        .transition()
        .duration(200)
        .attr('font-size', d => d.id === topicName ? '16px' : '14px')
        .attr('font-weight', 'bold');
    })
    .on('mouseleave', function(event, d) {
      const nodeGroup = d3.select(this);
      
      // Reset main circle
      nodeGroup.select('circle:first-child')
        .transition()
        .duration(200)
        .attr('r', d => d.id === topicName ? 25 : 20)
        .attr('stroke-width', d => d.id === topicName ? 3 : 2)
        .attr('stroke', '#FFFFFF');
      
      // Hide text background
      nodeGroup.select('circle:nth-child(2)')
        .transition()
        .duration(200)
        .style('opacity', 0);
      
      // Reset text
      nodeGroup.select('text')
        .transition()
        .duration(200)
        .attr('font-size', d => d.id === topicName ? '14px' : '12px')
        .attr('font-weight', d => d.id === topicName ? 'bold' : '600');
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
      <svg 
        ref={svgRef} 
        style={{ 
          border: '1px solid #D4B896', 
          borderRadius: 8,
          backgroundColor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)'
        }} 
      />
      <Typography variant="caption" display="block" sx={{ mt: 1 }} color="text.secondary">
        Drag nodes to rearrange • Click nodes to explore • Use mouse wheel to zoom
      </Typography>
    </Box>
  );
};

export default KnowledgeGraph;
