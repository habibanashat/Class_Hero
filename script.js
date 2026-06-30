/* =====================================================
   CLASS HERO — script.js
   Full game logic, leaderboard, spin wheel, timer,
   achievements, sound, local storage, confetti
   ===================================================== */

'use strict';

// ── STATE ──────────────────────────────────────────
let session = {
  id: null,
  name: '',
  subject: '',
  students: [],    // { id, name, avatar, points, level, achievements }
  startedAt: null,
};

let timerInterval = null;
let timerRemaining = 0;
let timerTotal = 30;
let isSpinning = false;
let spinAnimFrame = null;
let currentLbFilter = 'all';
let audioCtx = null;

// Palette for student cards
const CARD_COLORS = [
  '#7C5CFC','#FF6B9D','#00C9A7','#FFB347','#4ECDC4',
  '#45B7D1','#96CEB4','#FFEAA7','#DDA0DD','#98D8C8'
];

// Avatar options — 3 boy, 3 girl
const AVATARS = {
  boy:  ['👦','🧒','🧑','👷','👨‍🦱','👨‍💼','⛹️‍♀️'],
  girl: ['👧','👩‍🎓','🧕','👩','👩‍💼','👩‍🦳','👸'],
};

// Achievement definitions
const ACHIEVEMENTS = [
  { id: 'first_correct',  icon: '⭐', label: 'First Correct Answer', condition: s => s._correctCount >= 1 },
  { id: 'five_correct',   icon: '🔥', label: '5 Correct Answers',    condition: s => s._correctCount >= 5 },
  { id: 'genius',         icon: '🧠', label: 'Genius',               condition: s => s.points >= 200 },
  { id: 'helpful',        icon: '🤝', label: 'Helpful Friend',       condition: s => s._helpCount >= 1 },
  { id: 'classroom_star', icon: '🏆', label: 'Classroom Star',       condition: s => s.level >= 5 },
];

// ── SCREEN NAVIGATION ──────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.style.display = 'none';
  });
  const target = document.getElementById(id);
  target.style.display = 'block';
  setTimeout(() => target.classList.add('active'), 10);
}

// ── DARK MODE ──────────────────────────────────────
document.getElementById('darkToggle').addEventListener('click', () => {
  document.body.classList.toggle('dark');
  document.getElementById('darkToggle').textContent =
    document.body.classList.contains('dark') ? '☀️' : '🌙';
  localStorage.setItem('classhero_dark', document.body.classList.contains('dark'));
});

(function initDark() {
  if (localStorage.getItem('classhero_dark') === 'true') {
    document.body.classList.add('dark');
    document.getElementById('darkToggle').textContent = '☀️';
  }
})();

// Init avatar grid on load
window.addEventListener('DOMContentLoaded', () => renderAvatarGrid());

// ── AUDIO CONTEXT ──────────────────────────────────
function getAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playTone(freq, type, duration, volume = 0.3) {
  try {
    const ctx = getAudio();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.start(); osc.stop(ctx.currentTime + duration);
  } catch(e) {}
}

function playSound(name) {
  switch(name) {
    case 'correct':   playTone(660, 'sine', 0.3, 0.4); setTimeout(() => playTone(880, 'sine', 0.25, 0.3), 150); break;
    case 'wrong':     playTone(220, 'sawtooth', 0.4, 0.3); break;
    case 'levelup':   [523,659,784,1047].forEach((f,i) => setTimeout(() => playTone(f,'sine',0.35,0.35), i*100)); break;
    case 'winner':    [523,659,784,1047,1319].forEach((f,i) => setTimeout(() => playTone(f,'sine',0.4,0.4), i*120)); break;
    case 'spin':      playTone(440, 'triangle', 0.15, 0.15); break;
    case 'timer_end': playTone(880,'square',0.2,0.5); setTimeout(()=>playTone(660,'square',0.3,0.5),250); break;
  }
}

// ── AVATAR PICKER ───────────────────────────────────
let currentAvatarTab = 'boy';

function renderAvatarGrid() {
  const grid = document.getElementById('avatarGrid');
  if (!grid) return;
  grid.innerHTML = '';
  AVATARS[currentAvatarTab].forEach(emoji => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'avatar-pick-btn';
    btn.textContent = emoji;
    btn.title = emoji;
    btn.onclick = () => selectAvatar(emoji, btn);
    grid.appendChild(btn);
  });
  // auto-select first
  const first = grid.querySelector('.avatar-pick-btn');
  if (first) selectAvatar(AVATARS[currentAvatarTab][0], first);
}

function selectAvatar(emoji, btn) {
  document.querySelectorAll('.avatar-pick-btn').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
  document.getElementById('selectedAvatar').value = emoji;
}

function switchAvatarTab(type, tabBtn) {
  currentAvatarTab = type;
  document.querySelectorAll('.avatar-tab').forEach(b => b.classList.remove('active'));
  tabBtn.classList.add('active');
  renderAvatarGrid();
}

// ── SETUP — ADD STUDENT ────────────────────────────
function addStudent() {
  const nameEl = document.getElementById('newStudentName');
  const name = nameEl.value.trim();
  if (!name) { nameEl.focus(); shake(nameEl); return; }

  const avatar = document.getElementById('selectedAvatar').value || '👦';
  const color = CARD_COLORS[session.students.length % CARD_COLORS.length];

  const student = {
    id: Date.now() + Math.random(),
    name, avatar, color,
    points: 0, level: 1,
    achievements: [],
    _correctCount: 0,
    _helpCount: 0,
  };

  session.students.push(student);
  nameEl.value = '';
  nameEl.focus();
  renderSetupStudents();
}

function removeSetupStudent(id) {
  session.students = session.students.filter(s => s.id !== id);
  renderSetupStudents();
}

function renderSetupStudents() {
  const el = document.getElementById('studentList');
  el.innerHTML = '';
  session.students.forEach(s => {
    const div = document.createElement('div');
    div.className = 'mini-student-card';
    div.innerHTML = `
      <button class="mini-remove" onclick="removeSetupStudent(${s.id})" title="Remove">✕</button>
      <span class="mini-avatar">${s.avatar}</span>
      <div class="mini-name">${escHtml(s.name)}</div>
    `;
    el.appendChild(div);
  });
}

// Allow Enter key in student name input
document.getElementById('newStudentName').addEventListener('keydown', e => {
  if (e.key === 'Enter') addStudent();
});

// ── START GAME ──────────────────────────────────────
function startGame() {
  const name = document.getElementById('sessionName').value.trim();
  const subject = document.getElementById('sessionSubject').value.trim();
  if (!name) { shake(document.getElementById('sessionName')); return; }
  if (session.students.length < 1) { alert('Add at least one student!'); return; }

  session.name = name;
  session.subject = subject;
  session.id = Date.now();
  session.startedAt = new Date().toISOString();

  document.getElementById('gameSessionName').textContent = name;
  document.getElementById('gameSubject').textContent = subject || 'Session';

  renderGameCards();
  showScreen('screen-game');
}

// ── GAME CARDS ──────────────────────────────────────
function renderGameCards() {
  const grid = document.getElementById('studentCards');
  grid.innerHTML = '';
  [...session.students]
    .sort((a, b) => b.points - a.points)
    .forEach(s => {
      grid.appendChild(buildStudentCard(s));
    });
}

function buildStudentCard(s) {
  const card = document.createElement('div');
  card.className = 'student-card';
  card.id = `card-${s.id}`;
  card.style.setProperty('--card-color', s.color);

  const progress = ((s.points % 50) / 50) * 100;
  const badges = s.achievements.map(a => {
    const def = ACHIEVEMENTS.find(x => x.id === a);
    return def ? `<span class="badge" title="${def.label}">${def.icon}</span>` : '';
  }).join('');

  card.innerHTML = `
    <div class="student-card-top">
      <div class="student-avatar">${s.avatar}</div>
      <div class="student-info">
        <div class="student-name">${escHtml(s.name)}</div>
        <div class="student-level">Level ${s.level} · ${s.points} pts</div>
      </div>
      <div class="student-points" id="pts-${s.id}">${s.points}</div>
    </div>
    <div class="progress-wrap">
      <div class="progress-bar" id="bar-${s.id}" style="width:${progress}%"></div>
    </div>
    <div class="achievement-badges" id="badges-${s.id}">${badges}</div>
    <div class="action-btns">
      <button class="action-btn ab-pos" onclick="updatePoints(${s.id}, 10, 'correct')">✅ +10 Correct</button>
      <button class="action-btn ab-pos" onclick="updatePoints(${s.id}, 5, 'good')">👍 +5 Good Try</button>
      <button class="action-btn ab-pos" onclick="updatePoints(${s.id}, 2, 'part')">🙋 +2 Participate</button>
      <button class="action-btn ab-pos" onclick="updatePoints(${s.id}, 3, 'help')">🤝 +3 Helped</button>
      <button class="action-btn ab-neg" onclick="updatePoints(${s.id}, -5, 'phone')">📱 -5 Phone</button>
      <button class="action-btn ab-neg" onclick="updatePoints(${s.id}, -3, 'talk')">🗣 -3 Talking</button>
      <button class="action-btn ab-neg" onclick="updatePoints(${s.id}, -10, 'bad')">😈 -10 Bad</button>
    </div>
  `;
  return card;
}

// ── UPDATE POINTS ───────────────────────────────────
function updatePoints(id, delta, action) {
  const s = session.students.find(x => x.id === id);
  if (!s) return;

  const prevLevel = s.level;
  s.points = Math.max(0, s.points + delta);
  s.level = Math.max(1, Math.floor(s.points / 50) + 1);

  // Track action-specific counters
  if (action === 'correct') s._correctCount = (s._correctCount || 0) + 1;
  if (action === 'help')    s._helpCount    = (s._helpCount    || 0) + 1;

  // Animate points element
  const ptsEl = document.getElementById(`pts-${id}`);
  if (ptsEl) {
    ptsEl.textContent = s.points;
    ptsEl.classList.remove('bump');
    void ptsEl.offsetWidth;
    ptsEl.classList.add('bump');
  }

  // Update progress bar
  const barEl = document.getElementById(`bar-${id}`);
  if (barEl) barEl.style.width = `${((s.points % 50) / 50) * 100}%`;

  // Update level text
  const card = document.getElementById(`card-${id}`);
  if (card) {
    const lvlEl = card.querySelector('.student-level');
    if (lvlEl) lvlEl.textContent = `Level ${s.level} · ${s.points} pts`;
  }

  // Floating delta
  showDelta(id, delta);

  // Sound
  if (delta > 0) playSound('correct');
  else           playSound('wrong');

  // Level up?
  if (s.level > prevLevel) {
    triggerLevelUp(s);
  }

  // Check achievements
  checkAchievements(s);

  // Auto-sort & re-render leaderboard
  if (!document.getElementById('leaderboardPanel').classList.contains('hidden')) {
    renderLeaderboard();
  }

  // Auto-save
  autoSave();
}

function showDelta(id, delta) {
  const card = document.getElementById(`card-${id}`);
  if (!card) return;
  const span = document.createElement('span');
  span.className = `delta-float ${delta > 0 ? 'pos' : 'neg'}`;
  span.textContent = (delta > 0 ? '+' : '') + delta;
  card.appendChild(span);
  setTimeout(() => span.remove(), 900);
}

// ── LEVEL UP ────────────────────────────────────────
function triggerLevelUp(s) {
  playSound('levelup');
  document.getElementById('levelUpName').textContent = s.name;
  document.getElementById('levelUpLevel').textContent = `Reached Level ${s.level}! 🎉`;
  const ov = document.getElementById('levelUpOverlay');
  ov.classList.remove('hidden');
  setTimeout(() => ov.classList.add('hidden'), 2800);
  launchConfetti(document.getElementById('levelUpOverlay'));
}

// ── ACHIEVEMENTS ────────────────────────────────────
function checkAchievements(s) {
  ACHIEVEMENTS.forEach(a => {
    if (!s.achievements.includes(a.id) && a.condition(s)) {
      s.achievements.push(a.id);
      renderBadges(s.id);
      showAchievementToast(a);
    }
  });
}

function renderBadges(id) {
  const s = session.students.find(x => x.id === id);
  const el = document.getElementById(`badges-${id}`);
  if (!s || !el) return;
  el.innerHTML = s.achievements.map(aid => {
    const def = ACHIEVEMENTS.find(x => x.id === aid);
    return def ? `<span class="badge" title="${def.label}">${def.icon}</span>` : '';
  }).join('');
}

function showAchievementToast(a) {
  const toast = document.getElementById('achievementToast');
  document.getElementById('toastIcon').textContent = a.icon;
  document.getElementById('toastMsg').textContent = a.label;
  toast.classList.remove('hidden');
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => toast.classList.add('hidden'), 3200);
}

// ── LEADERBOARD ─────────────────────────────────────
function toggleLeaderboard() {
  const panel = document.getElementById('leaderboardPanel');
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) renderLeaderboard();
}

function filterLeaderboard(filter, btn) {
  currentLbFilter = filter;
  document.querySelectorAll('.lb-filters .btn').forEach(b => b.classList.remove('active-filter'));
  btn.classList.add('active-filter');
  renderLeaderboard();
}

function renderLeaderboard() {
  const list = document.getElementById('leaderboardList');
  let sorted = [...session.students].sort((a,b) => b.points - a.points);
  if (currentLbFilter === 'top5')  sorted = sorted.slice(0,5);
  if (currentLbFilter === 'top10') sorted = sorted.slice(0,10);

  const medals = ['🥇','🥈','🥉'];
  list.innerHTML = '';
  sorted.forEach((s, i) => {
    const row = document.createElement('div');
    row.className = 'lb-row';
    row.innerHTML = `
      <div class="lb-rank">${medals[i] || (i+1)}</div>
      <div class="lb-avatar">${s.avatar}</div>
      <div class="lb-info">
        <div class="lb-name">${escHtml(s.name)}</div>
        <div class="lb-pts">Level ${s.level} · ${s.achievements.length} badge${s.achievements.length !== 1 ? 's' : ''}</div>
      </div>
      <div class="lb-score-big">${s.points}</div>
    `;
    list.appendChild(row);
  });
}

// ── SEARCH / FILTER ─────────────────────────────────
function filterStudents() {
  const query = document.getElementById('studentSearch').value.toLowerCase();
  document.querySelectorAll('.student-card').forEach(card => {
    const name = card.querySelector('.student-name').textContent.toLowerCase();
    card.style.display = name.includes(query) ? '' : 'none';
  });
}

// ── SPIN WHEEL ──────────────────────────────────────
function showSpinWheel() {
  if (session.students.length < 2) { alert('Need at least 2 students to spin!'); return; }
  document.getElementById('spinResult').classList.add('hidden');
  document.getElementById('spinBtn').disabled = false;
  openModal('modal-spin');
  requestAnimationFrame(() => drawWheel(0));
}

function drawWheel(angle) {
  const canvas = document.getElementById('wheelCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const cx = W/2, cy = H/2, r = Math.min(W,H)/2 - 8;
  const students = session.students;
  const sliceAngle = (2 * Math.PI) / students.length;

  ctx.clearRect(0, 0, W, H);

  students.forEach((s, i) => {
    const start = angle + i * sliceAngle;
    const end   = start + sliceAngle;
    const color = CARD_COLORS[i % CARD_COLORS.length];

    // Slice
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, end);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Label
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(start + sliceAngle / 2);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.min(14, 280/students.length)}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.shadowColor = 'rgba(0,0,0,.4)';
    ctx.shadowBlur = 4;
    ctx.fillText(s.name.length > 10 ? s.name.slice(0,10)+'…' : s.name, r - 10, 5);
    ctx.restore();

    // Avatar
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(start + sliceAngle / 2);
    ctx.font = `${Math.min(18, 320/students.length)}px sans-serif`;
    ctx.fillText(s.avatar, r - 32 - Math.min(18, 320/students.length), 7);
    ctx.restore();
  });

  // Center circle
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, 2*Math.PI);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.strokeStyle = CARD_COLORS[0];
  ctx.lineWidth = 3;
  ctx.stroke();
}

function spinWheel() {
  if (isSpinning) return;
  isSpinning = true;
  document.getElementById('spinBtn').disabled = true;
  document.getElementById('spinResult').classList.add('hidden');
  playSound('spin');

  const students = session.students;
  const totalSlice = (2 * Math.PI) / students.length;
  const spinDuration = 3500 + Math.random() * 2000;
  const targetStudent = students[Math.floor(Math.random() * students.length)];
  const targetIndex = students.indexOf(targetStudent);

  // We want the winner slice to be at the top (pointer is at top)
  // Pointer at top = angle -π/2 from 0. Slice i starts at angle + i*slice
  // After spin, the top of the canvas should point into targetStudent's slice
  const extraSpins = 5 + Math.floor(Math.random() * 3);
  const totalAngle = 2 * Math.PI * extraSpins + (2 * Math.PI - totalSlice * targetIndex - totalSlice / 2 - Math.PI / 2);

  let start = null;
  let currentAngle = 0;

  function easeOut(t) { return 1 - Math.pow(1 - t, 4); }

  function animate(ts) {
    if (!start) start = ts;
    const elapsed = ts - start;
    const progress = Math.min(elapsed / spinDuration, 1);
    currentAngle = totalAngle * easeOut(progress);

    drawWheel(currentAngle % (2 * Math.PI));
    if (progress % .05 < .01) playSound('spin');

    if (progress < 1) {
      spinAnimFrame = requestAnimationFrame(animate);
    } else {
      isSpinning = false;
      document.getElementById('spinBtn').disabled = false;
      showSpinResult(targetStudent);
    }
  }
  requestAnimationFrame(animate);
}

function showSpinResult(s) {
  const res = document.getElementById('spinResult');
  res.textContent = `🎉 ${s.name} will answer!`;
  res.classList.remove('hidden');
  playSound('winner');
}

// ── TIMER ────────────────────────────────────────────
function showTimer() {
  openModal('modal-timer');
  setTimer(30);
}

function setTimer(secs) {
  stopTimer();
  timerTotal = secs;
  timerRemaining = secs;
  updateTimerDisplay();
}

function startTimer() {
  if (timerInterval) return;
  if (timerRemaining <= 0) timerRemaining = timerTotal;
  timerInterval = setInterval(() => {
    timerRemaining--;
    updateTimerDisplay();
    if (timerRemaining <= 0) {
      stopTimer();
      playSound('timer_end');
      document.getElementById('timerCircle').style.stroke = 'var(--danger)';
    }
  }, 1000);
}

function pauseTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function stopTimer() {
  pauseTimer();
  timerRemaining = timerTotal;
  updateTimerDisplay();
  document.getElementById('timerCircle').style.stroke = 'var(--primary)';
}

function updateTimerDisplay() {
  const m = Math.floor(timerRemaining / 60);
  const s = timerRemaining % 60;
  const str = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  document.getElementById('timerDisplay').textContent = str;
  document.getElementById('timerBigNum').textContent = timerRemaining;

  // Circle animation: circumference ≈ 565
  const circumference = 2 * Math.PI * 90;
  const offset = circumference * (1 - timerRemaining / timerTotal);
  document.getElementById('timerCircle').style.strokeDashoffset = offset;
}

// ── MODALS ────────────────────────────────────────────
function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'modal-timer') pauseTimer();
}

// Close modal on backdrop click
document.querySelectorAll('.modal').forEach(m => {
  m.addEventListener('click', e => {
    if (e.target === m) closeModal(m.id);
  });
});

// ── RESET SESSION ────────────────────────────────────
function resetSession() {
  if (!confirm('Reset all points? This cannot be undone.')) return;
  session.students.forEach(s => {
    s.points = 0; s.level = 1; s.achievements = [];
    s._correctCount = 0; s._helpCount = 0;
  });
  renderGameCards();
  autoSave();
}

// ── END SESSION ──────────────────────────────────────
function confirmEndSession() {
  if (!confirm('End the session and see results?')) return;
  endSession();
}

function endSession() {
  // Save to localStorage
  const saved = getSavedSessions();
  const record = {
    id: session.id,
    name: session.name,
    subject: session.subject,
    startedAt: session.startedAt,
    finishedAt: new Date().toISOString(),
    students: session.students.map(s => ({
      name: s.name, avatar: s.avatar, points: s.points,
      level: s.level, achievements: s.achievements,
    })),
  };
  saved.push(record);
  localStorage.setItem('classhero_sessions', JSON.stringify(saved));
  localStorage.removeItem('classhero_active');

  // Show winner screen
  showWinnerScreen();
}

function showWinnerScreen() {
  const sorted = [...session.students].sort((a,b) => b.points - a.points);
  const winner = sorted[0];
  const top3   = sorted.slice(0, 3);

  document.getElementById('winnerName').textContent = winner ? winner.name : '—';
  document.getElementById('winnerAvatar').textContent = winner ? winner.avatar : '';
  document.getElementById('winnerScore').textContent = winner ? `${winner.points} points · Level ${winner.level}` : '';

  const medals = ['🥇','🥈','🥉'];
  const top3El = document.getElementById('winnerTop3');
  top3El.innerHTML = top3.map((s,i) => `
    <div class="winner-podium">
      <span class="medal">${medals[i]}</span>
      <div class="pod-name">${escHtml(s.name)}</div>
      <div class="pod-pts">${s.points} pts</div>
    </div>
  `).join('');

  showScreen('screen-winner');
  playSound('winner');
  launchConfetti(document.getElementById('confetti-container'));
}

// ── CONFETTI ─────────────────────────────────────────
function launchConfetti(container) {
  const colors = ['#7C5CFC','#FF6B9D','#00C9A7','#FFB347','#4ECDC4','#FF4757','#2ED573'];
  for (let i = 0; i < 80; i++) {
    setTimeout(() => {
      const piece = document.createElement('div');
      piece.className = 'confetti-piece';
      piece.style.cssText = `
        left: ${Math.random() * 100}%;
        top: -20px;
        background: ${colors[Math.floor(Math.random() * colors.length)]};
        transform: rotate(${Math.random() * 360}deg);
        animation-duration: ${1.5 + Math.random() * 2}s;
        animation-delay: ${Math.random() * 0.5}s;
        width: ${8 + Math.random() * 10}px;
        height: ${8 + Math.random() * 10}px;
        border-radius: ${Math.random() > 0.5 ? '50%' : '3px'};
      `;
      container.appendChild(piece);
      setTimeout(() => piece.remove(), 3500);
    }, i * 30);
  }
}

// ── LOCAL STORAGE ────────────────────────────────────
function autoSave() {
  localStorage.setItem('classhero_active', JSON.stringify(session));
}

function getSavedSessions() {
  try { return JSON.parse(localStorage.getItem('classhero_sessions')) || []; }
  catch { return []; }
}

// ── PREVIOUS SESSIONS ────────────────────────────────
function showPreviousSessions() {
  renderPreviousSessions();
  showScreen('screen-previous');
}

function renderPreviousSessions() {
  const list = document.getElementById('previousList');
  const sessions = getSavedSessions().reverse();
  if (!sessions.length) {
    list.innerHTML = `<div class="card text-center" style="padding:40px">
      <div style="font-size:3rem;margin-bottom:12px">📂</div>
      <div style="font-size:1.1rem;color:var(--text-s)">No previous sessions yet.</div>
    </div>`;
    return;
  }
  list.innerHTML = sessions.map(s => {
    const date = new Date(s.finishedAt).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
    const winner = [...s.students].sort((a,b) => b.points - a.points)[0];
    return `
      <div class="prev-card">
        <div class="prev-info">
          <div class="prev-name">📋 ${escHtml(s.name)}</div>
          <div class="prev-meta">${escHtml(s.subject || '')} · ${s.students.length} students · ${date}</div>
          <div class="prev-meta" style="margin-top:4px">🏆 Winner: ${winner ? winner.avatar + ' ' + escHtml(winner.name) + ' (' + winner.points + ' pts)' : '—'}</div>
        </div>
        <div class="prev-actions">
          <button class="btn btn-sm btn-primary" onclick="viewPreviousSession('${s.id}')">👁 View</button>
          <button class="btn btn-sm btn-secondary" onclick="exportSessionJSON('${s.id}')">📥 Export</button>
          <button class="btn btn-sm btn-danger" onclick="deleteSession('${s.id}')">🗑 Delete</button>
        </div>
      </div>
    `;
  }).join('');
}

function viewPreviousSession(id) {
  const sessions = getSavedSessions();
  const s = sessions.find(x => String(x.id) === String(id));
  if (!s) return;

  const sorted = [...s.students].sort((a,b) => b.points - a.points);
  const medals = ['🥇','🥈','🥉'];
  const content = sorted.map((st, i) => `
    <div class="lb-row">
      <div class="lb-rank">${medals[i] || (i+1)}</div>
      <div class="lb-avatar">${st.avatar}</div>
      <div class="lb-info">
        <div class="lb-name">${escHtml(st.name)}</div>
        <div class="lb-pts">Level ${st.level}</div>
      </div>
      <div class="lb-score-big">${st.points}</div>
    </div>
  `).join('');

  // Simple inline modal
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <button class="modal-close" onclick="this.closest('.modal').remove()">✕</button>
      <h3 style="margin-bottom:16px;color:var(--primary)">📋 ${escHtml(s.name)}</h3>
      <p style="color:var(--text-s);margin-bottom:16px">${escHtml(s.subject || '')} · ${new Date(s.finishedAt).toLocaleDateString()}</p>
      <div class="leaderboard-list">${content}</div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

function deleteSession(id) {
  if (!confirm('Delete this session?')) return;
  const sessions = getSavedSessions().filter(s => String(s.id) !== String(id));
  localStorage.setItem('classhero_sessions', JSON.stringify(sessions));
  renderPreviousSessions();
}

// ── EXPORT JSON ──────────────────────────────────────
function exportJSON() {
  const data = {
    session: session.name,
    subject: session.subject,
    date: new Date().toISOString(),
    students: [...session.students]
      .sort((a,b) => b.points - a.points)
      .map((s,i) => ({ rank: i+1, name: s.name, points: s.points, level: s.level, achievements: s.achievements })),
  };
  downloadJSON(data, `classhero-${session.name.replace(/\s+/g,'_')}.json`);
}

function exportSessionJSON(id) {
  const sessions = getSavedSessions();
  const s = sessions.find(x => String(x.id) === String(id));
  if (s) downloadJSON(s, `classhero-${s.name.replace(/\s+/g,'_')}.json`);
}

function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ── UTILITIES ─────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

function shake(el) {
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = 'shake .4s ease';
  el.addEventListener('animationend', () => el.style.animation = '', { once: true });
}

// Add shake keyframe dynamically
(function injectShake() {
  const style = document.createElement('style');
  style.textContent = `@keyframes shake {
    0%,100%{ transform: translateX(0); }
    20%{ transform: translateX(-8px); }
    40%{ transform: translateX(8px); }
    60%{ transform: translateX(-5px); }
    80%{ transform: translateX(5px); }
  }`;
  document.head.appendChild(style);
})();

// ── RESUME ACTIVE SESSION ─────────────────────────────
(function resumeActiveSession() {
  try {
    const raw = localStorage.getItem('classhero_active');
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || !saved.students || !saved.students.length) return;
    if (confirm(`Resume previous session "${saved.name}"?`)) {
      session = saved;
      document.getElementById('gameSessionName').textContent = session.name;
      document.getElementById('gameSubject').textContent = session.subject || 'Session';
      renderGameCards();
      showScreen('screen-game');
    }
  } catch(e) {}
})();
