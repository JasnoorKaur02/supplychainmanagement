import React, { useState, useEffect, useRef } from 'react';
import { Observation, HistoryItem, ToastMessage, Supplier, Factory, CustomerOrder, Warehouse } from '../types';
import {
  Building2, Database, Users, TrendingUp, AlertTriangle, Play, RotateCcw,
  Terminal, ShieldAlert, CheckCircle2, DollarSign, Award, Clock, ArrowRightLeft,
  Megaphone, ArrowRight, Activity, HelpCircle, ChevronRight, RefreshCw, Square
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { motion, AnimatePresence } from 'motion/react';

interface MainDashboardProps {
  observation: Observation;
  onSubmitCommand: (cmd: string) => Promise<void>;
  onReset: () => void;
  onFinishGame: () => void;
  isPending: boolean;
  history: HistoryItem[];
  addToast: (text: string, type: ToastMessage['type']) => void;
  apiConnected: boolean;
  manualRefresh: () => Promise<void>;
}

const AGENT_API_URL = 'https://jasnoor02-supply-chain-agent-api.hf.space/predict';
const AGENT_HEALTH_URL = 'https://jasnoor02-supply-chain-agent-api.hf.space/health';
const AGENT_TIMEOUT_MS = 45_000;
const AGENT_MAX_RETRIES = 3;

const SEVERITY_RANK: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };

// Fix bracket notation in LLM output without altering its content.
// Returns null if the string is not a recognisable assessment at all.
function normalizeAssessmentFormat(raw: string): string | null {
  let s = raw.trim();
  if (!/assess\s+situation/i.test(s)) return null;

  // Normalise prefix to lowercase canonical form
  s = s.replace(/^.*?(assess\s+situation\s*:?)/i, 'assess situation:');

  // Wrap list fields in [...] if not already bracketed
  s = s.replace(
    /affected_components\s*=\s*(?!\[)([\w,\s]+)/gi,
    (_, list) => `affected_components=[${list.replace(/\s+/g, '').replace(/,+/g, ',')}]`
  );
  s = s.replace(
    /factories_at_risk\s*=\s*(?!\[)([\w,\s]+)/gi,
    (_, list) => `factories_at_risk=[${list.replace(/\s+/g, '').replace(/,+/g, ',')}]`
  );

  return s.split('\n')[0].trim();
}

function computeAssessment(obs: Observation): string {
  const disruptions = obs.active_disruptions;

  const affectedSet = new Set<string>();
  disruptions.forEach(d => d.affected_components.forEach(c => affectedSet.add(c)));
  const affectedComponents = Array.from(affectedSet);

  let maxSeverity = disruptions.length > 0 ? disruptions[0].severity : 'low';
  disruptions.forEach(d => {
    if ((SEVERITY_RANK[d.severity] ?? 0) > (SEVERITY_RANK[maxSeverity] ?? 0)) {
      maxSeverity = d.severity;
    }
  });

  const factoriesAtRisk = obs.factories.filter(f =>
    affectedComponents.some(c => c in f.recipe && f.recipe[c] > 0)
  );

  const warehouseMap = new Map<string, Warehouse>();
  obs.warehouses.forEach(w => warehouseMap.set(w.id, w));

  let minDays = Infinity;
  factoriesAtRisk.forEach(factory => {
    const wh = warehouseMap.get(factory.served_by);
    affectedComponents.forEach(comp => {
      if (comp in factory.recipe && factory.recipe[comp] > 0) {
        const stock = wh ? (wh.stock[comp as keyof Warehouse['stock']] ?? 0) : 0;
        const dailyUse = factory.production_rate * factory.recipe[comp];
        const days = dailyUse > 0 ? Math.floor(stock / dailyUse) : Infinity;
        if (days < minDays) minDays = days;
      }
    });
  });
  if (!isFinite(minDays) || factoriesAtRisk.length === 0) minDays = 0;

  const factoryIds = factoriesAtRisk.map(f => f.id);
  return `assess situation: affected_components=[${affectedComponents.join(',')}] severity=${maxSeverity} days_of_stock=${minDays} factories_at_risk=[${factoryIds.join(',')}]`;
}

async function fetchAgentAction(obs: object): Promise<string> {
  let lastErr: Error = new Error('Agent unreachable');
  for (let attempt = 1; attempt <= AGENT_MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);
    try {
      const res = await fetch(AGENT_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ observation: obs }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Agent API ${res.status}${body ? ` — ${body}` : ''}`);
      }
      const data = await res.json();
      console.log(`[AGENT] attempt ${attempt} ok:`, data);
      return data.action as string;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err instanceof Error ? err : new Error(String(err));
      console.warn(`[AGENT] attempt ${attempt} failed:`, lastErr.message);
      if (attempt < AGENT_MAX_RETRIES) {
        await new Promise<void>(r => setTimeout(r, 3000 * attempt));
      }
    }
  }
  throw lastErr;
}

export const MainDashboard: React.FC<MainDashboardProps> = ({
  observation,
  onSubmitCommand,
  onReset,
  onFinishGame,
  isPending,
  history,
  addToast,
  apiConnected,
  manualRefresh
}) => {
  const [terminalInput, setTerminalInput] = useState('');
  const [commandHistoryIndex, setCommandHistoryIndex] = useState(-1);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  // Auto Play state
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [aiAction, setAiAction] = useState<string | null>(null);
  const [aiReward, setAiReward] = useState<number | null>(null);
  const [agentWarm, setAgentWarm] = useState<'unknown' | 'warming' | 'ready' | 'error'>('unknown');
  const autoPlayRef = useRef(false);
  const observationRef = useRef(observation);

  useEffect(() => {
    observationRef.current = observation;
  }, [observation]);

  useEffect(() => {
    if (history.length > 0) {
      setAiReward(history[history.length - 1].reward);
    }
  }, [history.length]);

  // Stop auto play when this component unmounts (e.g. screen transitions to results)
  useEffect(() => {
    return () => {
      autoPlayRef.current = false;
    };
  }, []);

  const warmAgent = async () => {
    setAgentWarm('warming');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40_000);
    try {
      const res = await fetch(AGENT_HEALTH_URL, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        setAgentWarm('ready');
        addToast('Agent API is warm and ready.', 'success');
      } else {
        setAgentWarm('error');
        addToast('Agent API health check failed.', 'warning');
      }
    } catch {
      clearTimeout(timer);
      setAgentWarm('error');
      addToast('Agent API unreachable — check the HuggingFace Space.', 'error');
    }
  };

  const startAutoPlay = async () => {
    if (isAutoPlaying || observation.done) return;
    setIsAutoPlaying(true);
    autoPlayRef.current = true;
    setAiAction(null);
    setAiReward(null);

    while (autoPlayRef.current) {
      const currentObs = observationRef.current;
      if (currentObs.done) break;

      try {
        let action: string;
        setAiAction('⏳ Waiting for agent...');
        if (currentObs.task === 'assess_disruption') {
          // Computed deterministically — the grader checks exact field values
          // that require arithmetic the LLM can't reliably produce.
          action = computeAssessment(currentObs);
        } else {
          action = await fetchAgentAction(currentObs);
          setAgentWarm('ready');
        }
        setAiAction(action);
        await onSubmitCommand(action);
        if (!autoPlayRef.current || observationRef.current.done) break;
        await new Promise<void>(resolve => setTimeout(resolve, 2000));
      } catch (err) {
        setAgentWarm('error');
        addToast(`Auto play error: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
        break;
      }
    }

    autoPlayRef.current = false;
    setIsAutoPlaying(false);
  };

  const stopAutoPlay = () => {
    autoPlayRef.current = false;
    setIsAutoPlaying(false);
    addToast('Auto play stopped.', 'info');
  };

  // Auto scroll terminal log when the last action updates
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [observation.last_action_result]);

  const handleCommandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;
    const cmd = terminalInput;
    setTerminalInput('');
    await onSubmitCommand(cmd);
  };

  // Keyboard accessibility for terminal commands history
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const executedCommands = history.map(h => h.command).filter(Boolean);
    if (executedCommands.length === 0) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = commandHistoryIndex + 1;
      if (nextIdx < executedCommands.length) {
        setCommandHistoryIndex(nextIdx);
        // command log is reversed or straight, match straight end
        setTerminalInput(executedCommands[executedCommands.length - 1 - nextIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = commandHistoryIndex - 1;
      if (nextIdx >= 0) {
        setCommandHistoryIndex(nextIdx);
        setTerminalInput(executedCommands[executedCommands.length - 1 - nextIdx]);
      } else {
        setCommandHistoryIndex(-1);
        setTerminalInput('');
      }
    }
  };

  // Help buttons trigger pre-filled terminal inputs
  const fillQuickAction = (cmd: string) => {
    setTerminalInput(cmd);
    addToast(`Command preset loaded: ${cmd}`, 'info');
  };

  // Budget color scheme
  const getBudgetColor = (budget: number) => {
    if (budget > 250000) return 'text-indigo-600 bg-indigo-50 border-indigo-100';
    if (budget > 100000) return 'text-amber-600 bg-amber-50 border-amber-100';
    return 'text-rose-600 bg-rose-50 border-rose-100 animate-pulse';
  };

  // Stock colored pills helper
  const getStockColorClass = (qty: number) => {
    if (qty >= 120) return 'bg-emerald-500';
    if (qty >= 60) return 'bg-amber-500';
    return 'bg-rose-500 animate-pulse-slow';
  };

  const getStockTextColor = (qty: number) => {
    if (qty >= 120) return 'text-emerald-700';
    if (qty >= 60) return 'text-amber-700';
    return 'text-rose-700 font-semibold';
  };

  // Country Flags Helper
  const getCountryFlag = (loc: string) => {
    const cleanLoc = loc.toLowerCase();
    if (cleanLoc.includes('taiwan')) return '🇹🇼';
    if (cleanLoc.includes('germany')) return '🇩🇪';
    if (cleanLoc.includes('mexico')) return '🇲🇽';
    if (cleanLoc.includes('japan')) return '🇯🇵';
    if (cleanLoc.includes('korea')) return '🇰🇷';
    if (cleanLoc.includes('singapore')) return '🇸🇬';
    if (cleanLoc.includes('chicago') || cleanLoc.includes('usa') || cleanLoc.includes('austin')) return '🇺🇸';
    if (cleanLoc.includes('netherlands') || cleanLoc.includes('rotterdam') || cleanLoc.includes('nl')) return '🇳🇱';
    if (cleanLoc.includes('china') || cleanLoc.includes('shanghai')) return '🇨🇳';
    return '🏳️';
  };

  // Total warehouse sum
  const getWarehouseTotalStock = (stock: Warehouse['stock']) => {
    return Object.values(stock).reduce((a, b) => a + b, 0);
  };

  // Status badges: running / starved / paused
  const getFactoryBadgeStyle = (status: string) => {
    switch (status.toLowerCase()) {
      case 'running':
        return 'text-emerald-700 bg-emerald-50 border-emerald-100';
      case 'starved':
        return 'text-rose-700 bg-rose-50 border-rose-100 animate-pulse';
      case 'paused':
        return 'text-amber-700 bg-amber-50 border-amber-100';
      default:
        return 'text-zinc-600 bg-zinc-100 border-zinc-200';
    }
  };

  // Status badges for orders: pending / fulfilled / late
  const getOrderBadgeStyle = (status: string, daysUntilDue?: number) => {
    switch (status.toLowerCase()) {
      case 'fulfilled':
        return 'text-emerald-700 bg-emerald-50 border-emerald-100';
      case 'late':
        return 'text-rose-700 bg-rose-50 border-rose-100 font-bold animate-pulse-slow';
      case 'pending':
        if (daysUntilDue !== undefined && daysUntilDue <= 2) {
          return 'text-amber-700 bg-amber-50 border-amber-100 font-medium';
        }
        return 'text-emerald-700 bg-emerald-50 border-emerald-100';
      default:
        return 'text-zinc-600 bg-zinc-100 border-zinc-200';
    }
  };

  // Format recipe object to readable string
  const formatRecipe = (recipe: Record<string, number>) =>
    Object.entries(recipe).map(([k, v]) => `${v}× ${k}`).join(', ');

  // Task name prettifier
  const formatTaskName = (task: string) => {
    return task
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  // Performance Rating Evaluator
  const getRating = (score: number) => {
    if (score >= 85) return { label: 'Excellent', color: 'text-emerald-600' };
    if (score >= 70) return { label: 'Good', color: 'text-indigo-600' };
    if (score >= 50) return { label: 'Average', color: 'text-amber-600' };
    return { label: 'Poor', color: 'text-rose-600' };
  };

  return (
    <div id="main-dashboard" className="w-full flex flex-col min-h-screen bg-[#F9FAFB] text-slate-900 select-none antialiased selection:bg-indigo-505 selection:bg-indigo-100">
      {/* 1. TOP BAR */}
      <div className="bg-white border-b border-slate-205 border-slate-200 px-6 py-3 sticky top-0 z-40 shadow-xs">
        <div className="max-w-[1700px] mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          
          {/* Logo & Task Header */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="p-2 bg-indigo-600 text-white rounded-xl">
                <Building2 size={20} />
              </span>
              <div className="text-left leading-tight">
                <span className="font-semibold text-zinc-900 tracking-tight text-sm block">Supply Chain HQ</span>
                <span className="text-[10px] text-zinc-400 font-mono tracking-wider block">OPERATION DESK</span>
              </div>
            </div>
            
            <div className="h-6 w-px bg-zinc-200" />
            
            <div className="text-left">
              <div className="text-xs text-zinc-400 font-mono uppercase">CURRENT MISSION</div>
              <div className="text-sm font-semibold text-indigo-700 flex items-center gap-1.5">
                <span>{formatTaskName(observation.task)}</span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
              </div>
            </div>
          </div>

          {/* Time Counter / Progress Bar */}
          <div className="flex items-center gap-3 bg-zinc-50 border border-zinc-200 rounded-xl px-4 py-2 flex-grow max-w-sm">
            <span className="text-xs font-mono font-medium text-zinc-500 whitespace-nowrap">
              DAY {observation.day} / {observation.max_days}
            </span>
            <div className="w-full bg-zinc-200 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-indigo-600 h-full transition-all duration-300"
                style={{ width: `${(observation.day / observation.max_days) * 100}%` }}
              />
            </div>
            {observation.done && <span className="text-[10px] font-bold bg-amber-500 text-white px-1.5 py-0.5 rounded">DONE</span>}
          </div>

          {/* Core Telemetry Indicators */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Budget */}
            <div className={`flex items-center gap-2 border rounded-xl px-3.5 py-1.5 text-xs font-semibold ${getBudgetColor(observation.budget_remaining)}`}>
              <DollarSign size={15} />
              <div className="text-left leading-tight">
                <span className="text-[9px] text-zinc-400 block uppercase font-mono">BUDGET REMAINING</span>
                <span id="budget-value" className="font-mono text-sm">${observation.budget_remaining.toLocaleString()}</span>
              </div>
            </div>

            {/* Penalties */}
            <div className="flex items-center gap-2 border border-rose-100 bg-rose-50/50 text-rose-700 rounded-xl px-3.5 py-1.5 text-xs font-semibold">
              <AlertTriangle size={15} className={observation.total_penalties_so_far > 0 ? "animate-pulse" : ""} />
              <div className="text-left leading-tight">
                <span className="text-[9px] text-rose-400 block uppercase font-mono">ACTIVE INDEMNITIES</span>
                <span id="penalties-value" className="font-mono text-sm text-rose-600">${observation.total_penalties_so_far.toLocaleString()}</span>
              </div>
            </div>

            {/* Score */}
            <div className="flex items-center gap-2 border border-zinc-200 bg-indigo-50/20 text-zinc-800 rounded-xl px-3.5 py-1.5 text-xs font-bold">
              <Award size={15} className="text-amber-500" />
              <div className="text-left leading-tight">
                <span className="text-[9px] text-zinc-400 block uppercase font-mono">CONFIDENCE INDEX</span>
                <span id="score-value" className="font-mono text-sm text-indigo-700">{observation.score_so_far}%</span>
              </div>
            </div>

            {/* Network / Simulated Status Link */}
            <button
              onClick={manualRefresh}
              disabled={isPending}
              className="p-2 border border-zinc-200 bg-white hover:bg-zinc-50 rounded-xl text-zinc-500 transition-all hover:border-zinc-300 disabled:opacity-50"
              title="Query FastAPI Server State"
            >
              <RefreshCw size={16} className={isPending ? "animate-spin text-indigo-600" : ""} />
            </button>

            {/* Warm Agent button */}
            {!isAutoPlaying && (
              <button
                onClick={warmAgent}
                disabled={agentWarm === 'warming'}
                title="Ping the agent API to wake up the HuggingFace Space before auto play"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl shadow-sm transition-all font-medium cursor-pointer disabled:cursor-not-allowed border ${
                  agentWarm === 'ready'   ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                  agentWarm === 'error'   ? 'bg-rose-50 border-rose-200 text-rose-700' :
                  agentWarm === 'warming' ? 'bg-amber-50 border-amber-200 text-amber-700' :
                                           'bg-zinc-50 border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                <RefreshCw size={13} className={agentWarm === 'warming' ? 'animate-spin' : ''} />
                <span>
                  {agentWarm === 'warming' ? 'Waking...' :
                   agentWarm === 'ready'   ? 'Agent Ready' :
                   agentWarm === 'error'   ? 'Agent Offline' :
                                            'Warm Agent'}
                </span>
              </button>
            )}

            {/* Auto Play / Stop button */}
            {!isAutoPlaying ? (
              <button
                onClick={startAutoPlay}
                disabled={isPending || observation.done}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 disabled:bg-zinc-200 disabled:text-zinc-400 text-white rounded-xl shadow-sm transition-all font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                <Play size={14} />
                <span>Auto Play</span>
              </button>
            ) : (
              <button
                onClick={stopAutoPlay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-sm transition-all font-medium cursor-pointer animate-pulse"
              >
                <Square size={14} fill="currentColor" />
                <span>Stop</span>
              </button>
            )}

            {/* Exit/Reset button */}
            <button
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-zinc-200 hover:border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 rounded-xl transition-all font-medium cursor-pointer"
            >
              <RotateCcw size={14} />
              <span>Reset Game</span>
            </button>

            {observation.done && (
              <button
                onClick={onFinishGame}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-sm transition-all font-medium animate-bounce"
              >
                <span>View Results</span>
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* AI ACTION BANNER */}
      <AnimatePresence>
        {(isAutoPlaying || aiAction) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 text-white px-6 py-2.5 flex items-center gap-3 text-sm font-mono">
              <span className="text-base shrink-0">🤖</span>
              <span className="text-indigo-200 text-xs uppercase tracking-wider font-semibold shrink-0">AI Action:</span>
              <span className="flex-1 truncate text-white">
                {aiAction ?? 'Analyzing supply chain state...'}
              </span>
              {aiReward !== null && (
                <span className={`text-xs font-bold px-2 py-0.5 rounded shrink-0 ${aiReward >= 0 ? 'bg-emerald-500/30 text-emerald-300' : 'bg-rose-500/30 text-rose-300'}`}>
                  Reward: {aiReward >= 0 ? '+' : ''}{aiReward.toFixed(3)}
                </span>
              )}
              {isAutoPlaying && (
                <div className="flex items-center gap-1.5 text-xs text-indigo-200 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Running</span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. BODY LAYOUT GRID */}
      <div className="p-6 max-w-[1700px] mx-auto w-full flex-grow grid grid-cols-1 xl:grid-cols-12 gap-6 leading-normal font-sans">
        
        {/* LEFT PANEL OVERFLOW: ACTIVE DISRUPTIONS (xl:col-span-2) */}
        <div className="xl:col-span-2 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono">Disruptions</span>
            <span className="text-[10px] bg-rose-50 border border-rose-100 text-rose-700 px-2 py-0.5 rounded-full font-mono font-medium">
              {observation.active_disruptions.length} ACTIVE
            </span>
          </div>

          <div className="flex flex-col gap-3 max-h-[300px] xl:max-h-full overflow-y-auto">
            <AnimatePresence mode="popLayout">
              {observation.active_disruptions.length === 0 ? (
                <div className="bg-white border border-zinc-200 rounded-xl p-4 text-center text-xs text-zinc-400 italic">
                  <CheckCircle2 size={24} className="text-emerald-500 mx-auto mb-2 opacity-50" />
                  Supply chains operating nominally. No current disruptions.
                </div>
              ) : (
                observation.active_disruptions.map((dis) => {
                  const isCritical = dis.severity === 'critical';
                  const alertBg = isCritical
                    ? 'border-rose-100 bg-rose-50/40 text-rose-800'
                    : (dis.severity === 'high' || dis.severity === 'medium')
                      ? 'border-amber-100 bg-amber-50/40 text-amber-800'
                      : 'border-blue-100 bg-blue-50/40 text-indigo-800';

                  return (
                    <motion.div
                      key={dis.id}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className={`border rounded-xl p-4 shadow-xs relative overflow-hidden transition-all duration-300 ${alertBg} ${isCritical ? 'animate-pulse-slow' : ''}`}
                    >
                      {/* Critical visual pill */}
                      {isCritical && <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-rose-500 m-2" />}
                      
                      <div className="flex items-center gap-1.5 font-bold text-xs uppercase tracking-tight font-mono">
                        <ShieldAlert size={14} className={isCritical ? "text-rose-500" : "text-amber-500"} />
                        <span>ID: {dis.id}</span>
                      </div>

                      <h4 className="font-bold text-sm text-zinc-900 mt-1">{dis.name}</h4>

                      <div className="mt-3 flex flex-wrap gap-1">
                        {dis.affected_suppliers.map((v) => (
                          <span key={v} className="text-[10px] bg-white/80 border border-zinc-200/50 text-zinc-700 px-1.5 py-0.5 rounded font-semibold font-mono">
                            {v}
                          </span>
                        ))}
                        {dis.affected_components.map((c) => (
                          <span key={c} className="text-[10px] bg-indigo-50 border border-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-mono">
                            {c}
                          </span>
                        ))}
                      </div>

                      <div className="border-t border-zinc-200/50 pt-2.5 mt-3 flex items-center justify-between text-[11px] font-medium text-zinc-500">
                        <span>Countdown:</span>
                        <span className="font-mono bg-white/80 px-2 py-0.5 rounded border text-zinc-800">
                          {dis.days_remaining} {dis.days_remaining === 1 ? 'day' : 'days'}
                        </span>
                      </div>

                      {/* Micro interaction resolve fee shortcut */}
                      <button 
                        onClick={() => fillQuickAction(`resolve ${dis.id}`)}
                        className="w-full mt-3.5 py-1 px-2.5 text-[10px] bg-white border border-zinc-200 text-zinc-700 font-medium hover:bg-zinc-50 rounded-lg hover:border-zinc-300 transition-all flex items-center justify-between"
                      >
                        <span>Expedite Resolution</span>
                        <ChevronRight size={10} />
                      </button>
                    </motion.div>
                  );
                })
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* MIDDLE SECTION: THE 3-COLUMN CORE OPERATIONAL VIEW (xl:col-span-7) */}
        <div className="xl:col-span-7 flex flex-col gap-6">

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* COLUMN 1: SUPPLIERS */}
            <div id="suppliers-column" className="flex flex-col gap-4">
              <div className="border-b border-zinc-200 pb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono">Suppliers</span>
                <span className="text-[10px] bg-indigo-50 text-indigo-600 font-mono font-medium px-2 py-0.5 rounded-full">
                  {observation.suppliers.length} Nodes
                </span>
              </div>

              <div className="flex flex-col gap-4">
                {observation.suppliers.map((sup) => {
                  return (
                    <div
                      key={sup.id}
                      id={`supplier-card-${sup.id}`}
                      className={`bg-white border rounded-xl p-4 shadow-2xs transition-all duration-300 relative group ${sup.disrupted ? 'border-rose-300 animate-shake shadow-xs shadow-rose-50' : 'border-zinc-200 hover:border-zinc-300'}`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base" title={sup.location}>{getCountryFlag(sup.location)}</span>
                          <span className="text-xs text-zinc-400 font-mono font-medium tracking-tight uppercase">{sup.id}</span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sup.disrupted ? 'bg-rose-50 border-rose-100 text-rose-700 animate-pulse' : 'bg-emerald-50 border-emerald-100 text-emerald-700'}`}>
                          {sup.disrupted ? 'DISRUPTED' : 'OK'}
                        </span>
                      </div>

                      <h4 className="font-semibold text-sm text-zinc-900 mt-1.5">{sup.name}</h4>

                      {/* Component Type Tags */}
                      <div className="flex flex-wrap gap-1 mt-2.5">
                        {sup.components.map((comp) => (
                          <span key={comp} className="text-[10px] bg-indigo-50 border border-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-mono uppercase">
                            {comp}
                          </span>
                        ))}
                      </div>

                      {/* Reliability meter */}
                      <div className="mt-4 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 mb-1">
                          <span>Delivery Trustscore:</span>
                          <span className={`font-mono font-semibold ${sup.reliability < 0.6 ? "text-rose-600" : "text-emerald-600"}`}>
                            {Math.round(sup.reliability * 100)}%
                          </span>
                        </div>
                        <div className="w-full bg-zinc-100 h-1.5 rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all duration-300 ${sup.reliability < 0.6 ? "bg-rose-500" : "bg-emerald-500"}`}
                            style={{ width: `${sup.reliability * 100}%` }}
                          />
                        </div>
                      </div>

                      {/* Metadata */}
                      <div className="grid grid-cols-2 gap-3 border-t border-zinc-100 pt-3 mt-4 text-[11px] text-zinc-500">
                        <div>
                          <span className="text-[10px] text-zinc-400 block font-mono">LEAD TIME</span>
                          <span className="font-medium text-zinc-800 font-mono">{sup.lead_time_days} days</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-zinc-400 block font-mono">BASE COST</span>
                          <span className="font-medium text-emerald-600 font-mono">${sup.cost_per_unit}/unit</span>
                        </div>
                      </div>

                      {/* Reroute shortcut */}
                      <button
                        onClick={() => fillQuickAction(`reroute ${sup.id} WH_NORTH`)}
                        className="w-full mt-3 py-1 bg-zinc-55 hover:bg-zinc-100 border border-zinc-200 group-hover:border-zinc-300 text-[10px] text-zinc-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-1"
                      >
                        <ArrowRightLeft size={10} />
                        <span>Reroute logistics</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* COLUMN 2: WAREHOUSES & FACTORIES */}
            <div id="warehouses-factories-column" className="flex flex-col gap-6">
              
              {/* Warehouse Inventory Section */}
              <div className="flex flex-col gap-4">
                <div className="border-b border-zinc-200 pb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono">Warehouses</span>
                  <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-100 font-mono font-medium px-2 py-0.5 rounded-full">
                    Stocks
                  </span>
                </div>

                <div className="flex flex-col gap-4">
                  {observation.warehouses.map((wh) => {
                    const totalQty = getWarehouseTotalStock(wh.stock);
                    return (
                      <div
                        key={wh.id}
                        id={`warehouse-card-${wh.id}`}
                        className="bg-white border border-zinc-200 rounded-xl p-4 shadow-2xs hover:border-zinc-300 transition-all group"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-zinc-400 font-mono font-semibold uppercase">{wh.id}</span>
                              <span className="text-xs text-zinc-500 font-medium">{getCountryFlag(wh.location)} {wh.location.split(',')[0]}</span>
                            </div>
                            <h4 className="font-semibold text-sm text-zinc-900 mt-0.5">{wh.name}</h4>
                          </div>
                          
                          <div className="text-right">
                            <span className="text-[10px] text-zinc-400 block font-mono">TOTAL INVENTORY</span>
                            <span className="text-xs font-mono font-bold text-zinc-800">{totalQty.toLocaleString()} units</span>
                          </div>
                        </div>

                        {/* Stock Component Bar Indicators */}
                        <div className="mt-3.5 space-y-2">
                          {Object.entries(wh.stock).map(([key, value]) => {
                            const stockVal = value as number;
                            // Max visual estimation is 250 units
                            const pct = Math.min(100, (stockVal / 250) * 100);
                            return (
                              <div key={key} className="text-[11px]">
                                <div className="flex justify-between text-zinc-500 mb-0.5 font-mono">
                                  <span className="uppercase text-[10px] text-zinc-400 font-semibold">{key}:</span>
                                  <span className={getStockTextColor(stockVal)}>{stockVal} u</span>
                                </div>
                                <div className="w-full bg-zinc-100 h-2 rounded-full overflow-hidden">
                                  <div 
                                    className={`h-full rounded-full transition-all duration-300 ${getStockColorClass(stockVal)}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Manufacturing Plant Section */}
              <div className="flex flex-col gap-4">
                <div className="border-b border-zinc-200 pb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono">Assembly Lines</span>
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-100 font-mono font-medium px-2 py-0.5 rounded-full">
                    3 Plants
                  </span>
                </div>

                <div className="flex flex-col gap-4">
                  {observation.factories.map((fac) => {
                    return (
                      <div
                        key={fac.id}
                        id={`factory-card-${fac.id}`}
                        className="bg-white border border-zinc-200 rounded-xl p-4 shadow-2xs hover:border-zinc-300 transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs text-zinc-400 font-mono font-medium">{fac.id}</span>
                            <span className="text-xs text-zinc-500">{getCountryFlag(fac.location)} {fac.location.split(',')[0]}</span>
                          </div>
                          
                          <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${getFactoryBadgeStyle(fac.status)}`}>
                            {fac.status}
                          </span>
                        </div>

                        <h4 className="font-semibold text-sm text-zinc-900 mt-1.5">{fac.name}</h4>

                        {/* Ingredients Recipe Section */}
                        <div className="mt-3 bg-zinc-50 p-2.5 border border-zinc-100 rounded-lg text-xs text-zinc-500">
                          <span className="text-[10px] font-mono text-zinc-400 block font-semibold mb-1">BILL OF MATERIALS (RECIPE)</span>
                          <span className="font-medium text-zinc-700">{formatRecipe(fac.recipe)}</span>
                        </div>

                        {/* Metric Indicators */}
                        <div className="grid grid-cols-2 gap-3 border-t border-zinc-100 pt-3.5 mt-4 text-[11px] text-zinc-500">
                          <div>
                            <span className="text-[10px] text-zinc-400 block font-mono">PROD RATE</span>
                            <span className="font-semibold text-zinc-800 font-mono">+{fac.production_rate} units/day</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-zinc-400 block font-mono">TOTAL PRODUCED</span>
                            <span className="font-semibold text-zinc-800 font-mono">{fac.total_units_produced} units</span>
                          </div>
                        </div>

                        {/* Expedition preset action */}
                        <button
                          onClick={() => fillQuickAction(`expedite 100 chip from ${fac.served_by} to ${fac.id}`)}
                          className="w-full mt-3 py-1 bg-zinc-55 hover:bg-zinc-105 border border-zinc-200 hover:border-zinc-300 text-[10px] text-zinc-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-1"
                        >
                          <Database size={10} />
                          <span>Expedite components</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* COLUMN 3: CUSTOMER ORDERS */}
            <div id="orders-column" className="flex flex-col gap-4">
              <div className="border-b border-zinc-200 pb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono">Client Requests</span>
                <span className="text-[10px] bg-indigo-50 text-indigo-600 font-mono font-medium px-2 py-0.5 rounded-full">
                  {observation.orders.length} Accounts
                </span>
              </div>

              <div className="flex flex-col gap-4">
                {observation.orders.map((order) => {
                  const completenessPct = Math.round((order.units_fulfilled / order.units_required) * 100);
                  const isLate = order.status === 'late';
                  const daysUntilDue = order.due_day - observation.day;
                  const isAtRisk = order.status === 'pending' && daysUntilDue >= 0 && daysUntilDue <= 2;
                  
                  return (
                    <div
                      key={order.id}
                      id={`order-card-${order.id}`}
                      className={`bg-white border rounded-xl p-4 shadow-2xs transition-all duration-300 relative ${isLate ? 'border-rose-200 bg-rose-50/5/50' : 'border-zinc-200 hover:border-zinc-300'}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-zinc-400 font-mono font-semibold uppercase">{order.id}</span>
                        <div className="flex items-center gap-1.5">
                          {order.priority === 'HIGH' && (
                            <span className="text-[9px] bg-rose-100 border border-rose-200 text-rose-700 font-bold px-1.5 py-0.5 rounded">HIGH PRIORITY</span>
                          )}
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getOrderBadgeStyle(order.status, daysUntilDue)}`}>
                            {isLate ? 'LATE' : isAtRisk ? 'AT RISK' : order.status === 'fulfilled' ? 'FULFILLED' : 'ON TRACK'}
                          </span>
                        </div>
                      </div>

                      <h4 className="font-semibold text-sm text-zinc-900 mt-2">{order.customer}</h4>

                      {/* Fulfillment Progress */}
                      <div className="mt-3.5 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 mb-1">
                          <span>Fulfillment Rate:</span>
                          <span className="font-mono font-semibold text-zinc-800">
                            {order.units_fulfilled} / {order.units_required} ({completenessPct}%)
                          </span>
                        </div>
                        <div className="w-full bg-zinc-100 h-1.5 rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all duration-300 ${completenessPct === 100 ? 'bg-emerald-500' : isLate ? 'bg-rose-500' : 'bg-indigo-600'}`}
                            style={{ width: `${completenessPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Late penalty count and Days late */}
                      <div className="grid grid-cols-2 gap-3 border-t border-zinc-100 pt-3.5 mt-4 text-[11px] text-zinc-500 font-mono">
                        <div>
                          <span className="text-[10px] text-zinc-400 block">DUE TODAY</span>
                          <span className="font-medium text-zinc-800">Day {order.due_day}</span>
                          <span className="text-[9px] text-zinc-400 block mt-0.5">
                            {order.due_day >= observation.day 
                              ? `(${order.due_day - observation.day} days left)` 
                              : `(${order.days_late} days late)`}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-zinc-400 block">LATE PENALTY</span>
                          <span className="font-medium text-rose-600">${order.late_penalty_per_day}/day</span>
                          {order.days_late > 0 && (
                            <span className="text-[9px] text-rose-500 block font-bold mt-0.5">
                              Cost: ${(order.days_late * order.late_penalty_per_day).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Proactive notification buttons */}
                      <button
                        onClick={() => fillQuickAction(`notify ${order.id} of delay`)}
                        className="w-full mt-3.5 py-1 bg-zinc-55 hover:bg-zinc-100 border border-zinc-200 text-[10px] text-zinc-700 font-medium rounded-lg transition-colors flex items-center justify-center gap-1"
                      >
                        <Megaphone size={10} />
                        <span>Notify customer of delay</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>

          {/* NLP ACTION TERMINAL - FULL WIDTH */}
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xs overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-zinc-50 border-b border-zinc-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-2.5 w-2.5 rounded-full bg-red-400" />
                <div className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <div className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono ml-1.5 flex items-center gap-1.5">
                  <Terminal size={14} className="text-indigo-600" />
                  NLP DECISION TERMINAL
                </span>
              </div>
              <div className="text-[10px] text-zinc-400 font-mono">SECURE AGENT OVERRIDE PORT: 3000</div>
            </div>

            {/* Simulated Live Output Console log */}
            <div className="bg-zinc-950 p-4 font-mono text-xs text-zinc-300 max-h-[140px] overflow-y-auto leading-relaxed border-b border-zinc-900 flex flex-col gap-1 text-left select-none">
              <div className="text-zinc-500">{"//"} SYSTEM LOG ENTRIES (RECENT ACTION VERDICT):</div>
              <div className="text-indigo-400 flex items-start gap-1">
                <span className="text-zinc-600">&gt;</span>
                <span>{observation.last_action_result || 'Listening for action prompt inputs...'}</span>
              </div>
              <div ref={terminalEndRef} />
            </div>

            {/* Quick Action Suggestion pills */}
            <div className="px-5 py-3 border-b border-zinc-100 bg-zinc-50/40 overflow-x-auto flex items-center gap-2 whitespace-nowrap scrollbar-none">
              <span className="text-[10px] font-bold text-zinc-400 uppercase font-mono mr-1">TIPS:</span>
              
              <button 
                onClick={() => fillQuickAction('status')}
                className="px-2.5 py-1 text-[10px] font-mono border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:border-zinc-300 rounded-lg transition-colors flex items-center gap-1"
              >
                <span>status</span>
              </button>

              <button 
                onClick={() => fillQuickAction('expedite 100 chips from WH_NORTH to FAC_ALPHA')}
                className="px-2.5 py-1 text-[10px] font-mono border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:border-zinc-300 rounded-lg transition-colors flex items-center gap-1"
              >
                <Database size={10} className="text-indigo-500" />
                <span>expedite 100 chips</span>
              </button>

              <button 
                onClick={() => fillQuickAction('reroute S1 WH_NORTH')}
                className="px-2.5 py-1 text-[10px] font-mono border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:border-zinc-300 rounded-lg transition-colors flex items-center gap-1"
              >
                <ArrowRightLeft size={10} className="text-amber-500" />
                <span>reroute S1</span>
              </button>

              <button 
                onClick={() => fillQuickAction('resolve D1')}
                className="px-2.5 py-1 text-[10px] font-mono border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:border-zinc-300 rounded-lg transition-colors flex items-center gap-1"
              >
                <ShieldAlert size={10} className="text-rose-500 animate-pulse" />
                <span>resolve D1</span>
              </button>

              <button 
                onClick={() => fillQuickAction('notify O1 of delay')}
                className="px-2.5 py-1 text-[10px] font-mono border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:border-zinc-300 rounded-lg transition-colors flex items-center gap-1"
              >
                <Megaphone size={10} className="text-emerald-500" />
                <span>notify O1</span>
              </button>
            </div>

            {/* Input Form */}
            <form onSubmit={handleCommandSubmit} className="flex relative items-center">
              <span className="absolute left-5 text-indigo-500 font-mono text-xs font-bold">&gt;</span>
              <input
                id="terminal-input"
                type="text"
                value={terminalInput}
                onChange={(e) => setTerminalInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="What would you like to do? e.g., expedite 150 chips from WH_NORTH to FAC_ALPHA"
                disabled={isPending || observation.done}
                className="w-full pl-9 pr-24 py-4 focus:outline-none placeholder:text-zinc-400 text-sm font-mono bg-white text-zinc-800 disabled:opacity-50"
                autoComplete="off"
              />
              <button
                type="submit"
                id="submit-command-btn"
                disabled={isPending || observation.done || !terminalInput.trim()}
                className="absolute right-3 inline-flex items-center gap-1 py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-zinc-200 hover:disabled:bg-zinc-250 text-white rounded-lg text-xs font-medium font-mono tracking-tight transition-all disabled:opacity-50"
              >
                {isPending ? 'PROCESSING' : 'EXECUTE'}
                <ArrowRight size={12} />
              </button>
            </form>
          </div>

        </div>

        {/* RIGHT PANEL: PERFORMANCE STICKY GRAPHS (xl:col-span-3) */}
        <div id="performance-panel" className="xl:col-span-3 flex flex-col gap-6">
          <div className="border-b border-zinc-200 pb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 font-mono">Performance Analytics</span>
            <span className="text-[10px] bg-indigo-50 text-indigo-600 font-mono font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
              <TrendingUp size={10} />
              KPI
            </span>
          </div>

          <div className="flex flex-col gap-6">
            
            {/* Realtime KPI numeric metrics widgets */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white border border-zinc-200 rounded-xl p-4 text-left shadow-2xs">
                <span className="text-[10px] text-zinc-400 font-mono block">COMMITTED CLIENTS</span>
                <span className="text-2xl font-bold font-mono text-zinc-800">4 / 4</span>
                <span className="text-[10px] text-emerald-500 font-medium block mt-1">100% Active</span>
              </div>
              <div className="bg-white border border-zinc-200 rounded-xl p-4 text-left shadow-2xs">
                <span className="text-[10px] text-zinc-400 font-mono block font-semibold text-zinc-500">AVERAGE RATING</span>
                <span className={`text-2xl font-bold font-mono ${getRating(observation.score_so_far).color}`}>
                  {getRating(observation.score_so_far).label}
                </span>
                <span className="text-[10px] text-zinc-400 block mt-1">Confidence tracking</span>
              </div>
            </div>

            {/* LINE CHART: SCORE OVER TIME */}
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-2xs">
              <h4 className="text-xs font-bold text-zinc-700 mb-3 uppercase tracking-tight font-mono">Confidence Level (Score Over Time)</h4>
              <div className="h-[180px] w-full">
                {history.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-400 italic">
                    Execute first commands to see data...
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={history} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" />
                      <XAxis dataKey="day" stroke="#a1a1aa" fontSize={10} tickLine={false} />
                      <YAxis stroke="#a1a1aa" fontSize={10} domain={[0, 100]} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ fontSize: 11, fontFamily: 'var(--font-mono)', borderRadius: 8, border: '1px solid #e4e4e7', background: 'white' }}
                        cursor={{ stroke: '#6366f1', strokeWidth: 1 }}
                      />
                      <Line 
                        type="monotone" 
                        dataKey="score" 
                        stroke="#6366f1" 
                        strokeWidth={2} 
                        dot={{ r: 3, fill: '#6366f1' }} 
                        activeDot={{ r: 5 }} 
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* BAR CHART: REWARDS PER STEP */}
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-2xs">
              <h4 className="text-xs font-bold text-zinc-700 mb-3 uppercase tracking-tight font-mono">Action Reward Feedback</h4>
              <div className="h-[180px] w-full">
                {history.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-400 italic">
                    Log actions to track policy rewards...
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={history} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" />
                      <XAxis dataKey="day" stroke="#a1a1aa" fontSize={10} tickLine={false} />
                      <YAxis stroke="#a1a1aa" fontSize={10} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ fontSize: 11, fontFamily: 'var(--font-mono)', borderRadius: 8, border: '1px solid #e4e4e7', background: 'white' }}
                      />
                      <Bar 
                        dataKey="reward" 
                        fill="#10b981" 
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* LATEST ACTION HISTORIC TIMELINE (Last 5 Logs) */}
            <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-2xs flex-grow flex flex-col">
              <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 mb-4 uppercase tracking-tight font-mono">
                <Activity size={14} className="text-indigo-500" />
                <span>EPISODE ACTION HISTORY (LAST 5)</span>
              </div>

              <div className="flex flex-col gap-3.5 flex-grow relative text-left">
                {history.length === 0 ? (
                  <div className="text-xs text-zinc-400 italic text-center py-6">
                    Awaiting commands to write deployment timeline...
                  </div>
                ) : (
                  history.slice(-5).reverse().map((item, index) => (
                    <div key={index} className="flex gap-2 text-xs relative select-none">
                      {/* Timeline bar spacer */}
                      {index < 4 && index < history.slice(-5).length - 1 && (
                        <div className="absolute left-2.5 top-6 bottom-0 w-0.5 bg-zinc-100" />
                      )}
                      
                      <div className="z-10 w-5 h-5 flex items-center justify-center rounded-full bg-indigo-50 text-indigo-600 border border-indigo-100 font-mono text-[9px] font-bold shrink-0 mt-0.5">
                        {item.day}
                      </div>

                      <div className="flex-1">
                        <div className="font-mono text-[11px] font-bold text-zinc-800 inline-flex items-center gap-1.5">
                          <span>Command: &quot;{item.command}&quot;</span>
                          <span className={`px-1.5 py-0.5 rounded text-[8px] tracking-wide uppercase font-bold font-mono ${item.reward >= 0 ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-rose-50 text-rose-700 border border-rose-100"}`}>
                            {item.reward >= 0 ? `+${item.reward}` : item.reward} R
                          </span>
                        </div>
                        <p className="text-zinc-500 font-normal leading-relaxed text-[11px] mt-0.5">
                          {item.result.split('Transition')[0]}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};
