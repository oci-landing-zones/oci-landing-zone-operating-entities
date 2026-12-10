import { Children, isValidElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiagramZoomControls } from './LzDiagram';

const fitView = vi.hoisted(() => vi.fn());
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xyflow/react')>(),
  useStore: () => 50,
  useReactFlow: () => ({ fitView, viewportInitialized: true }),
}));

function button(children: ReactNode, name: string) {
  for (const child of Children.toArray(children)) {
    if (!isValidElement<{ children?: ReactNode; 'aria-label'?: string; onClick?: () => void }>(child)) continue;
    if (child.type === 'button' && (child.props['aria-label'] ?? child.props.children) === name) return child.props;
  }
}

describe('diagram zoom controls', () => {
  beforeEach(() => fitView.mockClear());

  it('fits all objects and keeps manual zoom and reset controls available', () => {
    const controls = DiagramZoomControls({});
    button(controls.props.children, 'Fit all objects')!.onClick!();
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ maxZoom: 1 }));
    expect(fitView.mock.lastCall?.[0]).not.toHaveProperty('nodes');
    for (const label of ['Zoom in', 'Zoom out', 'Reset view (100%)']) {
      expect(button(controls.props.children, label)).toBeDefined();
    }
  });
});
