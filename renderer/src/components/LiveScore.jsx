import { useState, useEffect, useRef } from 'react';

const API = 'http://localhost:39871';
const WS_URL = 'ws://localhost:39871';

export default function LiveScore() {
  const [score, setScore] = useState(null);
  const [prevScore, setPrevScore] = useState(null);
  const [label, setLabel] = useState('No session');
  const [connected, setConnected] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionGoal, setSessionGoal] = useState('');
  const [sessionInfo, setSessionInfo] = useState(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [showGoalInput, setShowGoalInput] = useState(false);
  const wsRef = useRef(null);
  const reconnectRef = useRef(null);
  const timerRef = useRef(null);

  // ─── WebSocket connection ───
  useEffect(() => {
    function connect() {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === 'score') {
            setPrevScore(score);
            setScore(data.score);
            setLabel(data.label || getLabel(data.score));
          }

          if (data.type === 'session_status') {
            setSessionActive(data.active);
            if (data.active) {
              setSessionInfo(data);
            }
          }

          if (data.type === 'session_started') {
            setSessionActive(true);
            setSessionInfo(data);
            setScore(null);
            setLabel('Starting...');
          }

          if (data.type === 'session_ended') {
            setSessionActive(false);
            setSessionInfo(null);
            setScore(null);
            setLabel('Session ended');
            setElapsedTime(0);
          }
        } catch (e) {
          console.error('[LiveScore] Parse error:', e);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        reconnectRef.current = setTimeout(connect, 3000);
      };

      ws.onerror = () => ws.close();
    }

    connect();
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
    };
  }, []);

  // ─── Session timer ───
  useEffect(() => {
    if (sessionActive && sessionInfo?.startTime) {
      timerRef.current = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - sessionInfo.startTime) / 1000));
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setElapsedTime(0);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessionActive, sessionInfo]);

  // ─── Session controls ───
  async function handleStartSession() {
    const goal = sessionGoal.trim() || 'Focus Session';
    try {
      const res = await fetch(`${API}/session/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal }),
      });
      const data = await res.json();
      if (data.ok) {
        setSessionActive(true);
        setSessionInfo(data.session);
        setShowGoalInput(false);
        setSessionGoal('');
      }
    } catch (err) {
      console.error('[LiveScore] Start session error:', err);
    }
  }

  async function handleEndSession() {
    try {
      const res = await fetch(`${API}/session/end`, { method: 'POST' });
      const data = await res.json();
      if (data.ok) {
        setSessionActive(false);
        setSessionInfo(null);
        setScore(null);
      }
    } catch (err) {
      console.error('[LiveScore] End session error:', err);
    }
  }

  // ─── Helpers ───
  function getLabel(s) {
    if (s >= 70) return 'Deep work';
    if (s >= 50) return 'Moderate';
    return 'Distracted';
  }

  function getColor(s) {
    if (s === null) return 'var(--text-secondary)';
    if (s >= 70) return 'var(--score-green)';
    if (s >= 50) return 'var(--score-amber)';
    return 'var(--score-red)';
  }

  function getGlow(s) {
    if (s === null) return 'none';
    if (s >= 70) return 'var(--score-green-glow)';
    if (s >= 50) return 'var(--score-amber-glow)';
    return 'var(--score-red-glow)';
  }

  function formatTime(totalSec) {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  const trend = score !== null && prevScore !== null ? score - prevScore : 0;
  const color = getColor(score);
  const glowColor = getGlow(score);
  const displayScore = score !== null ? score : '--';

  return (
    <div className="glass-card p-6 h-full flex flex-col items-center justify-center relative overflow-hidden">
      {/* Background glow */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none transition-all duration-1000"
        style={{
          background: sessionActive
            ? `radial-gradient(circle at 50% 40%, ${glowColor} 0%, transparent 70%)`
            : 'none',
        }}
      />

      {/* Connection indicator */}
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <div
          className="w-2 h-2 rounded-full"
          style={{
            background: connected ? 'var(--score-green)' : 'var(--score-red)',
            animation: 'pulse-glow 2s ease-in-out infinite',
          }}
        />
        <span className="text-[10px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
          {connected ? 'Live' : 'Offline'}
        </span>
      </div>

      {/* ═══ NO SESSION — Show start button ═══ */}
      {!sessionActive && (
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-2"
            style={{ background: 'var(--accent-purple-glow)' }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent-purple)" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><polygon points="10 8 16 12 10 16 10 8" fill="var(--accent-purple)" />
            </svg>
          </div>

          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Ready to focus?
          </span>

          {showGoalInput ? (
            <div className="flex flex-col items-center gap-2 w-full">
              <input
                type="text"
                value={sessionGoal}
                onChange={(e) => setSessionGoal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleStartSession()}
                placeholder="What are you working on?"
                autoFocus
                className="w-full px-3 py-2 rounded-xl text-xs text-center outline-none"
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                onClick={handleStartSession}
                className="px-6 py-2.5 rounded-xl text-sm font-bold transition-transform duration-200 hover:scale-105"
                style={{ background: 'var(--gradient-purple)', color: 'white' }}
              >
                Start Session
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowGoalInput(true)}
              className="px-6 py-2.5 rounded-xl text-sm font-bold transition-transform duration-200 hover:scale-105"
              style={{ background: 'var(--gradient-purple)', color: 'white' }}
            >
              Start Focus Session
            </button>
          )}
        </div>
      )}

      {/* ═══ ACTIVE SESSION — Show live score ═══ */}
      {sessionActive && (
        <>
          {/* Session timer */}
          <div className="flex items-center gap-2 mb-2">
            <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--score-red)' }} />
            <span className="text-xs font-mono font-bold tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {formatTime(elapsedTime)}
            </span>
            {sessionInfo?.goal && (
              <span className="text-xs px-2 py-0.5 rounded-md" style={{ background: 'var(--accent-purple-glow)', color: 'var(--accent-purple)' }}>
                {sessionInfo.goal}
              </span>
            )}
          </div>

          {/* Focus Score label */}
          <span className="text-xs font-semibold tracking-widest uppercase mb-2" style={{ color: 'var(--text-tertiary)' }}>
            Focus Score
          </span>

          {/* Score number */}
          <div className="relative animate-score-enter">
            <span className="text-7xl font-black tabular-nums transition-colors duration-500" style={{ color, lineHeight: 1 }}>
              {displayScore}
            </span>
          </div>

          {/* Label + trend */}
          <div className="flex items-center gap-2 mt-3">
            <span className="text-sm font-semibold px-3 py-1 rounded-full transition-colors duration-500"
              style={{ background: `${color}20`, color }}>
              {score !== null ? label : 'Analyzing...'}
            </span>
            {trend !== 0 && (
              <span className="flex items-center gap-0.5 text-xs font-medium" style={{ color }}>
                {trend > 0 ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="18 15 12 9 6 15" />
                  </svg>
                ) : (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                )}
                {Math.abs(trend)}
              </span>
            )}
          </div>

          {/* End session button */}
          <button
            onClick={handleEndSession}
            className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold transition-all duration-200 hover:scale-105"
            style={{
              background: 'rgba(216, 90, 48, 0.1)',
              color: 'var(--score-red)',
              border: '1px solid rgba(216, 90, 48, 0.2)',
            }}
          >
            End Session
          </button>

          {/* Circular progress ring */}
          <svg className="absolute opacity-10" width="200" height="200" viewBox="0 0 200 200"
            style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
            <circle cx="100" cy="100" r="90" fill="none" stroke={color} strokeWidth="2"
              strokeDasharray={`${(score || 0) * 5.65} 565`} strokeLinecap="round"
              transform="rotate(-90 100 100)" className="transition-all duration-1000" />
          </svg>
        </>
      )}
    </div>
  );
}
