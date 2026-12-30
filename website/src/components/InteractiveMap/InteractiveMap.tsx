import { useEffect, useRef, useState } from 'react';
import { geoMercator, geoPath } from 'd3';
import type { Feature, FeatureCollection } from 'geojson';

// Bundled at build time
import germanyStates from './germany-states.json';

interface CoverageData {
  [stateCode: string]: number; // registered users per state as a band: 0 = none, 1 = 1–4, 2 = 5–19, 3 = 20+
}

interface Props {
  locale?: 'en' | 'de';
  /** Per-state band (GeoJSON ids, e.g. 'DE-BE'): 0 none, 1 = 1–4, 2 = 5–19, 3 = 20+ registered. Missing = 0. */
  coverage?: CoverageData;
}

const labels = {
  en: {
    mapLabel: 'Map of Germany: registered contributors per federal state, in bands',
    legendTitle: 'Registered contributors per state',
    bands: ['No one yet', '1–4 registered', '5–19 registered', '20+ registered'],
  },
  de: {
    mapLabel: 'Deutschlandkarte: registrierte Beitragende je Bundesland, in Stufen',
    legendTitle: 'Registrierte Beitragende je Bundesland',
    bands: ['Noch niemand', '1–4 registriert', '5–19 registriert', '20+ registriert'],
  },
};

const legendTicks = ['0', '1–4', '5–19', '20+'];

// One count in bands → one hue, light to dark (tints of the brand teal #2E8B6B); "none" is a neutral.
const bandColors = [
  '#E7E5E4', // none — stone-200
  '#B6D6CB', // 1–4 — 35 % brand
  '#77B49F', // 5–19 — 65 % brand
  '#2E8B6B', // 20+ — brand teal-500 (matches --color-teal-500)
];
const BORDER = '#FFFFFF';
const HIGHLIGHT = '#1C1917'; // stone-900

// City-states are a few pixels wide at phone size: give them a larger invisible hit area.
const CITY_STATES = new Set(['DE-BE', 'DE-HH', 'DE-HB']);
const CITY_HIT_RADIUS = 14;

// Fixed drawing size; the SVG scales to its container through the viewBox.
const WIDTH = 480;
const HEIGHT = 640;
const PADDING = 8;
// The tooltip sits above a state; states with less room than this above them get it at their centre instead.
const TOOLTIP_HEADROOM = 90;

interface StateShape {
  id: string;
  name: string;
  d: string;
  cx: number;
  cy: number;
  top: number;
}

const shapes: StateShape[] = (() => {
  const collection = germanyStates as unknown as FeatureCollection;
  const projection = geoMercator().fitExtent(
    [[PADDING, PADDING], [WIDTH - PADDING, HEIGHT - PADDING]],
    collection,
  );
  const path = geoPath(projection);
  return collection.features.map((feature: Feature) => {
    const [cx, cy] = path.centroid(feature);
    const [[, top]] = path.bounds(feature);
    return {
      id: String(feature.properties?.id ?? ''),
      name: String(feature.properties?.name ?? ''),
      d: path(feature) ?? '',
      cx,
      cy,
      top,
    };
  });
})();

function clampBand(value: number | undefined): number {
  const band = Math.round(value ?? 0);
  return Math.min(Math.max(band, 0), bandColors.length - 1);
}

export default function InteractiveMap({ locale = 'en', coverage = {} }: Props) {
  const t = labels[locale];
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = shapes.find(s => s.id === activeId) ?? null;

  // A tap outside the map closes the tooltip (touch has no "leave").
  useEffect(() => {
    if (!activeId) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setActiveId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeId]);

  const handlers = (id: string) => ({
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') setActiveId(id);
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') setActiveId(current => (current === id ? null : current));
    },
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation();
      setActiveId(id);
    },
  });

  return (
    <div ref={rootRef}>
      <div className="relative mx-auto w-full max-w-[400px]">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="block w-full h-auto"
          role="img"
          aria-label={t.mapLabel}
          onClick={() => setActiveId(null)}
        >
          <g strokeLinejoin="round" strokeLinecap="round">
            {shapes.map(shape => (
              <path
                key={shape.id}
                d={shape.d}
                fill={bandColors[clampBand(coverage[shape.id])]}
                stroke={BORDER}
                strokeWidth={1.25}
                data-state={shape.id}
                {...handlers(shape.id)}
              />
            ))}
          </g>

          {/* Outline of the hovered / tapped state, drawn on top so it is never cut by a neighbour */}
          {active && (
            <path
              d={active.d}
              fill="none"
              stroke={HIGHLIGHT}
              strokeWidth={1.5}
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {shapes.filter(s => CITY_STATES.has(s.id)).map(shape => (
            <circle
              key={shape.id}
              cx={shape.cx}
              cy={shape.cy}
              r={CITY_HIT_RADIUS}
              fill="transparent"
              data-state-hit={shape.id}
              {...handlers(shape.id)}
            />
          ))}
        </svg>

        {active && (
          <div
            className="absolute pointer-events-none whitespace-nowrap rounded-md bg-stone-900 px-2.5 py-1.5 text-center text-xs text-stone-200 shadow-lg"
            style={{
              left: `${(active.cx / WIDTH) * 100}%`,
              top: `${((active.top >= TOOLTIP_HEADROOM ? active.top : active.cy) / HEIGHT) * 100}%`,
              transform: 'translate(-50%, calc(-100% - 6px))',
            }}
            role="status"
          >
            <span className="block text-sm font-medium text-white">{active.name}</span>
            {t.bands[clampBand(coverage[active.id])]}
          </div>
        )}
      </div>

      {/* Legend: one stepped scale */}
      <div className="mt-6 flex flex-col items-center gap-2" aria-hidden="true">
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{t.legendTitle}</p>
        <div className="flex">
          {legendTicks.map((tick, band) => (
            <div key={tick} className="w-16 text-center">
              <span
                className={`block h-2.5 ${band === 0 ? 'rounded-l-sm' : ''} ${band === legendTicks.length - 1 ? 'rounded-r-sm' : ''}`}
                style={{ backgroundColor: bandColors[band] }}
              />
              <span className="mt-1 block text-xs tabular-nums text-stone-600">{tick}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Same information as text, for screen readers */}
      <ul className="sr-only">
        {shapes.map(shape => (
          <li key={shape.id}>
            {shape.name}: {t.bands[clampBand(coverage[shape.id])]}
          </li>
        ))}
      </ul>
    </div>
  );
}
