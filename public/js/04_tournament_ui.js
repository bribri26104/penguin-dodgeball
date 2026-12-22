/**
 * =============================================================================
 * 펭귄 피구 (Penguin Dodgeball) - 파트 5: HUD, 토너먼트 우승 보상, UI, 입력, 게임 루프
 * - 상단 HUD 및 파이팅 게이지 실시간 갱신 (싱글·토너먼트·온라인 1:1 대응)
 * - 3연승 싱글플레이 토너먼트 대진표 & 우승 트로피·특대 왕참치 상품 연출
 * - 경기 결과 모달(친선 / 토너먼트 / 온라인 1:1 / 기권승) 및 MVP 집계
 * - 키보드·마우스·드래그 앤 드롭 이벤트 등록 (텍스트 입력창 포커스 보호)
 * - 메인 60fps requestAnimationFrame 루프
 * =============================================================================
 */

// =============================================================================
// 1. 유틸리티 & HUD 갱신
// =============================================================================
function formatTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateHUD() {
  const pTeam = game.teams[0];
  const aiTeam = game.teams[1];
  const pInfo = pTeam.info;
  const aiInfo = aiTeam.info;
  const isOnlineMatch = selectedMode === 'online' && !!onlineState.activeMatch;
  const myTeam = getMyTeamIdx();

  // 왼쪽 팀 HUD (Team 0)
  document.getElementById('hud-p-dot').textContent = pInfo.icon;
  document.getElementById('hud-p-name').textContent = isOnlineMatch
    ? `${onlineState.activeMatch.hostName} (${pInfo.name})`
    : pInfo.name;
  const pRoleBadge = document.getElementById('hud-p-role-badge');
  if (pRoleBadge) {
    pRoleBadge.textContent = isOnlineMatch ? (myTeam === 0 ? '나 · 왼쪽' : '상대') : '나';
  }
  document.getElementById('hud-p-infield').textContent = getInfielders(0).length;
  const pSub = document.getElementById('hud-p-sub');
  pSub.textContent = pTeam.initialOutfielderUsed ? '선외야 투입완료' : '선외야 대기';
  pSub.className = `text-[10px] px-1.5 py-0.2 rounded font-bold ${pTeam.initialOutfielderUsed ? 'bg-slate-700 text-slate-400' : 'bg-amber-500/20 text-amber-300'}`;

  const pGauge = Math.floor(pTeam.gauge);
  const pBar = document.getElementById('hud-p-gauge-bar');
  pBar.style.width = `${pGauge}%`;
  pBar.classList.toggle('gauge-ready', pGauge >= 100);
  document.getElementById('hud-p-gauge-text').textContent = pGauge >= 100 ? 'MAX!' : `${pGauge}%`;

  // 오른쪽 팀 HUD (Team 1)
  document.getElementById('hud-ai-dot').textContent = aiInfo.icon;
  document.getElementById('hud-ai-name').textContent = isOnlineMatch
    ? `${onlineState.activeMatch.guestName} (${aiInfo.name})`
    : aiInfo.name;
  document.getElementById('hud-ai-infield').textContent = getInfielders(1).length;
  document.getElementById('hud-ai-diff-badge').textContent = isOnlineMatch
    ? (myTeam === 1 ? '나 · 오른쪽' : (onlineState.activeMatch.isVsBot ? '온라인 봇' : '온라인 1:1'))
    : DIFFICULTIES[selectedDifficulty].label;
  const aiSub = document.getElementById('hud-ai-sub');
  aiSub.textContent = aiTeam.initialOutfielderUsed ? '선외야 투입완료' : '선외야 대기';
  aiSub.className = `text-[10px] px-1.5 py-0.2 rounded font-bold ${aiTeam.initialOutfielderUsed ? 'bg-slate-700 text-slate-400' : 'bg-amber-500/20 text-amber-300'}`;

  const aiGauge = Math.floor(aiTeam.gauge);
  const aiBar = document.getElementById('hud-ai-gauge-bar');
  aiBar.style.width = `${aiGauge}%`;
  aiBar.classList.toggle('gauge-ready', aiGauge >= 100);
  document.getElementById('hud-ai-gauge-text').textContent = aiGauge >= 100 ? 'MAX!' : `${aiGauge}%`;

  // 하단 필살기 버튼 (내 팀 기준)
  const myTeamData = game.teams[myTeam];
  const myGauge = Math.floor(myTeamData.gauge);
  const spBtn = document.getElementById('btn-special-trigger');
  const spLabel = document.getElementById('footer-special-label');
  if (spBtn && spLabel) {
    spLabel.textContent = myGauge >= 100
      ? `${myTeamData.info.specialName} 준비완료!`
      : `${myTeamData.info.specialName} (${myGauge}%)`;
    spBtn.className = myGauge >= 100
      ? 'flex items-center px-2.5 py-0.5 rounded-lg bg-amber-500/30 border border-amber-300 text-amber-200 font-bold transition gauge-ready'
      : 'flex items-center px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-600 text-amber-300 font-bold transition';
  }

  // 중앙 토너먼트 배지 & 상태 텍스트
  const tourneyBadge = document.getElementById('hud-tourney-badge');
  if (tourneyBadge) {
    if (tournament.active && game.phase !== 'setup') {
      tourneyBadge.classList.remove('hidden');
      tourneyBadge.textContent = `🏆 ${tournament.round + 1}/3차전`;
    } else if (isOnlineMatch && game.phase !== 'setup') {
      tourneyBadge.classList.remove('hidden');
      tourneyBadge.textContent = '🌐 1:1 대전';
    } else {
      tourneyBadge.classList.add('hidden');
    }
  }

  const statusEl = document.getElementById('hud-status-pill');
  const st = getCurrentStadium();
  if (game.phase === 'setup') {
    statusEl.textContent = '경기 준비 중';
    statusEl.className = 'text-[11px] font-bold text-slate-300 mt-0.5';
  } else if (game.phase === 'jumpball') {
    statusEl.textContent = `${st.icon} ${st.name} · 점프볼! (X 키)`;
    statusEl.className = 'text-[11px] font-bold text-sky-300 mt-0.5';
  } else if (game.phase === 'gameover') {
    statusEl.textContent = tournament.isChampion ? '🏆 토너먼트 우승!!' : '경기 종료';
    statusEl.className = 'text-[11px] font-bold text-amber-300 mt-0.5';
  } else {
    const holder = game.ball && game.ball.state === 'held'
      ? game.penguins.find(p => p.id === game.ball.holderId)
      : null;
    if (game.starPass.active) {
      statusEl.textContent = `⭐ 슈퍼 스타 패스 (${game.starPass.chains}연계)! [Space]로 발사!`;
      statusEl.className = 'text-[11px] font-bold text-sky-300 mt-0.5';
    } else if (game.diving.active) {
      statusEl.textContent = '❄️ 고공 다이빙 슛 조준 중!';
      statusEl.className = 'text-[11px] font-bold text-cyan-300 mt-0.5';
    } else if (holder && holder.team === myTeam && myGauge >= 100) {
      statusEl.textContent = `⚡ [F] 키로 ${myTeamData.info.specialName} 발동 가능!`;
      statusEl.className = 'text-[11px] font-bold text-amber-300 mt-0.5';
    } else if (holder && holder.hasChanceBall) {
      statusEl.textContent = `🔥 ${game.teams[holder.team].info.name} 찬스볼 기회!`;
      statusEl.className = 'text-[11px] font-bold text-amber-300 mt-0.5';
    } else {
      statusEl.textContent = `${st.icon} ${st.name} · 경기 진행 중`;
      statusEl.className = 'text-[11px] font-bold text-emerald-300 mt-0.5';
    }
  }
}

function updateRecordUI() {
  const badge = document.getElementById('record-badge');
  if (badge) {
    badge.textContent = `🏆 우승 ${playerRecord.trophies}회 · 🐟 참치 ${playerRecord.tunas}마리`;
  }
}

// =============================================================================
// 2. 토너먼트 대진표 & 설정 모달 빌더
// =============================================================================
function buildTournamentBracketPreview() {
  const box = document.getElementById('tourney-bracket-preview');
  if (!box) return;
  box.innerHTML = '';
  const opps = getTournamentOpponents(selectedPlayerTeamIdx);
  const stages = [
    { label: '1차전 (예선)', st: STADIUMS[0], diff: '쉬움 ❄️' },
    { label: '2차전 (준결승)', st: STADIUMS[2], diff: '보통 ⛄' },
    { label: '3차전 (결승전!)', st: STADIUMS[1], diff: '어려움 🏔️' }
  ];
  opps.forEach((oppIdx, i) => {
    const opp = SPECIES_TEAMS[oppIdx];
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between bg-slate-900/85 border border-slate-700/90 rounded-xl px-2.5 py-1.5 text-xs';
    row.innerHTML = `
      <div class="flex items-center gap-2">
        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">${stages[i].label}</span>
        <span class="font-game text-sm text-white">${opp.icon} ${opp.name}팀</span>
      </div>
      <div class="flex items-center gap-1.5 text-[10px] text-slate-300">
        <span>${stages[i].st.icon} ${stages[i].st.name}</span>
        <span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-bold">${stages[i].diff}</span>
      </div>
    `;
    box.appendChild(row);
  });
}

function buildSetupUI() {
  updateRecordUI();

  const isTourney = selectedMode === 'tournament';
  const isOnline = selectedMode === 'online';
  const btnFr = document.getElementById('btn-mode-friendly');
  const btnTr = document.getElementById('btn-mode-tournament');
  const btnOn = document.getElementById('btn-mode-online');

  if (btnFr && btnTr && btnOn) {
    btnFr.className = `mode-tab py-2 px-3 rounded-2xl border-2 text-left flex items-center justify-between ${selectedMode === 'friendly' ? 'active-friendly' : 'border-slate-700 bg-slate-800/85 text-slate-300 hover:border-sky-400/60'}`;
    btnTr.className = `mode-tab py-2 px-3 rounded-2xl border-2 text-left flex items-center justify-between ${isTourney ? 'active-tourney' : 'border-slate-700 bg-slate-800/85 text-slate-200 hover:border-amber-400/70'}`;
    btnOn.className = `mode-tab py-2 px-3 rounded-2xl border-2 text-left flex items-center justify-between ${isOnline ? 'active-online' : 'border-slate-700 bg-slate-800/85 text-slate-200 hover:border-violet-400/80'}`;
  }

  document.getElementById('offline-setup-sections').classList.toggle('hidden', isOnline);
  document.getElementById('online-lobby-panel').classList.toggle('hidden', !isOnline);
  if (isOnline && typeof renderOnlineLobbyUI === 'function') {
    renderOnlineLobbyUI();
  }

  document.getElementById('panel-ai-picker').classList.toggle('hidden', isTourney);
  document.getElementById('panel-tourney-bracket').classList.toggle('hidden', !isTourney);
  document.getElementById('stadium-auto-tag').classList.toggle('hidden', !isTourney);
  document.getElementById('diff-auto-tag').classList.toggle('hidden', !isTourney);
  document.getElementById('card-stadium-select').classList.toggle('opacity-60', isTourney);
  document.getElementById('card-diff-select').classList.toggle('opacity-60', isTourney);
  document.getElementById('btn-start-match').textContent = isTourney
    ? '🏆 토너먼트 출정! (1차전 시작)'
    : '경기 시작! 🏐';

  if (isTourney) buildTournamentBracketPreview();

  const pGrid = document.getElementById('player-team-grid');
  const aiGrid = document.getElementById('ai-team-grid');
  pGrid.innerHTML = '';
  aiGrid.innerHTML = '';

  SPECIES_TEAMS.forEach((sp, idx) => {
    const mkCard = (isPlayer) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSel = isPlayer ? idx === selectedPlayerTeamIdx : idx === selectedAITeamIdx;
      const hasCrown = isPlayer && playerRecord.clearedSpecies.includes(sp.id);
      btn.className = `card-btn text-left p-2 rounded-xl border-2 bg-slate-900/90 ${isSel ? (isPlayer ? 'selected-p' : 'selected-ai') : 'border-slate-700 hover:border-slate-500'}`;
      btn.innerHTML = `
        <div class="flex items-center justify-between">
          <span class="font-game text-sm text-white">${sp.icon} ${sp.name}${hasCrown ? ' 🏆' : ''}</span>
          <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800" style="color:${sp.specialGlow}">${sp.specialName}</span>
        </div>
        <div class="text-[10px] text-slate-400 mt-0.5">${sp.trait}</div>
      `;
      btn.addEventListener('click', () => {
        if (isPlayer) {
          selectedPlayerTeamIdx = idx;
          if (selectedAITeamIdx === idx) selectedAITeamIdx = (idx + 1) % SPECIES_TEAMS.length;
        } else {
          selectedAITeamIdx = idx;
          if (selectedPlayerTeamIdx === idx) selectedPlayerTeamIdx = (idx + 1) % SPECIES_TEAMS.length;
        }
        document.getElementById('setup-p-label').textContent = SPECIES_TEAMS[selectedPlayerTeamIdx].name;
        document.getElementById('setup-ai-label').textContent = SPECIES_TEAMS[selectedAITeamIdx].name;
        buildSetupUI();
      });
      return btn;
    };
    pGrid.appendChild(mkCard(true));
    aiGrid.appendChild(mkCard(false));
  });

  // 경기장 선택
  const stGrid = document.getElementById('stadium-grid');
  stGrid.innerHTML = '';
  STADIUMS.forEach((st, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn py-2 px-1 rounded-xl border-2 bg-slate-900/90 flex flex-col items-center justify-center ${idx === selectedStadiumIdx ? 'selected-gold' : 'border-slate-700 hover:border-slate-500'}`;
    btn.innerHTML = `<span class="text-lg leading-none mb-1">${st.icon}</span><span class="text-[11px] font-bold text-slate-100">${st.name}</span>`;
    btn.addEventListener('click', () => {
      selectedStadiumIdx = idx;
      buildSetupUI();
    });
    stGrid.appendChild(btn);
  });

  // 피구공 선택
  const bGrid = document.getElementById('ball-grid');
  bGrid.innerHTML = '';
  BALL_STYLES.forEach((bs, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn py-2 px-1 rounded-xl border-2 bg-slate-900/90 flex flex-col items-center justify-center ${idx === selectedBallIdx ? 'selected-gold' : 'border-slate-700 hover:border-slate-500'}`;
    btn.innerHTML = `
      <span class="w-6 h-6 rounded-full mb-1 border border-slate-300 shadow" style="background: conic-gradient(${bs.baseMid} 0deg 65deg, ${bs.panelLight} 65deg 120deg, ${bs.baseMid} 120deg 185deg, ${bs.panelLight} 185deg 240deg, ${bs.baseMid} 240deg 305deg, ${bs.panelLight} 305deg 360deg);"></span>
      <span class="text-[10px] font-bold text-slate-100">${bs.name}</span>
    `;
    btn.addEventListener('click', () => {
      selectedBallIdx = idx;
      buildSetupUI();
    });
    bGrid.appendChild(btn);
  });

  // 외야 배치 선택
  const fGrid = document.getElementById('formation-grid');
  fGrid.innerHTML = '';
  FORMATIONS.forEach(fm => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn py-1.5 px-2 rounded-lg border text-left text-[11px] font-bold transition ${fm.id === selectedFormation ? 'bg-emerald-600/35 border-emerald-400 text-emerald-100' : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'}`;
    btn.textContent = fm.name;
    btn.addEventListener('click', () => {
      selectedFormation = fm.id;
      buildSetupUI();
    });
    fGrid.appendChild(btn);
  });

  // AI 난이도 선택 동기화
  document.querySelectorAll('.diff-btn').forEach(b => {
    if (b.dataset.diff === selectedDifficulty) {
      b.className = 'diff-btn py-1.5 rounded-xl font-bold text-xs bg-sky-600 border-2 border-sky-300 text-white transition';
    } else {
      b.className = 'diff-btn py-1.5 rounded-xl font-bold text-xs bg-slate-700 hover:bg-slate-600 border-2 border-transparent transition';
    }
  });
}

// =============================================================================
// 3. 경기 종료 모달 · MVP · 토너먼트 우승 트로피 & 특대 왕참치 연출
// =============================================================================
function spawnCelebrationConfetti() {
  const colors = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#c084fc', '#ffffff'];
  game.confetti = [];
  for (let i = 0; i < 110; i++) {
    game.confetti.push({
      x: Math.random(),
      y: -Math.random() * 0.6,
      vx: (Math.random() - 0.5) * 0.18,
      vy: 0.22 + Math.random() * 0.26,
      size: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 9,
      color: colors[i % colors.length]
    });
  }
}

function getMatchMVP(teamIdx) {
  const members = game.penguins.filter(p => p.team === teamIdx);
  if (members.length === 0) return null;
  let best = members[0];
  let bestScore = -1;
  for (const m of members) {
    const sc = m.matchOuts * 3 + m.matchCatches * 2 + m.matchSpecials * 2;
    if (sc > bestScore) { bestScore = sc; best = m; }
  }
  return best;
}

function renderGameoverTournamentSteps() {
  const container = document.getElementById('go-tourney-steps');
  if (!container) return;
  container.innerHTML = '';
  for (let r = 0; r < 3; r++) {
    const opp = SPECIES_TEAMS[tournament.opponents[r]];
    const st = STADIUMS[tournament.stadiums[r]];
    const res = tournament.results[r];
    const isCurrent = r === tournament.round;
    let cls = 'bg-slate-800/80 border-slate-700 text-slate-400';
    let badge = '대기';
    if (res === 'win') {
      cls = 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200';
      badge = '✅ 승리';
    } else if (res === 'loss') {
      cls = 'bg-rose-500/20 border-rose-400/60 text-rose-200';
      badge = '❌ 패배';
    } else if (isCurrent) {
      cls = 'bg-amber-500/20 border-amber-400/70 text-amber-200';
      badge = '⚔️ 진행';
    }
    const div = document.createElement('div');
    div.className = `p-1.5 rounded-lg border flex flex-col items-center ${cls}`;
    div.innerHTML = `
      <span class="font-bold text-[10px]">${r + 1}차전 · ${st.name}</span>
      <span class="font-game text-xs text-white mt-0.5">${opp.icon} ${opp.name}</span>
      <span class="text-[10px] font-bold mt-0.5">${badge}</span>
    `;
    container.appendChild(div);
  }
}

/**
 * 경기 종료 시 친선 / 토너먼트 / 온라인 1:1 결과 모달을 구성하고 표시합니다.
 */
function onMatchEndedUI(winnerSide, customOpts = {}) {
  const myTeam = getMyTeamIdx();
  const iWon = winnerSide === myTeam;
  const isOnlineMatch = selectedMode === 'online' && !!onlineState.activeMatch;

  const emojiEl = document.getElementById('go-emoji');
  const prizeBox = document.getElementById('champion-prize-box');
  const titleEl = document.getElementById('go-title');
  const subEl = document.getElementById('go-subtitle');
  const tourneyBox = document.getElementById('go-tourney-progress');
  const btnNext = document.getElementById('btn-next-round');
  const btnOnlineReturn = document.getElementById('btn-online-return');
  const btnRematch = document.getElementById('btn-rematch');

  // 통계 집계 (게스트가 서버에서 받은 stats가 있으면 우선 사용)
  const myStats = (customOpts.stats && customOpts.stats.teams && customOpts.stats.teams[myTeam])
    ? customOpts.stats.teams[myTeam]
    : game.teams[myTeam];
  const finalTime = (customOpts.stats && typeof customOpts.stats.time === 'number')
    ? customOpts.stats.time
    : game.time;

  // MVP 표시
  const mvp = getMatchMVP(myTeam);
  const mvpEl = document.getElementById('go-mvp-text');
  if (mvpEl) {
    if (isOnlineGuest()) {
      mvpEl.textContent = `${game.teams[myTeam].info.icon} ${onlineState.activeMatch.guestName} (${game.teams[myTeam].info.name})`;
    } else if (mvp) {
      mvpEl.textContent = `${game.teams[myTeam].info.icon} ${mvp.nick} (아웃 ${mvp.matchOuts} · 캐치 ${mvp.matchCatches} · 필살기 ${mvp.matchSpecials})`;
    }
  }

  document.getElementById('stat-label-time').textContent = '경기 시간';
  document.getElementById('stat-label-outs').textContent = '총 아웃 (내 팀)';
  document.getElementById('stat-label-catches').textContent = '캐치 성공';
  document.getElementById('stat-label-special').textContent = '필살기 / 찬스볼';

  prizeBox.classList.add('hidden');
  emojiEl.classList.remove('hidden');
  btnNext.classList.add('hidden');
  btnOnlineReturn.classList.add('hidden');
  btnRematch.classList.remove('hidden');
  btnRematch.textContent = '다시 하기';

  if (isOnlineMatch) {
    // 1) 온라인 1:1 대전 결과
    tourneyBox.classList.add('hidden');
    btnRematch.classList.add('hidden');
    btnOnlineReturn.classList.remove('hidden');

    sfx.victory(iWon);
    if (iWon) spawnCelebrationConfetti();

    const m = onlineState.activeMatch;
    const winnerName = customOpts.winnerName || (winnerSide === 0 ? m.hostName : m.guestName);
    emojiEl.textContent = iWon ? '🏆' : '❄️';
    titleEl.textContent = customOpts.forfeit ? '기권승!' : (iWon ? '온라인 1:1 승리!' : '아쉬운 패배!');
    titleEl.className = `font-game text-2xl sm:text-3xl mb-1 ${iWon ? 'text-amber-300' : 'text-sky-300'}`;
    subEl.textContent = customOpts.customMessage
      || `${winnerName} 선수가 ${getCurrentStadium().name} 경기장에서 승리했습니다! (관리자 대진표에 결과 반영 완료)`;

    document.getElementById('stat-time').textContent = formatTime(finalTime);
    document.getElementById('stat-outs').textContent = `${myStats.outsScored || 0}회`;
    document.getElementById('stat-catches').textContent = `${myStats.catches || 0}회`;
    document.getElementById('stat-special').textContent = `${myStats.specialsUsed || 0}회 / ${myStats.chanceOuts || 0}득점`;
  } else if (tournament.active) {
    // 2) 싱글플레이 3연승 토너먼트
    tourneyBox.classList.remove('hidden');

    if (iWon) {
      tournament.results[tournament.round] = 'win';
      tournament.totals.time += game.time;
      tournament.totals.outs += game.teams[0].outsScored;
      tournament.totals.catches += game.teams[0].catches;
      tournament.totals.chanceOuts += game.teams[0].chanceOuts;
      tournament.totals.specials += game.teams[0].specialsUsed;

      if (tournament.round < 2) {
        sfx.victory(true);
        const nextOpp = SPECIES_TEAMS[tournament.opponents[tournament.round + 1]];
        const nextSt = STADIUMS[tournament.stadiums[tournament.round + 1]];
        emojiEl.textContent = '🎉';
        titleEl.textContent = `${tournament.roundNames[tournament.round]} 승리!`;
        titleEl.className = 'font-game text-2xl sm:text-3xl text-amber-300 mb-1';
        subEl.textContent = `다음 상대: ${nextOpp.icon} ${nextOpp.name}팀 (${nextSt.icon} ${nextSt.name})`;

        document.getElementById('stat-time').textContent = formatTime(game.time);
        document.getElementById('stat-outs').textContent = `${game.teams[0].outsScored}회`;
        document.getElementById('stat-catches').textContent = `${game.teams[0].catches}회`;
        document.getElementById('stat-special').textContent = `${game.teams[0].specialsUsed}회 / ${game.teams[0].chanceOuts}득점`;

        btnNext.classList.remove('hidden');
        btnNext.textContent = `${tournament.roundNames[tournament.round + 1]} 출격! ➔`;
        btnRematch.classList.add('hidden');
      } else {
        // 3연승 최종 우승 -> 황금 트로피 + 특대 왕참치 상품!
        tournament.isChampion = true;
        playerRecord.trophies++;
        playerRecord.tunas++;
        const spId = game.teams[0].info.id;
        if (!playerRecord.clearedSpecies.includes(spId)) {
          playerRecord.clearedSpecies.push(spId);
        }
        savePlayerRecord();
        updateRecordUI();

        sfx.championFanfare();
        spawnCelebrationConfetti();
        showBanner('🏆 토너먼트 3연승 우승!!', '황금 트로피와 특대 왕참치 상품을 획득했습니다!', '#fde047', 3.5);

        emojiEl.classList.add('hidden');
        prizeBox.classList.remove('hidden');
        document.getElementById('champion-tuna-total').textContent =
          `🐟 특대 왕참치 +1마리 획득! (총 우승 ${playerRecord.trophies}회 · 보유 참치 ${playerRecord.tunas}마리)`;

        titleEl.textContent = `${game.teams[0].info.icon} ${game.teams[0].info.name}팀 최종 우승!!`;
        titleEl.className = 'font-game text-2xl sm:text-3xl text-amber-300 mb-1';
        subEl.textContent = '3개 펭귄팀을 모두 물리치고 겨울 펭귄 피구 챔피언에 등극했습니다!';

        document.getElementById('stat-label-time').textContent = '토너먼트 총 시간';
        document.getElementById('stat-label-outs').textContent = '누적 아웃 (3경기)';
        document.getElementById('stat-label-catches').textContent = '누적 캐치 (3경기)';
        document.getElementById('stat-label-special').textContent = '누적 필살기 / 찬스볼';

        document.getElementById('stat-time').textContent = formatTime(tournament.totals.time);
        document.getElementById('stat-outs').textContent = `${tournament.totals.outs}회`;
        document.getElementById('stat-catches').textContent = `${tournament.totals.catches}회`;
        document.getElementById('stat-special').textContent = `${tournament.totals.specials}회 / ${tournament.totals.chanceOuts}득점`;

        btnRematch.textContent = '🏆 새 토너먼트 도전';
      }
    } else {
      tournament.results[tournament.round] = 'loss';
      sfx.victory(false);
      emojiEl.textContent = '❄️';
      titleEl.textContent = `${tournament.roundNames[tournament.round]} 패배!`;
      titleEl.className = 'font-game text-2xl sm:text-3xl text-sky-300 mb-1';
      subEl.textContent = `${game.teams[1].info.name}팀에게 아쉽게 졌습니다. 이번 라운드에 바로 재도전해 보세요!`;

      document.getElementById('stat-time').textContent = formatTime(game.time);
      document.getElementById('stat-outs').textContent = `${game.teams[0].outsScored}회`;
      document.getElementById('stat-catches').textContent = `${game.teams[0].catches}회`;
      document.getElementById('stat-special').textContent = `${game.teams[0].specialsUsed}회 / ${game.teams[0].chanceOuts}득점`;

      btnRematch.textContent = '이번 라운드 재도전 🔁';
    }
    renderGameoverTournamentSteps();
  } else {
    // 3) 친선 경기 종료
    tourneyBox.classList.add('hidden');
    sfx.victory(iWon);
    emojiEl.textContent = iWon ? '🏆' : '❄️';
    titleEl.textContent = iWon ? '승리했습니다!' : '아쉬운 패배!';
    titleEl.className = `font-game text-2xl sm:text-3xl mb-1 ${iWon ? 'text-amber-300' : 'text-sky-300'}`;
    subEl.textContent = iWon
      ? `${game.teams[0].info.name}팀이 ${getCurrentStadium().name} 경기장을 제패했습니다!`
      : `${game.teams[1].info.name}팀이 승리했습니다. 다시 도전해 보세요!`;

    document.getElementById('stat-time').textContent = formatTime(game.time);
    document.getElementById('stat-outs').textContent = `${game.teams[0].outsScored}회`;
    document.getElementById('stat-catches').textContent = `${game.teams[0].catches}회`;
    document.getElementById('stat-special').textContent = `${game.teams[0].specialsUsed}회 / ${game.teams[0].chanceOuts}득점`;
  }

  const token = game.matchToken;
  setTimeout(() => {
    if (game.matchToken !== token) return;
    document.getElementById('gameover-modal').classList.remove('hidden');
  }, tournament.isChampion ? 900 : 650);
}

function openMenuModal(stayInOnlineMode = false) {
  game.phase = 'setup';
  game.cutin.active = false;
  game.starPass.active = false;
  game.diving.active = false;
  game.confetti = [];
  tournament.active = false;
  tournament.isChampion = false;

  if (stayInOnlineMode) {
    selectedMode = 'online';
    onlineState.activeMatch = null;
    if (window.OnlineClient && typeof window.OnlineClient.returnToLobby === 'function') {
      window.OnlineClient.returnToLobby();
    }
  } else {
    onlineState.activeMatch = null;
  }

  document.getElementById('gameover-modal').classList.add('hidden');
  document.getElementById('setup-modal').classList.remove('hidden');
  buildSetupUI();
  updateHUD();
}

// =============================================================================
// 4. UI & 키보드·드래그 앤 드롭 이벤트 등록
// =============================================================================
function isTextInputFocused() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function setupEventListeners() {
  // AI 난이도 버튼
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedDifficulty = btn.dataset.diff;
      buildSetupUI();
    });
  });

  // 모드 전환 탭
  document.getElementById('btn-mode-friendly').addEventListener('click', () => {
    selectedMode = 'friendly';
    tournament.active = false;
    onlineState.activeMatch = null;
    buildSetupUI();
  });
  document.getElementById('btn-mode-tournament').addEventListener('click', () => {
    selectedMode = 'tournament';
    onlineState.activeMatch = null;
    buildSetupUI();
  });
  document.getElementById('btn-mode-online').addEventListener('click', () => {
    selectedMode = 'online';
    tournament.active = false;
    buildSetupUI();
  });

  // 경기 시작 / 다음 라운드 / 재도전 / 대기실 복귀 / 메뉴
  document.getElementById('btn-start-match').addEventListener('click', () => {
    if (selectedMode === 'tournament') initTournamentState();
    startMatch();
  });

  document.getElementById('btn-next-round').addEventListener('click', () => {
    if (tournament.active && tournament.round < 2) {
      tournament.round++;
      startMatch();
    }
  });

  document.getElementById('btn-rematch').addEventListener('click', () => {
    if (tournament.active) {
      if (tournament.isChampion) initTournamentState();
      else tournament.results[tournament.round] = null;
    }
    startMatch();
  });

  document.getElementById('btn-online-return').addEventListener('click', () => {
    openMenuModal(true);
  });

  document.getElementById('btn-change-team').addEventListener('click', () => {
    openMenuModal(selectedMode === 'online');
  });

  document.getElementById('btn-menu').addEventListener('click', () => {
    openMenuModal(selectedMode === 'online');
  });

  document.getElementById('btn-mute').addEventListener('click', (e) => {
    sfx.muted = !sfx.muted;
    e.currentTarget.textContent = sfx.muted ? '🔇' : '🔊';
  });

  // 하단 필살기 버튼 클릭
  document.getElementById('btn-special-trigger').addEventListener('click', () => {
    if (game.phase !== 'playing') return;
    if (isOnlineGuest()) {
      justPressed['KeyF'] = true;
      return;
    }
    const ctrl = game.penguins.find(p => p.id === getMyControlledId());
    if (ctrl) triggerSpecial(ctrl);
  });

  // PNG 파일·폴더 수동 연결 버튼
  const inputFiles = document.getElementById('input-files');
  const inputFolder = document.getElementById('input-folder');
  document.getElementById('btn-connect-files').addEventListener('click', () => inputFiles.click());
  document.getElementById('btn-connect-folder').addEventListener('click', () => inputFolder.click());
  document.getElementById('btn-quick-folder').addEventListener('click', () => inputFolder.click());
  inputFiles.addEventListener('change', (e) => { handleUploadedFiles(e.target.files); e.target.value = ''; });
  inputFolder.addEventListener('change', (e) => { handleUploadedFiles(e.target.files); e.target.value = ''; });

  // 전체 화면 드래그 앤 드롭 PNG 연결
  const dropOverlay = document.getElementById('drop-overlay');
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add('active');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.remove('active');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove('active');
    if (e.dataTransfer && e.dataTransfer.files) {
      handleUploadedFiles(e.dataTransfer.files);
    }
  });

  // 키보드 입력 (닉네임·방 코드 입력 중에는 가로채지 않음)
  const preventCodes = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener('keydown', (e) => {
    if (isTextInputFocused()) return;
    if (preventCodes.has(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
  });

  window.addEventListener('keyup', (e) => {
    if (isTextInputFocused()) return;
    if (keys[e.code]) justReleased[e.code] = true;
    keys[e.code] = false;
  });

  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    game.chargeStates[0].active = false;
    game.chargeStates[0].time = 0;
    game.chargeStates[1].active = false;
    game.chargeStates[1].time = 0;
  });

  window.addEventListener('resize', resizeCanvas);
}

// =============================================================================
// 5. 메인 60fps 게임 루프 & 부트스트랩
// =============================================================================
let lastTimestamp = 0;

function gameLoop(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  try {
    update(dt);
    render();
  } catch (err) {
    console.error('Game loop error:', err);
  }

  for (const k in justPressed) delete justPressed[k];
  for (const k in justReleased) delete justReleased[k];
  requestAnimationFrame(gameLoop);
}

window.addEventListener('load', () => {
  loadPlayerRecord();
  resizeCanvas();
  buildSetupUI();
  setupEventListeners();
  renderAssetStatusUI();
  updateHUD();
  tryAutoLoadAssets();
  if (window.OnlineClient && typeof window.OnlineClient.init === 'function') {
    window.OnlineClient.init();
  }
  requestAnimationFrame(gameLoop);
});