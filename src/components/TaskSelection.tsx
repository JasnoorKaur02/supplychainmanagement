import React, { useState } from 'react';
import { TaskConfig } from '../types';
import { Search, Zap, Flame, Shield, ArrowRight, Activity, Cpu } from 'lucide-react';
import { motion } from 'motion/react';

interface TaskSelectionProps {
  onSelectTask: (taskId: string, seed: number) => void;
  apiConnected: boolean;
}

const TASKS: TaskConfig[] = [
  {
    id: 'assess_disruption',
    title: 'Diagnose the Crisis',
    difficulty: 'Easy',
    color: 'green',
    description: 'Trace issues arising from the Hsinchu chip facility disruption. Investigate anomalous lead times and maintain assembly lines under a comfortable budget.',
    maxSteps: 15,
    icon: 'search'
  },
  {
    id: 'resolve_disruption',
    title: 'Fix the Crisis',
    difficulty: 'Medium',
    color: 'yellow',
    description: 'Severe floods in Rhineland have halted key sensor supplier pipelines. Negotiate emergency routing and shift inventory before late penalties compile.',
    maxSteps: 25,
    icon: 'zap'
  },
  {
    id: 'cascade_management',
    title: 'Manage Full Crisis',
    difficulty: 'Hard',
    color: 'red',
    description: 'A critical supplier fire collides with heavy maritime port congestion. Orchestrate a full-scale multi-tier recovery strategy with razor-thin margins.',
    maxSteps: 30,
    icon: 'flame'
  }
];

export const TaskSelection: React.FC<TaskSelectionProps> = ({ onSelectTask, apiConnected }) => {
  const [seed, setSeed] = useState<number>(42);

  const getIcon = (iconName: string) => {
    switch (iconName) {
      case 'search':
        return <Search className="text-emerald-600" size={24} />;
      case 'zap':
        return <Zap className="text-amber-500" size={24} />;
      case 'flame':
        return <Flame className="text-rose-500" size={24} />;
      default:
        return <Shield className="text-indigo-600" size={24} />;
    }
  };

  const getBadgeStyle = (color: string) => {
    switch (color) {
      case 'green':
        return 'bg-emerald-50 text-emerald-700 border-emerald-100';
      case 'yellow':
        return 'bg-amber-50 text-amber-700 border-amber-100';
      case 'red':
        return 'bg-rose-50 text-rose-700 border-rose-100';
      default:
        return 'bg-zinc-50 text-zinc-700 border-zinc-100';
    }
  };

  const getCardHoverStyle = (color: string) => {
    switch (color) {
      case 'green':
        return 'hover:border-emerald-200 hover:shadow-emerald-50/50';
      case 'yellow':
        return 'hover:border-amber-200 hover:shadow-amber-50/50';
      case 'red':
        return 'hover:border-rose-200 hover:shadow-rose-50/50';
      default:
        return 'hover:border-indigo-200';
    }
  };

  return (
    <div id="task-selection-screen" className="max-w-5xl mx-auto px-4 py-16">
      <div className="text-center mb-12">
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 border border-indigo-100 rounded-full text-xs font-semibold text-indigo-700 mb-4"
        >
          <Activity size={12} className="animate-pulse" />
          <span>RL Training Simulator</span>
        </motion.div>
        
        <motion.h1
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="text-4xl font-semibold text-zinc-900 tracking-tight font-sans"
        >
          Supply Chain HQ
        </motion.h1>
        
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="text-zinc-500 mt-3 text-lg max-w-xl mx-auto font-light"
        >
          Deploy reinforcement learning agents or manual command overrides to resolve real-time logistical disasters.
        </motion.p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="grid md:grid-cols-3 gap-6 mb-12"
      >
        {TASKS.map((task, index) => (
          <div
            key={task.id}
            id={`task-card-${task.id}`}
            className={`flex flex-col bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1 group cursor-pointer lg:p-8 ${getCardHoverStyle(task.color)}`}
            onClick={() => onSelectTask(task.id, seed)}
          >
            <div className="flex items-center justify-between mb-6">
              <div className="p-3 bg-zinc-50 rounded-xl group-hover:bg-zinc-100 transition-colors">
                {getIcon(task.icon)}
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${getBadgeStyle(task.color)}`}>
                {task.difficulty}
              </span>
            </div>

            <h3 className="text-xl font-semibold text-zinc-900 group-hover:text-indigo-600 transition-colors">
              {task.title}
            </h3>

            <p className="text-zinc-500 font-normal text-sm leading-relaxed mt-3 flex-grow">
              {task.description}
            </p>

            <div className="border-t border-zinc-100 pt-6 mt-6 flex items-center justify-between text-xs text-zinc-400">
              <span className="font-mono">EPISODE LENGTH: {task.maxSteps} DAYS</span>
              <div className="inline-flex items-center gap-1 text-indigo-600 font-medium group-hover:translate-x-1 transition-transform">
                <span>Start Mission</span>
                <ArrowRight size={14} />
              </div>
            </div>
          </div>
        ))}
      </motion.div>

      {/* Advanced Seed Panel */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4, duration: 0.4 }}
        className="max-w-md mx-auto bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-50 rounded-lg text-indigo-600">
            <Cpu size={18} />
          </div>
          <div className="text-left">
            <div className="text-sm font-semibold text-zinc-800">Environment Controls</div>
            <div className="text-xs text-zinc-400">Seed influences initial state disruptions</div>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <span className="text-xs font-mono text-zinc-500">SEED:</span>
          <input
            id="seed-input"
            type="number"
            value={seed}
            onChange={(e) => setSeed(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-20 px-2 py-1 bg-zinc-50 border border-zinc-200 rounded-lg text-sm text-zinc-800 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-mono text-center"
          />
        </div>
      </motion.div>

      {/* Server Status Pill */}
      <div className="text-center mt-12 text-xs font-mono">
        <span className="text-zinc-400">FASTAPI SERVER: </span>
        <span id="api-status-badge" className={`inline-flex items-center gap-1.5 font-medium px-2 py-0.5 rounded-full ${apiConnected ? 'text-emerald-700 bg-emerald-50 border border-emerald-100' : 'text-zinc-500 bg-zinc-100 border border-zinc-200'}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${apiConnected ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'}`} />
          {apiConnected ? 'CONNECTED TO AT HTTP://LOCALHOST:7860' : 'OFFLINE (USING LOCAL RL SIMULATION)'}
        </span>
      </div>
    </div>
  );
};
