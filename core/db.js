const { createClient } = require('@supabase/supabase-js');

let supabase = null;

/**
 * Initialize Supabase client
 */
function initDB() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key || url === 'your_supabase_url_here') {
    console.error('[DB] Missing SUPABASE_URL or SUPABASE_ANON_KEY in .env');
    return false;
  }

  supabase = createClient(url, key);
  console.log('[DB] Supabase client initialized');
  return true;
}

/**
 * Get the Supabase client instance
 */
function getDB() {
  return supabase;
}

/**
 * Insert a tracking event
 */
async function insertEvent(source, appName, url, category, isIdle = false) {
  const { error } = await supabase.from('events').insert({
    timestamp: Date.now(),
    source,
    app: appName,
    url: url || null,
    category: category || 'neutral',
    is_idle: isIdle,
  });
  if (error) console.error('[DB] insertEvent error:', error.message);
}

/**
 * Get events from last N seconds
 */
async function getRecentEvents(seconds = 30) {
  const since = Date.now() - seconds * 1000;
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .gte('timestamp', since)
    .order('timestamp', { ascending: true });

  if (error) {
    console.error('[DB] getRecentEvents error:', error.message);
    return [];
  }
  return data || [];
}

/**
 * Insert a computed focus score
 */
async function insertScore(score) {
  const { error } = await supabase.from('scores').insert({
    timestamp: Date.now(),
    score,
  });
  if (error) console.error('[DB] insertScore error:', error.message);
}

/**
 * Get heatmap data: avg focus score grouped by day-of-week and hour
 * Since Supabase doesn't support complex aggregation easily,
 * we pull raw scores and aggregate in JS
 */
async function getHeatmapData() {
  // Get scores from last 7 days
  const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const { data, error } = await supabase
    .from('scores')
    .select('timestamp, score')
    .gte('timestamp', since)
    .order('timestamp', { ascending: true });

  if (error) {
    console.error('[DB] getHeatmapData error:', error.message);
    return [];
  }

  // Group by day-of-week (0=Sun..6=Sat) and hour (0-23)
  const buckets = {};
  (data || []).forEach((row) => {
    const d = new Date(row.timestamp);
    const day = d.getDay(); // 0=Sun
    const hour = d.getHours();
    const key = `${day}-${hour}`;
    if (!buckets[key]) buckets[key] = { day, hour, scores: [] };
    buckets[key].scores.push(row.score);
  });

  return Object.values(buckets).map((b) => ({
    day: b.day,
    hour: b.hour,
    avg_score: Math.round(b.scores.reduce((a, c) => a + c, 0) / b.scores.length),
  }));
}

/**
 * Get deep work ramp data
 */
async function getDeepWorkRamp() {
  const today = new Date().toISOString().slice(0, 10);

  // Get today's ramp
  const { data: todayRamp } = await supabase
    .from('ramp')
    .select('*')
    .eq('date', today)
    .single();

  // Get last 7 days history
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data: history } = await supabase
    .from('ramp')
    .select('*')
    .gte('date', weekAgo)
    .order('date', { ascending: true });

  return {
    current_target: todayRamp?.target_minutes || 20,
    today_best: todayRamp?.achieved || 0,
    history: history || [],
  };
}

/**
 * Get focus debt in minutes
 */
async function getFocusDebt() {
  // Debt = sum of interrupted session minutes from yesterday
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const startOfYesterday = new Date(yesterday).getTime();
  const endOfYesterday = startOfYesterday + 24 * 60 * 60 * 1000;

  const { data } = await supabase
    .from('sessions')
    .select('deep_work_minutes, avg_score')
    .gte('start_time', startOfYesterday)
    .lt('start_time', endOfYesterday);

  let debtMinutes = 0;
  (data || []).forEach((s) => {
    if (s.avg_score < 50) {
      debtMinutes += Math.max(0, 30 - (s.deep_work_minutes || 0));
    }
  });

  return { debt_minutes: debtMinutes };
}

/**
 * Get daily habits for a specific date
 */
async function getDailyHabits(date) {
  const { data, error } = await supabase
    .from('daily_habits')
    .select('*')
    .eq('date', date)
    .single();

  if (error && error.code !== 'PGRST116') {
    console.error('[DB] getDailyHabits error:', error.message);
  }

  return data || {
    date,
    read_done: false,
    meditation_done: false,
    session_done: false,
    streak_count: 0,
  };
}

/**
 * Update a habit completion status
 */
async function updateHabit(date, habit, done) {
  const columnMap = {
    read: 'read_done',
    meditation: 'meditation_done',
    session: 'session_done',
  };
  const column = columnMap[habit];
  if (!column) return;

  // Upsert: insert if not exists, update if exists
  const existing = await getDailyHabits(date);
  const updateData = { ...existing, date, [column]: done };

  const { error } = await supabase
    .from('daily_habits')
    .upsert(updateData, { onConflict: 'date' });

  if (error) console.error('[DB] updateHabit error:', error.message);

  // Update streak
  await updateStreak(date);
}

/**
 * Calculate and update streak count
 */
async function updateStreak(date) {
  let streak = 0;
  let checkDate = new Date(date);

  while (true) {
    const dateStr = checkDate.toISOString().slice(0, 10);
    const { data } = await supabase
      .from('daily_habits')
      .select('read_done, meditation_done, session_done')
      .eq('date', dateStr)
      .single();

    if (data && data.read_done && data.meditation_done && data.session_done) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  await supabase
    .from('daily_habits')
    .update({ streak_count: streak })
    .eq('date', date);
}

/**
 * Get analytics data for a given range (week or month)
 */
async function getAnalyticsData(range = 'week') {
  const days = range === 'month' ? 30 : 7;
  const since = Date.now() - days * 24 * 60 * 60 * 1000;

  // Get sessions
  const { data: sessions } = await supabase
    .from('sessions')
    .select('*')
    .gte('start_time', since)
    .order('start_time', { ascending: true });

  // Get scores
  const { data: scores } = await supabase
    .from('scores')
    .select('timestamp, score')
    .gte('timestamp', since)
    .order('timestamp', { ascending: true });

  // Get streaks
  const { data: habits } = await supabase
    .from('daily_habits')
    .select('*')
    .order('date', { ascending: false })
    .limit(days);

  // Aggregate daily stats
  const dailyMap = {};
  (sessions || []).forEach((s) => {
    const day = new Date(s.start_time).toISOString().slice(0, 10);
    if (!dailyMap[day]) dailyMap[day] = { deepWork: 0, sessions: 0, totalScore: 0, scoreCount: 0 };
    dailyMap[day].deepWork += s.deep_work_minutes || 0;
    dailyMap[day].sessions += 1;
    if (s.avg_score) {
      dailyMap[day].totalScore += s.avg_score;
      dailyMap[day].scoreCount += 1;
    }
  });

  const dailyStats = Object.entries(dailyMap).map(([date, d]) => ({
    date,
    deepWork: d.deepWork,
    sessions: d.sessions,
    avgScore: d.scoreCount > 0 ? Math.round(d.totalScore / d.scoreCount) : 0,
  }));

  // Hourly productivity (from scores)
  const hourlyMap = {};
  (scores || []).forEach((s) => {
    const hour = new Date(s.timestamp).getHours();
    if (!hourlyMap[hour]) hourlyMap[hour] = { total: 0, count: 0 };
    hourlyMap[hour].total += s.score;
    hourlyMap[hour].count += 1;
  });

  const bestHours = Object.entries(hourlyMap)
    .map(([hour, d]) => ({ hour: parseInt(hour), avgScore: Math.round(d.total / d.count) }))
    .sort((a, b) => b.avgScore - a.avgScore);

  // Overall stats
  const totalDeepWork = (sessions || []).reduce((sum, s) => sum + (s.deep_work_minutes || 0), 0);
  const allScores = (sessions || []).filter(s => s.avg_score).map(s => s.avg_score);
  const avgScore = allScores.length > 0 ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : 0;
  const currentStreak = habits && habits.length > 0 ? (habits[0].streak_count || 0) : 0;

  // Best day
  let bestDay = null;
  dailyStats.forEach(d => {
    if (!bestDay || d.deepWork > bestDay.deepWork) bestDay = d;
  });

  return {
    dailyStats,
    bestHours,
    totalDeepWork,
    avgScore,
    totalSessions: (sessions || []).length,
    currentStreak,
    bestDay: bestDay ? bestDay.date : null,
  };
}

/**
 * Get today's summary
 */
async function getTodaySummary() {
  const today = new Date().toISOString().slice(0, 10);
  const startOfDay = new Date(today).getTime();
  const endOfDay = startOfDay + 24 * 60 * 60 * 1000;

  // Today's sessions
  const { data: sessions } = await supabase
    .from('sessions')
    .select('*')
    .gte('start_time', startOfDay)
    .lt('start_time', endOfDay);

  // Today's habits
  const habits = await getDailyHabits(today);

  const totalSessions = (sessions || []).length;
  const totalDeepWork = (sessions || []).reduce((sum, s) => sum + (s.deep_work_minutes || 0), 0);
  const allScores = (sessions || []).filter(s => s.avg_score).map(s => s.avg_score);
  const avgScore = allScores.length > 0 ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : 0;

  const habitsCompleted = [habits.read_done, habits.meditation_done, habits.session_done].filter(Boolean).length;

  return {
    totalSessions,
    totalDeepWork,
    avgScore,
    habitsCompleted,
    habitsTotal: 3,
    streak: habits.streak_count || 0,
  };
}

module.exports = {
  initDB,
  getDB,
  insertEvent,
  getRecentEvents,
  insertScore,
  getHeatmapData,
  getDeepWorkRamp,
  getFocusDebt,
  getDailyHabits,
  updateHabit,
  getAnalyticsData,
  getTodaySummary,
};
