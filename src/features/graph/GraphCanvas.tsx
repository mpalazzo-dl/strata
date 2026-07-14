import { Button } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { css } from 'emotion';
import { useEffect, useRef, useState } from 'react';
import { CARD_HEIGHT, CARD_WIDTH } from './types';
import type { GraphInputEdge, GraphInputNode, GraphLayout } from './types';

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface GraphCanvasProps {
  layout: GraphLayout;
  nodes: GraphInputNode[];
  edges: GraphInputEdge[];
  /** Highlighted node ids (a single inspector selection, or a multi-selection). */
  selectedIds?: Set<string>;
  onSelect: (id: string | null) => void;
}

const styles = {
  wrap: css({ position: 'relative', width: '100%', height: '100%', minHeight: 0 }),
  svg: css({
    width: '100%',
    height: '100%',
    background: `radial-gradient(circle, ${tokens.gray200} 1px, transparent 1px) 0 0 / 22px 22px, ${tokens.gray100}`,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'grab',
    touchAction: 'none',
  }),
  controls: css({
    position: 'absolute',
    top: tokens.spacingXs,
    right: tokens.spacingXs,
    display: 'flex',
    gap: tokens.spacing2Xs,
  }),
  hint: css({
    position: 'absolute',
    bottom: tokens.spacingXs,
    left: tokens.spacingXs,
    fontSize: tokens.fontSizeS,
    color: tokens.gray500,
    fontFamily: tokens.fontStackMonospace,
  }),
  card: css({
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 1,
    padding: '4px 10px',
    background: tokens.colorWhite,
    border: `1px solid ${tokens.gray300}`,
    borderRadius: 8,
    boxShadow: '0 1px 2px rgba(25,37,50,0.08)',
    cursor: 'pointer',
    overflow: 'hidden',
  }),
  cardWithRows: css({ justifyContent: 'flex-start', gap: 0, padding: 0 }),
  title: css({
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12.5,
    fontWeight: 600,
    color: tokens.gray900,
    lineHeight: 1.2,
  }),
  titleText: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
  sub: css({
    fontSize: 10.5,
    color: tokens.gray500,
    fontFamily: tokens.fontStackMonospace,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
  header: css({ padding: '6px 10px' }),
  rows: css({ borderTop: `1px solid ${tokens.gray200}`, overflow: 'hidden' }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: '3px 10px',
    fontSize: 10.5,
    lineHeight: 1.35,
    borderBottom: `1px solid ${tokens.gray100}`,
  }),
  rowLabel: css({
    color: tokens.gray800,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
  rowValue: css({
    color: tokens.gray500,
    fontFamily: tokens.fontStackMonospace,
    whiteSpace: 'nowrap',
    flexShrink: 0,
  }),
  rowAccent: css({ color: tokens.blue600, fontWeight: 500 }),
};

const icon = (kind: GraphInputNode['kind']) => (kind === 'asset' ? '◎' : '▤');
const truncate = (label: string) => (label.length > 22 ? `${label.slice(0, 21)}…` : label);

function cardStyle(node: GraphInputNode, selected: boolean): string {
  if (selected) return css({ border: `2px solid ${tokens.blue600}`, boxShadow: `0 0 0 3px ${tokens.blue100}` });
  if (node.emphasis === 'focus')
    return css({ border: `1.5px solid ${tokens.blue600}`, boxShadow: `0 0 0 3px ${tokens.blue100}` });
  if (node.emphasis === 'warn') return css({ border: `1.5px solid ${tokens.orange600}` });
  return '';
}

/** SVG reference-graph canvas: informative cards, pan (drag), zoom (wheel), fit, select. */
const GraphCanvas = ({ layout, nodes, edges, selectedIds, onSelect }: GraphCanvasProps) => {
  const contentBox = (): ViewBox => ({ x: 0, y: 0, w: Math.max(layout.width, 1), h: Math.max(layout.height, 1) });
  const [viewBox, setViewBox] = useState<ViewBox>(contentBox);
  const drag = useRef<{ x: number; y: number; vbx: number; vby: number; moved: boolean } | null>(null);

  useEffect(() => {
    setViewBox(contentBox());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.width, layout.height]);

  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const factor = e.deltaY > 0 ? 1.1 : 0.9;
    const px = viewBox.x + ((e.clientX - rect.left) / rect.width) * viewBox.w;
    const py = viewBox.y + ((e.clientY - rect.top) / rect.height) * viewBox.h;
    setViewBox({
      x: px - (px - viewBox.x) * factor,
      y: py - (py - viewBox.y) * factor,
      w: viewBox.w * factor,
      h: viewBox.h * factor,
    });
  };

  const onMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, vbx: viewBox.x, vby: viewBox.y, moved: false };
  };
  const onMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    // Capture the drag origin locally: the setViewBox updater may run after the
    // drag ends (mouse up/leave nulls `drag.current`), so it must not read the ref.
    const d = drag.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - d.x) * viewBox.w) / rect.width;
    const dy = ((e.clientY - d.y) * viewBox.h) / rect.height;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
    setViewBox((v) => ({ ...v, x: d.vbx - dx, y: d.vby - dy }));
  };
  const onMouseUp = () => {
    if (drag.current && !drag.current.moved) onSelect(null);
    drag.current = null;
  };

  return (
    <div className={styles.wrap}>
      <svg
        className={styles.svg}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        preserveAspectRatio="xMidYMid meet"
        onWheel={onWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={() => (drag.current = null)}
      >
        {edges.map((edge, i) => {
          const a = layout.positions.get(edge.from);
          const b = layout.positions.get(edge.to);
          if (!a || !b) return null;
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={tokens.gray300} strokeWidth={1.25} />;
        })}

        {nodes.map((node) => {
          const pos = layout.positions.get(node.id);
          if (!pos) return null;
          const selected = selectedIds?.has(node.id) ?? false;
          const sub = [node.subtitle, node.meta].filter(Boolean).join(' · ');
          const width = node.width ?? CARD_WIDTH;
          const height = node.height ?? CARD_HEIGHT;
          const hasRows = !!node.rows && node.rows.length > 0;
          return (
            <foreignObject
              key={node.id}
              x={pos.x - width / 2}
              y={pos.y - height / 2}
              width={width}
              height={height}
              style={{ overflow: 'visible' }}
            >
              <div
                className={css(styles.card, hasRows && styles.cardWithRows, cardStyle(node, selected))}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(node.id);
                }}
              >
                <div className={hasRows ? styles.header : undefined}>
                  <div className={styles.title}>
                    <span style={{ color: node.kind === 'asset' ? tokens.gray600 : tokens.blue600 }}>
                      {icon(node.kind)}
                    </span>
                    <span className={styles.titleText}>{truncate(node.label)}</span>
                  </div>
                  {sub && <div className={styles.sub}>{sub}</div>}
                </div>
                {hasRows && (
                  <div className={styles.rows}>
                    {node.rows!.map((row, i) => (
                      <div key={i} className={styles.row}>
                        <span className={css(styles.rowLabel, row.accent && styles.rowAccent)}>{row.label}</span>
                        {row.value && <span className={styles.rowValue}>{row.value}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </foreignObject>
          );
        })}
      </svg>

      <div className={styles.controls}>
        <Button size="small" variant="secondary" onClick={() => setViewBox(contentBox())}>
          ⤢ fit
        </Button>
      </div>
      <div className={styles.hint}>{nodes.length} nodes · drag to pan · scroll to zoom</div>
    </div>
  );
};

export default GraphCanvas;
