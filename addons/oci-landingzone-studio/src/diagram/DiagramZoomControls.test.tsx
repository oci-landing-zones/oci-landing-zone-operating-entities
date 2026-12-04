import { Children, isValidElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiagramNode } from '../model/types';
import { DiagramZoomControls } from './LzDiagram';

const fitView = vi.hoisted(() => vi.fn());
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xyflow/react')>(),
  useStore: () => 50,
  useReactFlow: () => ({ fitView, viewportInitialized: true }),
}));

const securityAlarms: DiagramNode = {
  id: 'alarm-card', parentId: 'cmp-security', kind: 'resourcegroup', resourceKind: 'alarms',
  x: 0, y: 0, width: 500, height: 800, label: 'Alarms',
};
const projectAlarms = { ...securityAlarms, id: 'project-alarms', parentId: 'project-compartment' };

function button(children: ReactNode, name: string) {
  for (const child of Children.toArray(children)) {
    if (!isValidElement<{ children?: ReactNode; 'aria-label'?: string; onClick?: () => void }>(child)) continue;
    if (child.type === 'button' && (child.props['aria-label'] ?? child.props.children) === name) return child.props;
  }
}

describe('Observability alarm zoom', () => {
  beforeEach(() => fitView.mockClear());

  it('frames only the security alarm card and can fit the whole diagram again', () => {
    const controls = DiagramZoomControls({ observabilityNodes: [projectAlarms, securityAlarms] });
    const alarms = button(controls.props.children, 'View alarms');
    expect(alarms).toBeDefined();
    alarms!.onClick!();
    expect(fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: securityAlarms.id }] }));
    button(controls.props.children, 'Fit all objects')!.onClick!();
    expect(fitView.mock.lastCall?.[0]).not.toHaveProperty('nodes');
  });

  it('omits the shortcut outside Observability or without a security alarm card', () => {
    expect(button(DiagramZoomControls({}).props.children, 'View alarms')).toBeUndefined();
    expect(button(DiagramZoomControls({ observabilityNodes: [projectAlarms] }).props.children, 'View alarms')).toBeUndefined();
  });
});
