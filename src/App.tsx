import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Observation, HistoryItem, ToastMessage } from './types';
import { getInitialSimulationState, stepSimulation } from './utils/simulation';
import { TaskSelection } from './components/TaskSelection';
import { MainDashboard } from './components/MainDashboard';
import { ResultsScreen } from './components/ResultsScreen';
import { NotificationToast } from './components/NotificationToast';

const API_BASE_URL = 'http://localhost:7860';

export default function App() {
  // Navigation Screens: 'task_selection' | 'dashboard' | 'results'
  const [screen, setScreen] = useState<'task_selection' | 'dashboard' | 'results'>('task_selection');
  
  // App States
  const [taskId, setTaskId] = useState<string | null>(null);
  const [seed, setSeed] = useState<number>(42);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [observation, setObservation] = useState<Observation | null>(null);
  const [isPending, setIsPending] = useState<boolean>(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [apiConnected, setApiConnected] = useState<boolean>(false);

  // Toast notifier helpers
  const addToast = (text: string, type: ToastMessage['type'] = 'info') => {
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 5);
    setToasts((prev) => [...prev, { id, text, type }]);
    
    // Automatically close toast after 4.5s
    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // On startup: Perform lightweight check to see if local FastAPI is responsive
  useEffect(() => {
    const probeAPI = async () => {
      try {
        // Since there is no explicit health endpoint, probe reset with a dummy model or do a simple low cost check
        // Or simple GET request. We can try resetting a mock task or just pinging the base url
        await axios.get(`${API_BASE_URL}/state?session_id=probe_session_health_check`, { timeout: 1500 });
        setApiConnected(true);
      } catch (err) {
        // If it got any response other than connection failure/network error, we are live
        if (axios.isAxiosError(err) && err.response) {
          // Received feedback, server is running
          setApiConnected(true);
        } else {
          setApiConnected(false);
          addToast('FastAPI server running at port 7860 is offline. Transitioned to high-fidelity Offline Sandbox.', 'info');
        }
      }
    };
    probeAPI();
  }, []);

  // 3-Seconds Auto-Refresh Policy
  useEffect(() => {
    if (screen !== 'dashboard' || !sessionId || !apiConnected) return;

    const interval = setInterval(async () => {
      try {
        // GET /state → ?session_id=xxx
        const res = await axios.get(`${API_BASE_URL}/state?session_id=${sessionId}`);
        
        if (res.data) {
          // Merge API metric results with local observation
          setObservation(prev => {
            if (!prev) return null;
            return {
              ...prev,
              day: res.data.day ?? prev.day,
              budget_remaining: res.data.budget_remaining ?? prev.budget_remaining,
              total_penalties_so_far: res.data.total_penalties ?? prev.total_penalties_so_far,
              done: res.data.done ?? prev.done,
              // Map cumulative reward or scores if provided
              score_so_far: res.data.cumulative_reward !== undefined 
                ? Math.min(100, Math.max(5, res.data.cumulative_reward)) 
                : prev.score_so_far
            };
          });

          if (res.data.done && !observation?.done) {
            addToast('Episode finalization triggered via server refresh!', 'warning');
            clearInterval(interval);
          }
        }
      } catch (err) {
        console.warn('Silent API state auto-poll completed with connection error. Retrying next cycle.', err);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [screen, sessionId, apiConnected, observation?.done]);

  // Command Refresh query manually
  const triggerManualRefresh = async () => {
    if (!sessionId) return;
    setIsPending(true);
    try {
      if (apiConnected) {
        const res = await axios.get(`${API_BASE_URL}/state?session_id=${sessionId}`);
        if (res.data) {
          setObservation(prev => {
            if (!prev) return null;
            return {
              ...prev,
              day: res.data.day ?? prev.day,
              budget_remaining: res.data.budget_remaining ?? prev.budget_remaining,
              total_penalties_so_far: res.data.total_penalties ?? prev.total_penalties_so_far,
              done: res.data.done ?? prev.done,
              score_so_far: res.data.cumulative_reward !== undefined 
                ? Math.min(100, Math.max(5, res.data.cumulative_reward)) 
                : prev.score_so_far
            };
          });
          addToast('Operational state refreshed successfully from FastAPI.', 'success');
        }
      } else {
        // Simulated Tick
        addToast('Query telemetry executed. Local simulation variables updated.', 'info');
      }
    } catch (err) {
      addToast('Sync failed: FastAPI server is currently unreachable.', 'error');
    } finally {
      setIsPending(false);
    }
  };

  // Launch / Reset Mission Handler
  const handleSelectTask = async (selectedTaskId: string, taskSeed: number) => {
    setIsPending(true);
    setTaskId(selectedTaskId);
    setSeed(taskSeed);
    setHistory([]);

    try {
      // POST /reset → {task: string, seed: number}
      const res = await axios.post(`${API_BASE_URL}/reset`, {
        task: selectedTaskId,
        seed: taskSeed
      }, { timeout: 3000 });

      if (res.data && res.data.session_id) {
        setSessionId(res.data.session_id);
        
        // Clean up or complete server-supplied observations
        const obs: Observation = res.data.observation || getInitialSimulationState(selectedTaskId, taskSeed);
        setObservation(obs);
        setApiConnected(true);
        addToast(`Successfully initialized mission session on FastAPI Server (Seed: ${taskSeed})`, 'success');
      } else {
        throw new Error('Invalid server reset response');
      }
    } catch (err) {
      // Graceful fallback to rich local simulator
      setApiConnected(false);
      setSessionId(`sim_session_${Date.now()}`);
      
      const localState = getInitialSimulationState(selectedTaskId, taskSeed);
      setObservation(localState);
      
      addToast('FastAPI server offline. Initialized Sandboxed RL Simulator locally.', 'warning');
    } finally {
      setIsPending(false);
      setScreen('dashboard');
    }
  };

  // Terminal Action Step executor
  const handleSubmitCommand = async (commandString: string) => {
    if (!observation || !sessionId) return;
    setIsPending(true);

    try {
      if (apiConnected) {
        // POST /step → {session_id: string, command: string}
        const res = await axios.post(`${API_BASE_URL}/step`, {
          session_id: sessionId,
          command: commandString
        });

        if (res.data) {
          const nextObs: Observation = res.data.observation;
          const reward = res.data.reward ?? 10;
          const done = res.data.done ?? nextObs.done;

          // append to performance stats log
          const historyRecord: HistoryItem = {
            day: nextObs.day,
            score: nextObs.score_so_far,
            reward,
            command: commandString,
            result: nextObs.last_action_result || 'Action completed successfully.'
          };
          setHistory((prev) => [...prev, historyRecord]);
          setObservation(nextObs);

          // Toast notification context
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
        }
      } else {
        // Process offline in local high fidelity simulator
        const { observation: nextObs, reward, done } = stepSimulation(observation, commandString);

        const historyRecord: HistoryItem = {
          day: nextObs.day,
          score: nextObs.score_so_far,
          reward,
          command: commandString,
          result: nextObs.last_action_result
        };

        setHistory((prev) => [...prev, historyRecord]);
        setObservation(nextObs);

        if (reward > 30) {
          addToast(`Optimal policy: Simulation rewarded +${reward}!`, 'success');
        } else if (reward < -15) {
          addToast(`Supply Chain alert: Reward constraint breached (${reward})`, 'error');
        } else if (reward < 0) {
          addToast(`Mitigation alert: Penalty applied ${reward}`, 'warning');
        } else {
          addToast(`Action processed successfully.`, 'info');
        }

        if (done) {
          // Delayed transition for visual polish
          setTimeout(() => {
            setScreen('results');
          }, 1500);
        }
      }
    } catch (err) {
      addToast('Failed to execute command: Axios network failure.', 'error');
    } finally {
      setIsPending(false);
    }
  };

  // Reset to Task Selection screen
  const handleRestart = () => {
    setTaskId(null);
    setSessionId(null);
    setObservation(null);
    setHistory([]);
    setScreen('task_selection');
  };

  return (
    <div id="application-container" className="min-h-screen bg-[#fafafa] flex flex-col font-sans select-none antialiased">
      
      {/* Dynamic Screen Routing */}
      <main className="flex-grow">
        {screen === 'task_selection' && (
          <TaskSelection 
            onSelectTask={handleSelectTask} 
            apiConnected={apiConnected}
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
            apiConnected={apiConnected}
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

      {/* Float Toasts Portal overlay */}
      <NotificationToast toasts={toasts} removeToast={removeToast} />
    </div>
  );
}
