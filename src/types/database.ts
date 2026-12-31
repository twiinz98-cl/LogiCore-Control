export type UserRole = 'operator' | 'supervisor' | 'admin';

export type OrderStage = 'reception' | 'picking' | 'armado' | 'dispatch';

export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface Organization {
  id: string;
  name: string;
  plan: string;
  created_at: string;
}

export interface Profile {
  id: string;
  org_id: string;
  full_name: string;
  role: UserRole;
  area: string;
  status: string;
  created_at: string;
  organizations?: Pick<Organization, 'name'> | null;
}

export interface Order {
  id: string;
  org_id: string;
  code: string;
  stage: OrderStage;
  pallet_count: number;
  created_by: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface RfEvent {
  id: string;
  org_id: string;
  order_id: string | null;
  operator_id: string | null;
  pallets: number;
  event_type: string;
  created_at: string;
}

export interface SafetyCheck {
  id: string;
  org_id: string;
  operator_id: string | null;
  passed: boolean;
  notes: string | null;
  created_at: string;
}

export interface AlertItem {
  id: string;
  org_id: string;
  severity: AlertSeverity;
  title: string;
  message: string | null;
  resolved: boolean;
  created_by: string | null;
  resolved_by: string | null;
  created_at: string;
  resolved_at: string | null;
}