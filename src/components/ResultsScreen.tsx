import React, { useEffect } from 'react';
import { Observation, ToastMessage } from '../types';
import { 
  Award, TrendingUp, DollarSign, AlertTriangle, Calendar, Building2, 
  CheckCircle2, RotateCcw, ShieldCheck, ChevronRight
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { motion } from 'motion/react';

interface ResultsScreenProps {
  observation: Observation;
  onRestart: () => void;
  addToast: (text: string, type: ToastMessage['type']) => void;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({ observation, onRestart, addToast }) => {
  const finalScore = Math.round(observation.score_so_far);
  
  // Calculate final diagnostics
  const totalRequired = observation.orders.reduce((sum, o) => sum + o.units_required, 0);
  const totalFulfilled = observation.orders.reduce((sum, o) => sum + o.units_fulfilled, 0);
  const orderPct = totalRequired > 0 ? Math.round((totalFulfilled / totalRequired) * 100) : 100;

  const totalCapacity = observation.factories.reduce((sum, f) => sum + f.total_units_produced, 0);

  // Performance Rating Evaluator
  const getRatingStats = (score: number) => {
    if (score >= 85) {
      return { 
        label: 'Excellent Operations', 
        desc: 'Masterclass logistics policy. Outstanding mitigation of disruptions and brilliant budget balance.', 
        colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-100',
        ringColor: 'stroke-emerald-500',
        rating: 'Excellent'
      };
    }
    if (score >= 70) {
      return { 
        label: 'Good Mitigation', 
        desc: 'Highly efficient operations. Kept supply paths active with reasonable penalty management.', 
        colorClass: 'text-indigo-700 bg-indigo-50 border-indigo-100',
        ringColor: 'stroke-indigo-500',
        rating: 'Good'
      };
    }
    if (score >= 45) {
      return { 
        label: 'Average Performance', 
        desc: 'Acceptable results. Several delays occurred but supply lanes survived without fully bankrupting.', 
        colorClass: 'text-amber-700 bg-amber-50 border-amber-100',
        ringColor: 'stroke-amber-500',
        rating: 'Average'
      };
    }
    return { 
      label: 'Sub-Optimal Operations', 
      desc: 'Critical bottlenecks occurred. Budget drained fast by compounding late-order indemnities.', 
      colorClass: 'text-rose-700 bg-rose-50 border-rose-100',
      ringColor: 'stroke-rose-500',
      rating: 'Poor'
    };
  };

  const stats = getRatingStats(finalScore);

  // Run confetti celebration on mount!
  useEffect(() => {
    if (finalScore >= 45) {
      // Confetti storm
      const duration = 2.5 * 1000;
      const animationEnd = Date.now() + duration;
      const defaults = { startVelocity: 25, spread: 360, ticks: 60, zIndex: 100 };

      const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min;

      const interval = window.setInterval(() => {
        const timeLeft = animationEnd - Date.now();

        if (timeLeft <= 0) {
          return clearInterval(interval);
        }

        const particleCount = 50 * (timeLeft / duration);
        // source left
        confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } });
        // source right
        confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } });
      }, 250);

      addToast(`Evaluation Complete! Rating: ${stats.rating}`, 'success');

      return () => clearInterval(interval);
    } else {
      addToast('Evaluation Completed. Review post-incident summary details below.', 'warning');
    }
  }, [finalScore, stats.rating]);

  return (
    <div id="results-screen" className="max-w-3xl mx-auto px-4 py-16">
      <div className="bg-white border border-zinc-200 rounded-3xl p-8 md:p-12 shadow-sm text-center">
        
        {/* Animated CheckBadge */}
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, type: 'spring' }}
          className="inline-flex p-4 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-600 mb-6"
        >
          <ShieldCheck size={40} className="animate-pulse" />
        </motion.div>

        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 font-sans">
          Episode Assessment Completed
        </h1>
        <p className="text-zinc-500 font-normal leading-relaxed text-sm mt-2 max-w-md mx-auto">
          The environment reached terminal status. Logistics history has been successfully finalized for policy analysis.
        </p>

        {/* 2. THE BIG CONFIDENCE RADIAL CARD */}
        <div className="my-10 grid md:grid-cols-2 gap-8 items-center bg-zinc-50/50 border border-zinc-100 rounded-2xl p-6 text-left">
          
          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-bold font-mono tracking-widest text-zinc-400 uppercase">OPERATIONS QUALITY EVALUATION</span>
            <div className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold border ${stats.colorClass} w-fit mt-1`}>
              {stats.label}
            </div>
            <h3 className="text-lg font-bold text-zinc-800 mt-2">Evaluation: {stats.rating}</h3>
            <p className="text-zinc-500 text-xs leading-relaxed mt-1">{stats.desc}</p>
          </div>

          <div className="flex flex-col items-center justify-center relative">
            {/* SVG Circle indicator */}
            <svg className="w-36 h-36 transform -rotate-90">
              <circle
                cx="72"
                cy="72"
                r="60"
                stroke="#f4f4f5"
                strokeWidth="10"
                fill="transparent"
              />
              <motion.circle
                cx="72"
                cy="72"
                r="60"
                stroke="#6366f1"
                strokeWidth="12"
                fill="transparent"
                strokeDasharray={377} // 2 * PI * r = 2 * 3.14 * 60 = 377
                initial={{ strokeDashoffset: 377 }}
                animate={{ strokeDashoffset: 377 - (377 * finalScore) / 100 }}
                transition={{ duration: 1.2, ease: 'easeOut' }}
                strokeLinecap="round"
                className={stats.ringColor}
              />
            </svg>
            
            <div className="absolute text-center">
              <span className="text-3xl font-extrabold font-mono text-zinc-800 block leading-none">{finalScore}%</span>
              <span className="text-[9px] font-mono text-zinc-400 tracking-wider font-semibold uppercase mt-1 block">SCORE TARGET</span>
            </div>
          </div>
        </div>

        {/* 3. FINAL SUMMARY METRICS BREAKDOWN GRID */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
          
          <div className="bg-zinc-50/30 border border-zinc-100 rounded-xl p-4 text-center">
            <Calendar className="text-zinc-400 mx-auto mb-1.5" size={16} />
            <span className="text-[10px] text-zinc-400 block font-mono font-semibold">TOTAL DURATION</span>
            <span className="font-mono text-lg font-bold text-zinc-800">{observation.day} days</span>
          </div>

          <div className="bg-zinc-50/30 border border-zinc-100 rounded-xl p-4 text-center">
            <DollarSign className="text-emerald-500 mx-auto mb-1.5" size={16} />
            <span className="text-[10px] text-zinc-400 block font-mono font-semibold">REMAINING BUDGET</span>
            <span className="font-mono text-lg font-bold text-emerald-600">${observation.budget_remaining.toLocaleString()}</span>
          </div>

          <div className="bg-zinc-50/30 border border-zinc-100 rounded-xl p-4 text-center">
            <AlertTriangle className="text-rose-500 mx-auto mb-1.5" size={16} />
            <span className="text-[10px] text-zinc-400 block font-mono font-semibold">TOTAL INDEMNITIES</span>
            <span className="font-mono text-lg font-bold text-rose-600">${observation.total_penalties_so_far.toLocaleString()}</span>
          </div>

          <div className="bg-zinc-50/30 border border-zinc-100 rounded-xl p-4 text-center">
            <Building2 className="text-indigo-500 mx-auto mb-1.5" size={16} />
            <span className="text-[10px] text-zinc-400 block font-mono font-semibold">CAPACITY PRODUCED</span>
            <span className="font-mono text-lg font-bold text-zinc-800">{totalCapacity} units</span>
          </div>

        </div>

        {/* Detailed Order Fulfillment Sub-Bar */}
        <div className="bg-zinc-50/20 border border-zinc-100 rounded-xl p-5 text-left mb-10">
          <div className="flex items-center justify-between text-xs font-mono font-semibold text-zinc-500 mb-2">
            <span>CLIENT FULFILLMENT TARGET RATE:</span>
            <span className="text-zinc-800">{orderPct}% ({totalFulfilled} / {totalRequired} components)</span>
          </div>
          <div className="w-full bg-zinc-100 h-2.5 rounded-full overflow-hidden">
            <div 
              className="bg-indigo-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${orderPct}%` }}
            />
          </div>
        </div>

        {/* Retry/Go Home Action */}
        <div className="flex flex-col md:flex-row items-center justify-center gap-4">
          <button
            onClick={onRestart}
            id="results-replay-btn"
            className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl shadow-md font-semibold transition-all hover:shadow-xl transform active:scale-95 cursor-pointer leading-normal text-sm"
          >
            <RotateCcw size={16} />
            <span>Engage Alternate Mission</span>
          </button>
        </div>

      </div>
    </div>
  );
};
