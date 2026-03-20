import { useState, useEffect } from 'react';

const API = 'http://localhost:39871';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function getHeatColor(score) {
  if (score === null || score === undefined) return 'rgba(255,255,255,0.03)';
  if (score >= 80) return '#1D9E75';
  if (score >= 70) return '#2AAF7F';
  if (score >= 60) return '#4DB88A';
  if (score >= 50) return '#BA7517';
  if (score >= 40) return '#C4842E';
  if (score >= 30) return '#D85A30';
  if (score >= 20) return '#B8432A';
  return '#8B2D1F';
}

export default function Heatmap() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hoveredCell, setHoveredCell] = useState(null);

  useEffect(() => {
    fetch(`${API}/scores/heatmap`)
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch((err) => {
        console.error('[Heatmap] Fetch error:', err);
        setLoading(false);
      });
  }, []);

  // Build lookup map
  const scoreMap = {};
  data.forEach((d) => {
    scoreMap[`${d.day}-${d.hour}`] = d.avg_score;
  });

  return (
    <div className="glass-card p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Focus Heatmap
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
            Average focus score by day &amp; hour — last 7 days
          </p>
        </div>
        {/* Legend */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Low</span>
          {[20, 40, 60, 80].map((v) => (
            <div
              key={v}
              className="w-3 h-3 rounded-sm"
              style={{ background: getHeatColor(v) }}
            />
          ))}
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>High</span>
        </div>
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <span className="text-sm" style={{ color: 'var(--text-tertiary)' }}>Loading heatmap...</span>
        </div>
      ) : (
        <div className="flex-1 overflow-x-auto">
          <div className="flex gap-0.5" style={{ minWidth: 500 }}>
            {/* Hour labels */}
            <div className="flex flex-col gap-0.5 mr-1 pt-5">
              {HOURS.filter((h) => h % 3 === 0).map((h) => (
                <div
                  key={h}
                  className="text-[9px] text-right pr-1 flex items-center justify-end"
                  style={{
                    color: 'var(--text-tertiary)',
                    height: `${(3 * 100) / 24}%`,
                    minHeight: 12,
                  }}
                >
                  {h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`}
                </div>
              ))}
            </div>

            {/* Grid columns = days */}
            {DAYS.map((day, dayIdx) => (
              <div key={day} className="flex-1 flex flex-col gap-0.5">
                <span
                  className="text-[10px] text-center font-medium mb-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {day}
                </span>
                {HOURS.map((hour) => {
                  const key = `${dayIdx}-${hour}`;
                  const score = scoreMap[key];
                  const isHovered = hoveredCell === key;
                  return (
                    <div
                      key={key}
                      className="rounded-sm transition-all duration-200 cursor-pointer relative"
                      style={{
                        background: getHeatColor(score),
                        aspectRatio: '1',
                        opacity: isHovered ? 1 : 0.85,
                        transform: isHovered ? 'scale(1.2)' : 'scale(1)',
                        zIndex: isHovered ? 10 : 1,
                      }}
                      onMouseEnter={() => setHoveredCell(key)}
                      onMouseLeave={() => setHoveredCell(null)}
                    >
                      {isHovered && score !== undefined && (
                        <div
                          className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 rounded text-[10px] font-medium whitespace-nowrap z-20"
                          style={{
                            background: 'var(--bg-card)',
                            border: '1px solid var(--glass-border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {score}%
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
