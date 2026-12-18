import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { FeatureCollection } from 'geojson';

// Import data - these will be bundled at build time
import germanyStates from './germany-states.json';
import hospitalsData from './hospitals.json';

interface Hospital {
  name: string;
  lat: number;
  lon: number;
  city: string;
  state: string;
}

interface Props {
  locale?: 'en' | 'de';
  /** Optional per-state band override (GeoJSON ids, e.g. 'DE-BE'): 0 none, 1 = 1–4, 2 = 5–19, 3 = 20+ registered. */
  coverage?: CoverageData;
}

const labels = {
  en: {
    hospital: 'Hospitals',
    noData: 'No one yet',
    band1: '1–4 registered',
    band2: '5–19 registered',
    band3: '20+ registered',
  },
  de: {
    hospital: 'Krankenhäuser',
    noData: 'Noch niemand',
    band1: '1–4 registriert',
    band2: '5–19 registriert',
    band3: '20+ registriert',
  },
};

interface CoverageData {
  [stateCode: string]: number; // registered users per state as a band: 0 = none, 1 = 1–4, 2 = 5–19, 3 = 20+
}

// Map German state names to codes used in GeoJSON
const stateNameToCode: { [name: string]: string } = {
  'Baden-Württemberg': 'DE-BW',
  'Bayern': 'DE-BY',
  'Berlin': 'DE-BE',
  'Brandenburg': 'DE-BB',
  'Bremen': 'DE-HB',
  'Hamburg': 'DE-HH',
  'Hessen': 'DE-HE',
  'Mecklenburg-Vorpommern': 'DE-MV',
  'Niedersachsen': 'DE-NI',
  'Nordrhein-Westfalen': 'DE-NW',
  'Rheinland-Pfalz': 'DE-RP',
  'Saarland': 'DE-SL',
  'Sachsen': 'DE-SN',
  'Sachsen-Anhalt': 'DE-ST',
  'Schleswig-Holstein': 'DE-SH',
  'Thüringen': 'DE-TH',
};

// Colors from spec
const colors = {
  noData: '#D6D3D1',     // Stone-300
  // One count in three bands → one hue, light to dark (tints of the brand teal #2E8B6B).
  band1: '#B6D6CB',      // 35 % brand
  band2: '#77B49F',      // 65 % brand
  band3: '#2E8B6B',      // brand teal-500 (matches --color-teal-500)
  hospitalDot: '#44403C',  // Stone-700 — neutral, distinct from the teal fills
  hospitalHover: '#1C1917', // Stone-900
  border: '#A8A29E',     // Stone-400
};

function getStateColor(status: number): string {
  switch (status) {
    case 3: return colors.band3;
    case 2: return colors.band2;
    case 1: return colors.band1;
    default: return colors.noData;
  }
}

export default function InteractiveMap({ locale = 'en', coverage: coverageProp }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; name: string } | null>(null);
  const t = labels[locale];

  // Coverage data - all states start with no data
  // TODO: Fetch from API when we have real coverage
  const [coverage] = useState<CoverageData>(() => {
    const data: CoverageData = {};
    Object.values(stateNameToCode).forEach(code => {
      data[code] = 0; // No data
    });
    data['DE-BE'] = 1; // placeholder until the page passes real bands via the coverage prop
    return { ...data, ...(coverageProp ?? {}) };
  });

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = 500;

    // Clear previous SVG
    d3.select(container).selectAll('svg').remove();

    // Create SVG
    const svg = d3.select(container)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .attr('viewBox', `0 0 ${width} ${height}`)
      .style('background', '#FAFAF9'); // Stone-50

    svgRef.current = svg.node();

    // Create a group for zoom/pan
    const g = svg.append('g');

    // Set up projection for Germany
    const projection = d3.geoMercator()
      .center([10.5, 51.2]) // Center of Germany
      .scale(width * 4)
      .translate([width / 2, height / 2]);

    const path = d3.geoPath().projection(projection);

    // Draw states
    const states = g.selectAll('path')
      .data((germanyStates as FeatureCollection).features)
      .join('path')
      .attr('d', path as any)
      .attr('fill', d => {
        const stateId = (d.properties as any)?.id || '';
        return getStateColor(coverage[stateId] || 0);
      })
      .attr('stroke', colors.border)
      .attr('stroke-width', 1);

    // Draw hospital dots
    const hospitals = hospitalsData as Hospital[];
    const baseRadius = 2;
    const hoverRadius = 4;

    const circles = g.selectAll('circle')
      .data(hospitals)
      .join('circle')
      .attr('cx', d => {
        const coords = projection([d.lon, d.lat]);
        return coords ? coords[0] : 0;
      })
      .attr('cy', d => {
        const coords = projection([d.lon, d.lat]);
        return coords ? coords[1] : 0;
      })
      .attr('r', baseRadius)
      .attr('fill', colors.hospitalDot)
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 0.75)
      .attr('opacity', 0.8)
      .attr('cursor', 'pointer')
      .on('mouseenter', (event, d) => {
        const currentScale = d3.zoomTransform(svg.node()!).k;
        d3.select(event.target)
          .attr('fill', colors.hospitalHover)
          .attr('r', hoverRadius / currentScale);
        const rect = container.getBoundingClientRect();
        setTooltip({
          x: event.clientX - rect.left,
          y: event.clientY - rect.top - 10,
          name: d.name
        });
      })
      .on('mouseleave', (event) => {
        const currentScale = d3.zoomTransform(svg.node()!).k;
        d3.select(event.target)
          .attr('fill', colors.hospitalDot)
          .attr('r', baseRadius / currentScale);
        setTooltip(null);
      });

    // Zoom behavior
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 8])
      .on('zoom', (event) => {
        g.attr('transform', event.transform);
        // Scale dots inversely with zoom to keep them visually consistent
        circles.attr('r', baseRadius / event.transform.k);
      });

    svg.call(zoom);

    // Store zoom for controls
    (container as any).__zoom = zoom;
    (container as any).__svg = svg;

  }, [coverage]);

  const handleZoomIn = () => {
    const container = containerRef.current;
    if (!container) return;
    const zoom = (container as any).__zoom;
    const svg = (container as any).__svg;
    if (zoom && svg) {
      svg.transition().duration(300).call(zoom.scaleBy, 1.5);
    }
  };

  const handleZoomOut = () => {
    const container = containerRef.current;
    if (!container) return;
    const zoom = (container as any).__zoom;
    const svg = (container as any).__svg;
    if (zoom && svg) {
      svg.transition().duration(300).call(zoom.scaleBy, 0.67);
    }
  };

  const handleReset = () => {
    const container = containerRef.current;
    if (!container) return;
    const zoom = (container as any).__zoom;
    const svg = (container as any).__svg;
    if (zoom && svg) {
      svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity);
    }
  };

  return (
    <div className="relative">
      {/* Zoom Controls */}
      <div className="absolute top-2 left-2 z-10 flex flex-col gap-1">
        <button
          onClick={handleZoomIn}
          className="w-8 h-8 bg-white border border-stone-300 rounded shadow-sm hover:bg-stone-50 flex items-center justify-center text-stone-700"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          onClick={handleZoomOut}
          className="w-8 h-8 bg-white border border-stone-300 rounded shadow-sm hover:bg-stone-50 flex items-center justify-center text-stone-700"
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          onClick={handleReset}
          className="w-8 h-8 bg-white border border-stone-300 rounded shadow-sm hover:bg-stone-50 flex items-center justify-center text-stone-700 text-xs"
          aria-label="Reset view"
        >
          ↺
        </button>
      </div>

      {/* Map Container */}
      <div ref={containerRef} className="w-full rounded-lg overflow-hidden" />

      {/* Tooltip */}
      {tooltip && (
        <div
          className="absolute pointer-events-none bg-stone-800 text-white text-sm px-2 py-1 rounded shadow-lg"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: 'translate(-50%, -100%)',
          }}
        >
          {tooltip.name}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 mt-4 text-sm text-stone-600">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: colors.hospitalDot }} />
          <span>{t.hospital}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-3 rounded-sm shrink-0" style={{ backgroundColor: colors.noData }} />
          <span>{t.noData}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-3 rounded-sm shrink-0" style={{ backgroundColor: colors.band1 }} />
          <span>{t.band1}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-3 rounded-sm shrink-0" style={{ backgroundColor: colors.band2 }} />
          <span>{t.band2}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-3 rounded-sm shrink-0" style={{ backgroundColor: colors.band3 }} />
          <span>{t.band3}</span>
        </div>
      </div>
    </div>
  );
}
