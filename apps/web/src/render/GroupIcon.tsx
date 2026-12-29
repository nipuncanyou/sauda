import { memo } from 'react';
import type { Group } from '@sauda/contracts';
import { ICONS } from '../../../../art/icons/icons.ts';
import { GROUP_COLOUR, ON_COLOUR } from '../../../../art/faces/tokens.ts';

/** The group's sign on its colour. Never colour alone. */
export const GroupIcon = memo(function GroupIcon({ group, size = 26 }: { group: Group; size?: number }) {
  return (
    <svg className="group-icon" viewBox="-3 -3 30 30" width={size} height={size} aria-hidden="true" color={ON_COLOUR[group]} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M-3 -3h30v30h-30z" fill={GROUP_COLOUR[group]} stroke="none" />
      <g dangerouslySetInnerHTML={{ __html: ICONS[group] }} />
    </svg>
  );
});
