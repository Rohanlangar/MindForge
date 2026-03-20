import { useState, useEffect, useRef } from 'react';

const ROOM_SERVER = import.meta.env.VITE_ROOM_SERVER || 'https://mindforge-rooms.onrender.com';

function generateCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getStatusFromScore(score) {
  if (score >= 70) return { label: 'Studying', color: 'var(--score-green)', emoji: '📚' };
  if (score >= 50) return { label: 'Break', color: 'var(--score-amber)', emoji: '☕' };
  return { label: 'Distracted', color: 'var(--score-red)', emoji: '😵' };
}

/* ─── Member Card ─── */
function MemberCard({ member, onReact }) {
  const status = getStatusFromScore(member.score);
  const [showReaction, setShowReaction] = useState(null);

  function handleReact(emoji) {
    onReact(member.id, emoji);
    setShowReaction(emoji);
    setTimeout(() => setShowReaction(null), 1500);
  }

  return (
    <div className="glass-card p-4 relative overflow-hidden transition-all duration-200 hover:scale-[1.02]">
      {/* Reaction animation */}
      {showReaction && (
        <div className="absolute inset-0 flex items-center justify-center text-4xl animate-score-enter pointer-events-none z-10">
          {showReaction}
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* Avatar */}
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold"
            style={{ background: 'var(--accent-purple-glow)', color: 'var(--accent-purple)' }}
          >
            {member.name?.[0]?.toUpperCase() || '?'}
          </div>
          <div>
            <span className="text-sm font-semibold block" style={{ color: 'var(--text-primary)' }}>
              {member.name}
            </span>
            <span className="text-xs flex items-center gap-1" style={{ color: status.color }}>
              {status.emoji} {status.label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Score */}
          <span className="text-xl font-black tabular-nums" style={{ color: status.color }}>
            {member.score}
          </span>
          {/* Reaction buttons */}
          <div className="flex gap-1">
            <button
              onClick={() => handleReact('👍')}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition-transform duration-200 hover:scale-110"
              style={{ background: 'rgba(255,255,255,0.05)' }}
            >
              👍
            </button>
            <button
              onClick={() => handleReact('🔥')}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition-transform duration-200 hover:scale-110"
              style={{ background: 'rgba(255,255,255,0.05)' }}
            >
              🔥
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Main Component ─── */
export default function FocusRoom() {
  const [roomCode, setRoomCode] = useState('');
  const [inputCode, setInputCode] = useState('');
  const [userName, setUserName] = useState('');
  const [inRoom, setInRoom] = useState(false);
  const [members, setMembers] = useState([]);
  const wsRef = useRef(null);

  // Demo members for offline preview
  const demoMembers = [
    { id: '1', name: 'Alice', score: 82 },
    { id: '2', name: 'Bob', score: 61 },
    { id: '3', name: 'Charlie', score: 45 },
  ];

  function createRoom() {
    if (!userName.trim()) return;
    const code = generateCode();
    setRoomCode(code);
    setInRoom(true);
    setMembers([{ id: 'self', name: userName, score: 75 }, ...demoMembers]);
  }

  function joinRoom() {
    if (!userName.trim() || !inputCode.trim()) return;
    setRoomCode(inputCode.toUpperCase());
    setInRoom(true);
    setMembers([{ id: 'self', name: userName, score: 75 }, ...demoMembers]);
  }

  function leaveRoom() {
    setInRoom(false);
    setRoomCode('');
    setMembers([]);
    if (wsRef.current) wsRef.current.close();
  }

  function handleReact(memberId, emoji) {
    console.log(`[FocusRoom] React ${emoji} to ${memberId}`);
  }

  if (!inRoom) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="max-w-md w-full space-y-6">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
              Focus Room
            </h2>
            <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
              Study together in real-time. No chat — just focus.
            </p>
          </div>

          {/* Name input */}
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Your Name
            </label>
            <input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="Enter your name..."
              className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-all duration-200 focus:ring-2"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--glass-border)',
                color: 'var(--text-primary)',
                '--tw-ring-color': 'var(--accent-purple)',
              }}
            />
          </div>

          {/* Create room */}
          <button
            onClick={createRoom}
            disabled={!userName.trim()}
            className="w-full py-3.5 rounded-xl text-sm font-semibold transition-all duration-200 hover:scale-[1.02] disabled:opacity-30 disabled:hover:scale-100"
            style={{ background: 'var(--gradient-purple)', color: 'white' }}
          >
            Create New Room
          </button>

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px" style={{ background: 'var(--glass-border)' }} />
            <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>or</span>
            <div className="flex-1 h-px" style={{ background: 'var(--glass-border)' }} />
          </div>

          {/* Join room */}
          <div className="flex gap-3">
            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="Room code..."
              className="flex-1 px-4 py-3 rounded-xl text-sm outline-none text-center tracking-widest font-mono uppercase transition-all duration-200 focus:ring-2"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--glass-border)',
                color: 'var(--text-primary)',
                '--tw-ring-color': 'var(--accent-purple)',
              }}
            />
            <button
              onClick={joinRoom}
              disabled={!userName.trim() || inputCode.length < 6}
              className="px-6 py-3 rounded-xl text-sm font-semibold transition-all duration-200 hover:scale-105 disabled:opacity-30 disabled:hover:scale-100"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--accent-purple)',
                color: 'var(--accent-purple)',
              }}
            >
              Join
            </button>
          </div>
        </div>
      </div>
    );
  }

  // In room view
  return (
    <div className="h-full overflow-y-auto pr-2 pb-6" style={{ scrollbarGutter: 'stable' }}>
      {/* Room header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            Focus Room
          </h2>
          <div className="flex items-center gap-2 mt-1">
            <span
              className="px-3 py-1 rounded-lg text-xs font-mono font-bold tracking-widest"
              style={{
                background: 'var(--accent-purple-glow)',
                color: 'var(--accent-purple)',
              }}
            >
              {roomCode}
            </span>
            <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
              {members.length} member{members.length !== 1 ? 's' : ''}
            </span>
          </div>
        </div>
        <button
          onClick={leaveRoom}
          className="px-4 py-2 rounded-xl text-xs font-semibold transition-all duration-200 hover:scale-105"
          style={{
            background: 'rgba(216, 90, 48, 0.1)',
            color: 'var(--score-red)',
            border: '1px solid rgba(216, 90, 48, 0.2)',
          }}
        >
          Leave Room
        </button>
      </div>

      {/* Members */}
      <div className="space-y-3">
        {members.map((m) => (
          <MemberCard key={m.id} member={m} onReact={handleReact} />
        ))}
      </div>
    </div>
  );
}
