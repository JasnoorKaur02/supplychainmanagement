/**
 * Types & Interfaces for the Supply Chain RL Environment Dashboard
 */

export interface ActiveDisruption {
  id: string;
  name: string;
  severity: 'CRITICAL' | 'MEDIUM' | 'LOW';
  affected_suppliers: string[];
  affected_components: string[];
  days_remaining: number;
}

export interface Supplier {
  id: string;
  name: string;
  location: string;
  components: string[];
  reliability: number; // 0 to 1
  lead_time_days: number;
  cost_per_unit: number;
  disrupted: boolean;
  disruption_days_remaining: number;
}

export interface Warehouse {
  id: string;
  name: string;
  location: string;
  stock: {
    chip: number;
    sensor: number;
    casing: number;
    motor: number;
    battery: number;
  };
}

export type FactoryStatus = 'RUNNING' | 'STARVED' | 'PAUSED';

export interface Factory {
  id: string;
  name: string;
  location: string;
  served_by: string[];
  production_rate: number;
  recipe: string;
  status: FactoryStatus;
  units_produced_today: number;
  total_units_produced: number;
  pause_days_remaining: number;
}

export interface CustomerOrder {
  id: string;
  customer: string;
  units_required: number;
  units_fulfilled: number;
  due_day: number;
  late_penalty_per_day: number;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'ON TRACK' | 'AT RISK' | 'LATE';
  days_late: number;
}

export interface Observation {
  task: string;
  day: number;
  max_days: number;
  budget_remaining: number;
  total_penalties_so_far: number;
  score_so_far: number;
  done: boolean;
  active_disruptions: ActiveDisruption[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  factories: Factory[];
  orders: CustomerOrder[];
  last_action_result: string;
  available_actions: string[];
}

export interface HistoryItem {
  day: number;
  score: number;
  reward: number;
  command: string;
  result: string;
}

export interface TaskConfig {
  id: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  color: 'green' | 'yellow' | 'red';
  description: string;
  maxSteps: number;
  icon: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  type: 'success' | 'error' | 'info' | 'warning';
  duration?: number;
}
