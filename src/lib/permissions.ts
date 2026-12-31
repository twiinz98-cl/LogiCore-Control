import type { Profile } from '../types/database';

export type TabId = 'dashboard' | 'flow' | 'operators' | 'safety' | 'terminal' | 'reports';

export interface TabAccess {
  canView: boolean;
  canEdit: boolean;
  badge: 'Editable' | 'Solo lectura';
}

export function getTabAccess(profile: Profile, tab: TabId): TabAccess {
  const role = profile.role;

  if (role === 'admin') {
    return { canView: true, canEdit: true, badge: 'Editable' };
  }

  if (role === 'supervisor') {
    const editable = tab === 'dashboard' || tab === 'flow' || tab === 'operators' || tab === 'reports';
    return {
      canView: true,
      canEdit: editable,
      badge: editable ? 'Editable' : 'Solo lectura',
    };
  }

  // operator: foco en ejecución en RF y seguridad; resto en lectura
  const editable = tab === 'terminal' || tab === 'safety';
  return {
    canView: true,
    canEdit: editable,
    badge: editable ? 'Editable' : 'Solo lectura',
  };
}