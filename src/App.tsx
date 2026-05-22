import React, { useState } from 'react';
import { Observation, HistoryItem, ToastMessage } from './types';
import { TaskSelection } from './components/TaskSelection';
import { MainDashboard } from './components/MainDashboard';
import { ResultsScreen } from './components/ResultsScreen';
import { NotificationToast } from './components/NotificationToast';

const ENV_URL = 'https://jasnoor02-supply-chain-disruption-env.hf.space';

// Backend returns score_so_far as 0–1; all UI components expect 0–100.
const normalizeObservation = (obs: Observation): Observation => ({
  ...obs,
  score_so_far: obs.score_so_far <= 1.0
    ? Math.round(obs.score_so_far * 1000) / 10   // e.g. 0.6435 → 64.4
    : obs.score_so_far,
});

export default function App() {
  const [screen, setScreen] = useState<'task_selection' | 'dashboard' | 'results'>('task_selection');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [observation, setObservation] = useState<Observation | null>(null);
  const [isPending, setIsPending] = useState<boolean>(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = (text: string, type: ToastMessage['type'] = 'info') => {
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 5);
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => removeToast(id), 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const triggerManualRefresh = async () => {
    if (!sessionId) return;
    setIsPending(true);
    try {
      const res = await fetch(`${ENV_URL}/state?session_id=${sessionId}`);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json();
      if (data.observation) {
        setObservation(normalizeObservation(data.observation));
      } else {
        setObservation(prev => {
          if (!prev) return null;
          return {
            ...prev,
            day: data.day ?? prev.day,
            budget_remaining: data.budget_remaining ?? prev.budget_remaining,
            total_penalties_so_far: data.total_penalties ?? prev.total_penalties_so_far,
            done: data.done ?? prev.done,
            score_so_far: data.cumulative_reward !== undefined
              ? Math.min(100, Math.max(5, data.cumulative_reward))
              : prev.score_so_far
          };
        });
      }
      addToast('State refreshed from environment.', 'success');
    } catch (err) {
      addToast(`Refresh failed: ${err instanceof Error ? err.message : 'Network error'}`, 'error');
    } finally {
      setIsPending(false);
    }
  };

  const handleSelectTask = async (selectedTaskId: string, taskSeed: number) => {
    setIsPending(true);
    setHistory([]);

    try {
      const resetPayload = { task: selectedTaskId, seed: taskSeed };
      console.log('[ENV /reset] POST', `${ENV_URL}/reset`, 'payload:', resetPayload);
      const res = await fetch(`${ENV_URL}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resetPayload)
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.error('[ENV /reset] error', res.status, errText);
        throw new Error(`Reset failed with status ${res.status}${errText ? ` — ${errText}` : ''}`);
      }
      const data = await res.json();
      console.log('[ENV /reset] response session_id:', data.session_id, 'done:', data.done);
      if (!data.session_id) throw new Error('No session_id in reset response');

      setSessionId(data.session_id);
      setObservation(normalizeObservation(data.observation));
      addToast(`Mission initialized (Seed: ${taskSeed})`, 'success');
      setScreen('dashboard');
    } catch (err) {
      addToast(`Failed to start mission: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    } finally {
      setIsPending(false);
    }
  };

  const handleSubmitCommand = async (commandString: string) => {
    if (!observation || !sessionId) return;
    setIsPending(true);

    try {
      const stepPayload = { session_id: sessionId, command: commandString };
      console.log('[ENV /step] POST', `${ENV_URL}/step`, 'payload:', stepPayload);
      const res = await fetch(`${ENV_URL}/step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stepPayload)
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.error('[ENV /step] error', res.status, errText);
        throw new Error(`Step failed with status ${res.status}${errText ? ` — ${errText}` : ''}`);
      }
      const data = await res.json();
      console.log('[ENV /step] response reward:', data.reward, 'done:', data.done);

      const nextObs: Observation = normalizeObservation(data.observation);
      const reward: number = data.reward ?? 0;
      const done: boolean = data.done ?? nextObs.done;

      const historyRecord: HistoryItem = {
        day: nextObs.day,
        score: nextObs.score_so_far,
        reward,
        command: commandString,
        result: nextObs.last_action_result || 'Action completed.'
      };
      setHistory((prev) => [...prev, historyRecord]);
      setObservation(nextObs);

      if (reward > 30) {
        addToast(`Optimal policy: Action rewarded +${reward}!`, 'success');
      } else if (reward < 0) {
        addToast(`Operational friction: Reward penalty ${reward}`, 'warning');
      } else {
        addToast(`Action processed. Reward: ${reward}`, 'info');
      }

      if (done) {
        setScreen('results');
      }
    } catch (err) {
      addToast(`Command failed: ${err instanceof Error ? err.message : 'Network error'}`, 'error');
    } finally {
      setIsPending(false);
    }
  };

  const handleRestart = () => {
    setSessionId(null);
    setObservation(null);
    setHistory([]);
    setScreen('task_selection');
  };

  return (
    <div id="application-container" className="min-h-screen bg-[#fafafa] flex flex-col font-sans select-none antialiased">
      <main className="flex-grow">
        {screen === 'task_selection' && (
          <TaskSelection
            onSelectTask={handleSelectTask}
            apiConnected={true}
          />
        )}

        {screen === 'dashboard' && observation && (
          <MainDashboard
            observation={observation}
            onSubmitCommand={handleSubmitCommand}
            onReset={handleRestart}
            onFinishGame={() => setScreen('results')}
            isPending={isPending}
            history={history}
            addToast={addToast}
            apiConnected={true}
            manualRefresh={triggerManualRefresh}
          />
        )}

        {screen === 'results' && observation && (
          <ResultsScreen
            observation={observation}
            onRestart={handleRestart}
            addToast={addToast}
          />
        )}
      </main>

      <NotificationToast toasts={toasts} removeToast={removeToast} />
    </div>
  );
}
