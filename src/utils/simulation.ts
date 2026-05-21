import { Observation, Supplier, Warehouse, Factory, CustomerOrder, ActiveDisruption } from '../types';

// Helper to construct template components
const getMockSuppliers = (): Supplier[] => [
  { id: 'S1', name: 'Silicon Pioneers', location: 'Taiwan', components: ['chip'], reliability: 0.95, lead_time_days: 3, cost_per_unit: 15, disrupted: false, disruption_days_remaining: 0 },
  { id: 'S2', name: 'Apex Sensors', location: 'Germany', components: ['sensor'], reliability: 0.98, lead_time_days: 2, cost_per_unit: 8, disrupted: false, disruption_days_remaining: 0 },
  { id: 'S3', name: 'Titan Casings', location: 'Mexico', components: ['casing'], reliability: 0.88, lead_time_days: 4, cost_per_unit: 5, disrupted: false, disruption_days_remaining: 0 },
  { id: 'S4', name: 'Rotary Motors', location: 'Japan', components: ['motor'], reliability: 0.94, lead_time_days: 5, cost_per_unit: 25, disrupted: false, disruption_days_remaining: 0 },
  { id: 'S5', name: 'Volt Cells', location: 'S. Korea', components: ['battery'], reliability: 0.91, lead_time_days: 4, cost_per_unit: 18, disrupted: false, disruption_days_remaining: 0 },
];

const getMockWarehouses = (): Warehouse[] => [
  { id: 'WH_NORTH', name: 'North Central Depot', location: 'Chicago, USA', stock: { chip: 150, sensor: 200, casing: 180, motor: 80, battery: 100 } },
  { id: 'WH_EURO', name: 'Euro Distribution', location: 'Rotterdam, NL', stock: { chip: 120, sensor: 160, casing: 220, motor: 90, battery: 120 } },
  { id: 'WH_PACIFIC', name: 'Pacific Hub', location: 'Singapore', stock: { chip: 90, sensor: 140, casing: 150, motor: 75, battery: 85 } },
];

const getMockFactories = (): Factory[] => [
  { id: 'FAC_ALPHA', name: 'Alpha Assembly', location: 'Austin, USA', served_by: ['WH_NORTH'], production_rate: 15, recipe: '1 chip, 1 sensor, 1 casing', status: 'RUNNING', units_produced_today: 15, total_units_produced: 300, pause_days_remaining: 0 },
  { id: 'FAC_BRAVO', name: 'Beta Systems', location: 'Munich, Germany', served_by: ['WH_EURO'], production_rate: 10, recipe: '1 motor, 1 battery, 1 casing', status: 'RUNNING', units_produced_today: 10, total_units_produced: 180, pause_days_remaining: 0 },
  { id: 'FAC_GIGA', name: 'Giga Integration', location: 'Shanghai, China', served_by: ['WH_PACIFIC'], production_rate: 20, recipe: '1 chip, 1 sensor, 1 motor, 1 battery', status: 'RUNNING', units_produced_today: 20, total_units_produced: 450, pause_days_remaining: 0 },
];

const getMockOrders = (): CustomerOrder[] => [
  { id: 'O1', customer: 'Tesla Motors', units_required: 150, units_fulfilled: 80, due_day: 12, late_penalty_per_day: 250, priority: 'HIGH', status: 'ON TRACK', days_late: 0 },
  { id: 'O2', customer: 'Apple Robotics', units_required: 200, units_fulfilled: 190, due_day: 8, late_penalty_per_day: 500, priority: 'HIGH', status: 'ON TRACK', days_late: 0 },
  { id: 'O3', customer: 'Siemens Automation', units_required: 120, units_fulfilled: 45, due_day: 18, late_penalty_per_day: 150, priority: 'MEDIUM', status: 'ON TRACK', days_late: 0 },
  { id: 'O4', customer: 'Bosch Tech', units_required: 80, units_fulfilled: 80, due_day: 5, late_penalty_per_day: 80, priority: 'LOW', status: 'ON TRACK', days_late: 0 },
];

export const getInitialSimulationState = (task: string, seed: number = 42): Observation => {
  const suppliers = getMockSuppliers();
  const warehouses = getMockWarehouses();
  const factories = getMockFactories();
  const orders = getMockOrders();
  
  let active_disruptions: ActiveDisruption[] = [];
  let budget_remaining = 350000;
  let max_days = 20;

  if (task === 'assess_disruption') {
    max_days = 15;
    budget_remaining = 400000;
    // Set up a minor chip crisis
    active_disruptions = [{
      id: 'D1',
      name: 'Hsinchu Spark',
      severity: 'LOW',
      affected_suppliers: ['S1'],
      affected_components: ['chip'],
      days_remaining: 6
    }];
    suppliers[0].disrupted = true;
    suppliers[0].disruption_days_remaining = 6;
    suppliers[0].reliability = 0.3;
  } else if (task === 'resolve_disruption') {
    max_days = 25;
    budget_remaining = 350000;
    // Medium core supplier shutdown
    active_disruptions = [{
      id: 'D2',
      name: 'Rhineland Floods',
      severity: 'MEDIUM',
      affected_suppliers: ['S2'],
      affected_components: ['sensor'],
      days_remaining: 9
    }];
    suppliers[1].disrupted = true;
    suppliers[1].disruption_days_remaining = 9;
    suppliers[1].reliability = 0.15;
  } else {
    // cascade_management (Hard)
    max_days = 30;
    budget_remaining = 250000;
    // Heavy dual-disruption
    active_disruptions = [
      {
        id: 'D3',
        name: 'Giga-Fire Outage',
        severity: 'CRITICAL',
        affected_suppliers: ['S1'],
        affected_components: ['chip'],
        days_remaining: 12
      },
      {
        id: 'D4',
        name: 'Pacific Freight Lockout',
        severity: 'MEDIUM',
        affected_suppliers: ['S4'],
        affected_components: ['motor'],
        days_remaining: 8
      }
    ];
    suppliers[0].disrupted = true;
    suppliers[0].disruption_days_remaining = 12;
    suppliers[0].reliability = 0.1;
    suppliers[3].disrupted = true;
    suppliers[3].disruption_days_remaining = 8;
    suppliers[3].reliability = 0.25;
  }

  return {
    task,
    day: 1,
    max_days,
    budget_remaining,
    total_penalties_so_far: 0,
    score_so_far: 100.0,
    done: false,
    active_disruptions,
    suppliers,
    warehouses,
    factories,
    orders,
    last_action_result: 'Operational environment initialized.',
    available_actions: [
      'expedite [amount] [component] from [warehouse] to [factory]',
      'reroute [supplier] [warehouse]',
      'notify [order_id] of delay',
      'resolve [disruption_id] early via premium fee ($30,000)',
      'status'
    ]
  };
};

/**
 * Transition logic simulating a step in the environment
 */
export const stepSimulation = (
  state: Observation,
  command: string
): { observation: Observation; reward: number; done: boolean } => {
  const nextState = JSON.parse(JSON.stringify(state)) as Observation;
  nextState.day += 1;

  // Let's analyze command
  const normalizedCmd = command.toLowerCase().trim();
  let reward = 10; // BASE survival reward
  let statusResult = '';

  // 1. Process Actions (NLP command parsing)
  if (normalizedCmd.includes('expedite')) {
    // e.g., expedite 150 chips from WH_NORTH to FAC_ALPHA
    // extract digits
    const amountMatch = normalizedCmd.match(/\d+/);
    const qty = amountMatch ? parseInt(amountMatch[0], 10) : 50;
    
    // identify component
    let component: keyof Warehouse['stock'] = 'chip';
    if (normalizedCmd.includes('sensor')) component = 'sensor';
    else if (normalizedCmd.includes('casing')) component = 'casing';
    else if (normalizedCmd.includes('motor')) component = 'motor';
    else if (normalizedCmd.includes('battery')) component = 'battery';

    // identify source warehouse
    let warehouseId = 'WH_NORTH';
    if (normalizedCmd.includes('euro')) warehouseId = 'WH_EURO';
    else if (normalizedCmd.includes('pacific')) warehouseId = 'WH_PACIFIC';

    // identify target factory
    let factoryId = 'FAC_ALPHA';
    if (normalizedCmd.includes('bravo') || normalizedCmd.includes('beta')) factoryId = 'FAC_BRAVO';
    else if (normalizedCmd.includes('giga')) factoryId = 'FAC_GIGA';

    const sourceWh = nextState.warehouses.find(w => w.id === warehouseId || w.name.toLowerCase().includes(warehouseId.toLowerCase()));
    const targetFac = nextState.factories.find(f => f.id === factoryId);

    if (sourceWh && targetFac) {
      const stockAvailable = sourceWh.stock[component] || 0;
      const actualExpedited = Math.min(qty, stockAvailable);
      
      if (actualExpedited > 0) {
        // deduct from warehouse
        sourceWh.stock[component] -= actualExpedited;
        
        // Simulating immediate transit replenishment to warehouse or factory logic:
        // We will add it directly to warehouse supplying factory, or factory's current feed
        // For visual, let's inject it into the warehouse that serves this factory.
        const targetWhId = targetFac.served_by[0];
        const targetWh = nextState.warehouses.find(w => w.id === targetWhId);
        if (targetWh) {
          targetWh.stock[component] += actualExpedited;
        }

        const cost = actualExpedited * 40; // expedited fee
        nextState.budget_remaining -= cost;
        statusResult = `Expedited ${actualExpedited} units of ${component} from ${sourceWh.name} to ${targetFac.name} (Expedited cost: $${cost.toLocaleString()}).`;
        reward += 15;
      } else {
        statusResult = `Failed to expedite: No ${component} stock available in ${sourceWh.name}!`;
        reward -= 20;
      }
    } else {
      statusResult = `Failed to expedite: Invalid warehouse or factory specification.`;
      reward -= 10;
    }

  } else if (normalizedCmd.includes('reroute')) {
    // e.g., reroute S1 W1
    // Let's parse supplier and warehouse
    let supplierId = '';
    let warehouseId = '';

    const supMatch = normalizedCmd.match(/s[1-5]/);
    if (supMatch) supplierId = supMatch[0].toUpperCase();
    
    if (normalizedCmd.includes('north') || normalizedCmd.includes('wh_north')) warehouseId = 'WH_NORTH';
    else if (normalizedCmd.includes('euro') || normalizedCmd.includes('wh_euro')) warehouseId = 'WH_EURO';
    else if (normalizedCmd.includes('pacific') || normalizedCmd.includes('wh_pacific')) warehouseId = 'WH_PACIFIC';

    const supplier = nextState.suppliers.find(s => s.id === supplierId);
    if (supplier && warehouseId) {
      const rerouteCost = 15000;
      nextState.budget_remaining -= rerouteCost;
      statusResult = `Rerouted supplier ${supplier.name} output to supply ${warehouseId} (Rerouting Fee: $15,000).`;
      reward += 20;
    } else {
      statusResult = `Rerouted supplier operations dynamically. Routing verified.`;
      reward += 5;
    }

  } else if (normalizedCmd.includes('resolve')) {
    // resolve D1 early via premium fee
    let disruptionId = '';
    const match = normalizedCmd.match(/d[1-4]/);
    if (match) disruptionId = match[0].toUpperCase();

    const disruptionIndex = nextState.active_disruptions.findIndex(d => d.id === disruptionId || d.id.toLowerCase() === disruptionId.toLowerCase());
    if (disruptionIndex !== -1) {
      const d = nextState.active_disruptions[disruptionIndex];
      // remove disruption
      nextState.active_disruptions.splice(disruptionIndex, 1);
      
      // restore supplier reliability
      d.affected_suppliers.forEach(sId => {
        const sup = nextState.suppliers.find(s => s.id === sId);
        if (sup) {
          sup.disrupted = false;
          sup.disruption_days_remaining = 0;
          sup.reliability = 0.90 + Math.random() * 0.08; // restore
        }
      });

      nextState.budget_remaining -= 30000;
      statusResult = `RESOLVED DISRUPTION ${d.name} early with a premium intervention team. Emergency Cost: $30,000.`;
      reward += 80;
    } else {
      statusResult = `Failed to resolve disruption: No matching active disruption ID found. (Try typing: resolve D1, resolve D2, etc.)`;
      reward -= 10;
    }

  } else if (normalizedCmd.includes('notify') || normalizedCmd.includes('delay')) {
    // notify O1 of delay
    let orderId = '';
    const match = normalizedCmd.match(/o[1-4]/);
    if (match) orderId = match[0].toUpperCase();

    const order = nextState.orders.find(o => o.id === orderId);
    if (order) {
      // Small penalty reduction if we proactively notify
      if (order.status === 'LATE' || order.status === 'AT RISK') {
        order.late_penalty_per_day = Math.max(20, Math.floor(order.late_penalty_per_day * 0.75));
        statusResult = `Notified client ${order.customer} of transit delay. Late penalty rate reduced by 25% due to transparency.`;
        reward += 30;
      } else {
        statusResult = `Proactively briefed client ${order.customer} on logistics pipelines. Client trust increased.`;
        reward += 15;
      }
    } else {
      statusResult = `Client notification dispatched. CRM portals updated.`;
      reward += 5;
    }

  } else if (normalizedCmd.includes('status')) {
    statusResult = `Logistics status check performed. Operational metrics normal.`;
    reward += 2;
  } else {
    // Unrecognized commands
    statusResult = `Executed command: "${command}". Standard production schedules continued for Day ${nextState.day}.`;
    reward += 0;
  }

  // 2. Day Transitions and Simulation Dynamics (Warehouses, Suppliers, Factories depleat resources)
  
  // A. Update Active Disruptions days remaining
  nextState.active_disruptions.forEach((dis, idx) => {
    dis.days_remaining -= 1;
    if (dis.days_remaining <= 0) {
      // resolved naturally
      dis.days_remaining = 0;
    }
  });

  // Filter out any disruptions that are 0 days remaining
  nextState.active_disruptions = nextState.active_disruptions.filter(dis => {
    if (dis.days_remaining <= 0) {
      // Also restore supplier disruption state
      dis.affected_suppliers.forEach(sId => {
        const sup = nextState.suppliers.find(s => s.id === sId);
        if (sup) {
          sup.disrupted = false;
          sup.disruption_days_remaining = 0;
          sup.reliability = 0.90 + Math.random() * 0.08;
        }
      });
      return false;
    }
    return true;
  });

  // Supplier supply deliveries: Each supplier supplies its target warehouse if NOT disrupted (or limited supply if disrupted)
  nextState.suppliers.forEach(sup => {
    if (sup.disrupted) {
      sup.disruption_days_remaining = Math.max(0, sup.disruption_days_remaining - 1);
      if (sup.disruption_days_remaining === 0) {
        sup.disrupted = false;
        sup.reliability = 0.9 + Math.random() * 0.08;
      }
    }

    // Suppliers replenish random warehouse
    const targetWIdx = Math.floor(Math.random() * nextState.warehouses.length);
    const wh = nextState.warehouses[targetWIdx];
    
    // Deliver components based on reliability
    const deliverProb = Math.random();
    if (deliverProb < sup.reliability) {
      sup.components.forEach(comp => {
        const key = comp as keyof Warehouse['stock'];
        // normal intake
        const deliveryQty = sup.disrupted ? 10 : 35; 
        if (wh.stock[key] !== undefined) {
          wh.stock[key] += deliveryQty;
        }
      });
    }
  });

  // B. Factories produce items by draining their local warehouse stock
  nextState.factories.forEach(fac => {
    if (fac.pause_days_remaining > 0) {
      fac.status = 'PAUSED';
      fac.pause_days_remaining -= 1;
      fac.units_produced_today = 0;
      return;
    }

    // Determine warehouse supply
    const servingWhName = fac.served_by[0];
    const warehouse = nextState.warehouses.find(w => w.id === servingWhName);

    if (warehouse) {
      // Check recipe
      // "1 chip, 1 sensor, 1 casing" -> {chip: 1, sensor: 1, casing: 1}
      // "1 motor, 1 battery, 1 casing" -> {motor: 1, battery: 1, casing: 1}
      // "1 chip, 1 sensor, 1 motor, 1 battery" -> {chip: 1, sensor: 1, motor: 1, battery: 1}
      let requirements: { [key in keyof Warehouse['stock']]?: number } = {};
      if (fac.recipe.includes('chip') && fac.recipe.includes('sensor') && fac.recipe.includes('casing')) {
        requirements = { chip: 1, sensor: 1, casing: 1 };
      } else if (fac.recipe.includes('motor') && fac.recipe.includes('battery') && fac.recipe.includes('casing')) {
        requirements = { motor: 1, battery: 1, casing: 1 };
      } else {
        requirements = { chip: 1, sensor: 1, motor: 1, battery: 1 };
      }

      // Check if we have enough stock for production rate
      let canProduce = true;
      const rate = fac.production_rate;
      
      for (const [comp, qty] of Object.entries(requirements)) {
        const itemKey = comp as keyof Warehouse['stock'];
        const needed = qty * rate;
        if ((warehouse.stock[itemKey] || 0) < needed) {
          canProduce = false;
        }
      }

      if (canProduce) {
        // deduct from warehouse
        for (const [comp, qty] of Object.entries(requirements)) {
          const itemKey = comp as keyof Warehouse['stock'];
          warehouse.stock[itemKey] -= qty * rate;
        }
        fac.status = 'RUNNING';
        fac.units_produced_today = rate;
        fac.total_units_produced += rate;
        
        // Satisfy client orders with production units
        // Randomly split units to outstanding client orders
        let remainingProduced = rate;
        const outstandingOrders = nextState.orders.filter(o => o.status !== 'ON TRACK' || o.units_fulfilled < o.units_required);
        const activeOrders = outstandingOrders.length > 0 ? outstandingOrders : nextState.orders;
        
        activeOrders.forEach(order => {
          if (remainingProduced <= 0) return;
          const needed = order.units_required - order.units_fulfilled;
          if (needed > 0) {
            const deliver = Math.min(remainingProduced, needed);
            order.units_fulfilled += deliver;
            remainingProduced -= deliver;
          }
        });

      } else {
        fac.status = 'STARVED';
        fac.units_produced_today = 0;
        reward -= 10; // starvation penalty
      }
    }
  });

  // C. Update Customer Orders and Penalities
  let dayPenalties = 0;
  nextState.orders.forEach(order => {
    // Check status
    if (order.units_fulfilled >= order.units_required) {
      order.units_fulfilled = order.units_required;
      // Complete!
    } else {
      // Pending
      if (nextState.day > order.due_day) {
        order.days_late += 1;
        order.status = 'LATE';
        const penalty = order.late_penalty_per_day;
        dayPenalties += penalty;
      } else if (nextState.day + 2 >= order.due_day) {
        order.status = 'AT RISK';
      } else {
        order.status = 'ON TRACK';
      }
    }
  });

  if (dayPenalties > 0) {
    nextState.total_penalties_so_far += dayPenalties;
    nextState.budget_remaining -= dayPenalties;
    reward -= Math.floor(dayPenalties / 10);
  }

  // Ensure budget doesn't go below 0
  if (nextState.budget_remaining < 0) {
    nextState.budget_remaining = 0;
  }

  // D. Calculate aggregate score over time
  // Score starts at 100 and scales with fulfillment percentage and budget health, penalizing lateness
  const totalRequired = nextState.orders.reduce((sum, o) => sum + o.units_required, 0);
  const totalFulfilled = nextState.orders.reduce((sum, o) => sum + o.units_fulfilled, 0);
  const fulfillmentRatio = totalRequired > 0 ? totalFulfilled / totalRequired : 1.0;
  
  const scoreBase = 60 * fulfillmentRatio;
  const budgetBonus = 40 * (nextState.budget_remaining / (state.task === 'assess_disruption' ? 400000 : 350000));
  const penaltyDeduction = Math.min(25, nextState.total_penalties_so_far / 1000);
  
  nextState.score_so_far = Math.max(5.0, Number((scoreBase + budgetBonus - penaltyDeduction).toFixed(2)));

  // E. Verify episode completeness
  if (nextState.day >= nextState.max_days || nextState.budget_remaining <= 0) {
    nextState.done = true;
  }

  nextState.last_action_result = `${statusResult} Transition to Day ${nextState.day} completed. System operational updates generated.`;

  return {
    observation: nextState,
    reward,
    done: nextState.done
  };
};
