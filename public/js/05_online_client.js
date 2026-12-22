/**
 * =============================================================================
 * 펭귄 피구 (Penguin Dodgeball) - 파트 6: Socket.IO 실시간 대기실 & 1:1 동기화
 * - 학생 대기실(닉네임 + 펭귄팀 사전선택, 미선택 시 랜덤 배정)
 * - 관리자(선생님) 랜덤 매칭 & 경기 시작 (공 종류 랜덤 배정 + 대진표 승패 실시간 표시)
 * - 실시간 1:1 양방향 동기화:
 *     * 게스트(오른쪽) -> 서버 -> 호스트(왼쪽): 키 입력 실시간 송신
 *     * 호스트(왼쪽) -> 서버 -> 게스트(오른쪽): 25Hz 압축 상태 스냅샷 & 연출 이벤트 송신
 * - Render 무료 서버 콜드 스타트 시 친절한 안내 및 자동 재연결
 * =============================================================================
 */

(function () {
  let socket = null;
  let hostSyncAccum = 0;
  let guestInputAccum = 0;
  let lastGuestInputSig = '';
  let finishReportedMatchId = null;

  // 소수점 3자리 반올림으로 네트워크 패킷 용량 절약
  const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;

  // ===========================================================================
  // 1. 온라인 대기실 & 관리자 대진표 UI 렌더링
  // ===========================================================================
  function renderOnlineLobbyUI() {
    const isStudent = onlineState.role === 'student';
    const btnSt = document.getElementById('btn-role-student');
    const btnAd = document.getElementById('btn-role-admin');

    if (btnSt && btnAd) {
      btnSt.className = isStudent
        ? 'py-2 px-3 rounded-xl border-2 border-sky-400 bg-sky-600/25 text-sky-100 font-game text-sm sm:text-base transition'
        : 'py-2 px-3 rounded-xl border-2 border-slate-700 bg-slate-800/80 text-slate-300 hover:border-sky-400/70 font-game text-sm sm:text-base transition';
      btnAd.className = !isStudent
        ? 'py-2 px-3 rounded-xl border-2 border-amber-400 bg-amber-500/25 text-amber-100 font-game text-sm sm:text-base transition'
        : 'py-2 px-3 rounded-xl border-2 border-slate-700 bg-slate-800/80 text-slate-300 hover:border-amber-400/70 font-game text-sm sm:text-base transition';
    }

    const stView = document.getElementById('online-student-view');
    const adView = document.getElementById('online-admin-view');
    if (stView) stView.classList.toggle('hidden', !isStudent);
    if (adView) adView.classList.toggle('hidden', isStudent);

    // 접속 상태 배지
    const uidEl = document.getElementById('online-my-uid');
    if (uidEl) uidEl.textContent = onlineState.socketId ? onlineState.socketId.slice(0, 8) : '연결 대기...';

    const connEl = document.getElementById('online-conn-badge');
    if (connEl) {
      if (onlineState.connected) {
        connEl.textContent = '🟢 실시간 서버 연결됨 (Socket.IO)';
        connEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40';
      } else if (typeof window.io === 'undefined') {
        connEl.textContent = '⚠️ 오프라인 실행 중 (npm start 필요)';
        connEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/40';
      } else {
        connEl.textContent = '🐧 펭귄 경기장 문을 여는 중... (잠시 대기)';
        connEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40';
      }
    }

    // 학생 팀 선택 카드 (미정/랜덤 + 4대 펭귄팀)
    const teamGrid = document.getElementById('online-team-grid');
    if (teamGrid) {
      teamGrid.innerHTML = '';
      const options = [
        { idx: -1, icon: '🎲', name: '미정 (랜덤)', sub: '매칭 시 자동 배정' },
        ...SPECIES_TEAMS.map((sp, i) => ({ idx: i, icon: sp.icon, name: sp.name, sub: sp.specialName }))
      ];
      options.forEach(opt => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isSel = onlineState.selectedTeamIdx === opt.idx;
        btn.className = `card-btn p-2 rounded-xl border-2 text-left transition ${isSel ? 'selected-p' : 'bg-slate-900/90 border-slate-700 hover:border-slate-500'}`;
        btn.innerHTML = `
          <div class="font-game text-xs text-white truncate">${opt.icon} ${opt.name}</div>
          <div class="text-[10px] text-slate-400 truncate">${opt.sub}</div>
        `;
        btn.addEventListener('click', () => {
          onlineState.selectedTeamIdx = opt.idx;
          renderOnlineLobbyUI();
          if (onlineState.joined) {
            window.OnlineClient.joinStudentLobby();
          }
        });
        teamGrid.appendChild(btn);
      });
    }

    // 학생 입장 / 나가기 상태 안내
    const joinBtn = document.getElementById('btn-online-join');
    const leaveBtn = document.getElementById('btn-online-leave');
    const stBox = document.getElementById('online-student-status');
    if (joinBtn && leaveBtn && stBox) {
      joinBtn.textContent = onlineState.joined ? '✅ 닉네임·팀 변경 반영' : '🙋 대기실 입장하기';
      leaveBtn.classList.toggle('hidden', !onlineState.joined);
      if (onlineState.joined) {
        const teamText = onlineState.selectedTeamIdx === -1
          ? '🎲 미정 (매칭 시 랜덤 배정)'
          : `${SPECIES_TEAMS[onlineState.selectedTeamIdx].icon} ${SPECIES_TEAMS[onlineState.selectedTeamIdx].name}`;
        stBox.innerHTML =
          `<span class="text-emerald-300 font-bold">✅ 대기실 입장 완료!</span> (${onlineState.nickname} · ${teamText})<br/>` +
          `관리자가 <strong class="text-amber-300">랜덤 매칭 및 경기 시작</strong>을 누르면 1:1 경기가 자동으로 시작됩니다.`;
      } else {
        stBox.innerHTML = '닉네임을 입력하고 <strong class="text-sky-300">대기실 입장하기</strong>를 누르면 대기 목록에 등록됩니다.';
      }
    }

    // 대기실 학생 목록
    const rosterEl = document.getElementById('online-roster-list');
    const waitingCntEl = document.getElementById('online-waiting-count');
    const waitingList = onlineState.roster.filter(r => r.status === 'waiting' || r.status === 'bye');
    if (waitingCntEl) {
      waitingCntEl.textContent = `대기 ${waitingList.length}명 / 전체 ${onlineState.roster.length}명`;
    }
    if (rosterEl) {
      rosterEl.innerHTML = '';
      if (onlineState.roster.length === 0) {
        rosterEl.innerHTML = '<div class="text-slate-500 text-center py-4">아직 대기실에 입장한 학생이 없습니다.</div>';
      } else {
        onlineState.roster.forEach(item => {
          const isMe = item.userId === onlineState.socketId;
          const teamBadge = (item.teamIdx >= 0 && SPECIES_TEAMS[item.teamIdx])
            ? `${SPECIES_TEAMS[item.teamIdx].icon} ${SPECIES_TEAMS[item.teamIdx].name}`
            : '🎲 미정(랜덤)';
          const statusCls = item.status === 'matched'
            ? 'bg-emerald-500/20 text-emerald-300'
            : (item.status === 'bye' ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300');
          const statusLabel = item.status === 'matched'
            ? '⚔️ 경기 중'
            : (item.status === 'bye' ? '⏳ 부전승 대기' : '대기 중');

          const row = document.createElement('div');
          row.className = `flex items-center justify-between px-2.5 py-1.5 rounded-xl border ${isMe ? 'bg-sky-500/15 border-sky-400/60' : 'bg-slate-800/80 border-slate-700'}`;
          row.innerHTML = `
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="font-bold text-white truncate">${escapeHtml(item.nickname)}${isMe ? ' (나)' : ''}</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-200 shrink-0">${teamBadge}</span>
            </div>
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${statusCls}">${statusLabel}</span>
          `;
          rosterEl.appendChild(row);
        });
      }
    }

    // 실시간 매칭 대진표 (승패 결과 포함)
    const matchesEl = document.getElementById('online-matches-list');
    const matchCntEl = document.getElementById('online-match-count');
    if (matchCntEl) matchCntEl.textContent = `${onlineState.matches.length}경기`;
    if (matchesEl) {
      matchesEl.innerHTML = '';
      if (onlineState.matches.length === 0) {
        matchesEl.innerHTML = '<div class="text-slate-500 text-center py-4">관리자가 매칭 시작을 누르면 대진표가 표시됩니다.</div>';
      } else {
        onlineState.matches.forEach((m, idx) => {
          const t1 = SPECIES_TEAMS[m.hostTeamIdx] || SPECIES_TEAMS[0];
          const t2 = SPECIES_TEAMS[m.guestTeamIdx] || SPECIES_TEAMS[1];
          const st = STADIUMS[m.stadiumIdx] || STADIUMS[0];
          const bs = BALL_STYLES[m.ballIdx] || BALL_STYLES[0];
          const isMine = m.hostUid === onlineState.socketId || m.guestUid === onlineState.socketId;
          const isDone = m.status === 'finished';

          const stateBadge = isDone
            ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 font-bold">🏆 ${escapeHtml(m.winnerName || '종료')}</span>`
            : `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-sky-300">🏐 ${bs.name}</span>`;

          const card = document.createElement('div');
          card.className = `p-2 rounded-xl border ${isMine ? 'bg-violet-500/20 border-violet-400' : 'bg-slate-800/80 border-slate-700'}`;
          card.innerHTML = `
            <div class="flex items-center justify-between gap-1 text-[11px] mb-1">
              <span class="font-bold text-amber-300">매치 #${idx + 1} · ${st.icon} ${st.name}</span>
              ${stateBadge}
            </div>
            <div class="flex items-center justify-between gap-1 text-xs">
              <span class="font-bold truncate ${isDone && m.winnerSide === 0 ? 'text-amber-300' : 'text-sky-200'}">${t1.icon} ${escapeHtml(m.hostName)}</span>
              <span class="font-game text-amber-400 px-1">VS</span>
              <span class="font-bold truncate text-right ${isDone && m.winnerSide === 1 ? 'text-amber-300' : 'text-rose-200'}">${t2.icon} ${escapeHtml(m.guestName)}</span>
            </div>
          `;
          matchesEl.appendChild(card);
        });
      }
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 전역에서 04_tournament_ui.js가 호출할 수 있도록 노출
  window.renderOnlineLobbyUI = renderOnlineLobbyUI;

  // ===========================================================================
  // 2. 호스트 상태 스냅샷 직렬화 & 게스트 연출 이벤트 재생
  // ===========================================================================
  function buildHostSnapshot() {
    const b = game.ball;
    return {
      phase: game.phase,
      time: r3(game.time),
      c0: game.controlledIds[0],
      c1: game.controlledIds[1],
      ch0a: game.chargeStates[0].active ? 1 : 0,
      ch0t: r3(game.chargeStates[0].time),
      ch1a: game.chargeStates[1].active ? 1 : 0,
      ch1t: r3(game.chargeStates[1].time),
      ref: {
        x: r3(game.referee.x),
        y: r3(game.referee.y),
        p: game.referee.phase,
        t: r3(game.referee.timer)
      },
      t0: {
        g: Math.round(game.teams[0].gauge),
        s: game.teams[0].initialOutfielderUsed ? 1 : 0,
        o: game.teams[0].outsScored,
        c: game.teams[0].catches
      },
      t1: {
        g: Math.round(game.teams[1].gauge),
        s: game.teams[1].initialOutfielderUsed ? 1 : 0,
        o: game.teams[1].outsScored,
        c: game.teams[1].catches
      },
      dv: game.diving.active ? {
        a: 1,
        ph: game.diving.phase,
        tm: game.diving.team,
        tx: r3(game.diving.targetX),
        ty: r3(game.diving.targetY)
      } : { a: 0 },
      sp: {
        a: game.starPass.active ? 1 : 0,
        c: game.starPass.chains
      },
      ps: game.penguins.map(p => ({
        x: r3(p.x),
        y: r3(p.y),
        z: r3(p.z),
        vz: r3(p.vz),
        f: p.facing,
        st: p.state,
        stm: r3(p.stateTimer),
        r: p.role === 'infield' ? 0 : 1,
        io: p.isInitialOutfielder ? 1 : 0,
        cb: p.hasChanceBall ? 1 : 0,
        ct: r3(p.catchTimer),
        sc: r3(p.slideCooldown),
        sn: r3(p.stunTimer),
        iv: r3(p.invulnTimer)
      })),
      b: b ? {
        x: r3(b.x),
        y: r3(b.y),
        z: r3(b.z),
        st: b.state,
        h: b.holderId,
        cb: b.isChance ? 1 : 0,
        sk: b.isSpike ? 1 : 0,
        sp: b.specialType
      } : null
    };
  }

  function handleGuestNetworkEvent(ev) {
    if (!ev || !ev.type) return;

    if (ev.type === 'banner') {
      showBanner(ev.text, ev.subtext || '', ev.color || '#38bdf8', ev.duration || 1.6, true);
    } else if (ev.type === 'popup') {
      addPopup(ev.x, ev.y, ev.z, ev.text, ev.color || '#ffffff', ev.size || 18, true);
    } else if (ev.type === 'particles') {
      spawnParticles(ev.x, ev.y, ev.z, ev.count || 12, ev.color || '#ffffff', ev.speed || 0.9, ev.size || 4, {
        shape: ev.shape || 'circle',
        fromNet: true
      });
    } else if (ev.type === 'shockwave') {
      spawnShockwave(ev.x, ev.y, ev.z, ev.color || '#38bdf8', ev.maxRadius || 0.35, ev.duration || 0.35, ev.groundOnly !== false, true);
    } else if (ev.type === 'lightning') {
      spawnLightningBolt(ev.x1, ev.y1, ev.z1, ev.x2, ev.y2, ev.z2, ev.color || '#67e8f9', ev.life || 0.24, true);
    } else if (ev.type === 'flash') {
      triggerScreenFlash(ev.color || '#ffffff', ev.alpha || 0.35, true);
    } else if (ev.type === 'starline') {
      game.starPass.lines.push({
        x1: ev.x1, y1: ev.y1, z1: ev.z1,
        x2: ev.x2, y2: ev.y2, z2: ev.z2,
        life: ev.life || 1.8, maxLife: ev.maxLife || 1.8
      });
      if (game.starPass.lines.length > 6) game.starPass.lines.shift();
    } else if (ev.type === 'cutin') {
      const sp = SPECIES_TEAMS.find(t => t.id === ev.speciesId) || SPECIES_TEAMS[0];
      sfx.cutin();
      game.cutin = {
        active: true,
        timer: 0.54,
        maxTimer: 0.54,
        teamIdx: ev.teamIdx || 0,
        species: sp,
        onComplete: null
      };
    } else if (ev.type === 'sfx') {
      if (ev.name === 'throwBall') sfx.throwBall(!!ev.arg1, !!ev.arg2);
      else if (ev.name === 'passBall') sfx.passBall();
      else if (ev.name === 'catchBall') sfx.catchBall(!!ev.arg1);
      else if (ev.name === 'hit') {
        sfx.hit(!!ev.arg1);
        game.shakeTime = ev.arg1 ? 0.24 : 0.12;
        game.shakeIntensity = ev.arg1 ? 9 : 4;
      } else if (ev.name === 'slide') sfx.slide();
      else if (ev.name === 'jump') sfx.jump(!!ev.arg1);
      else if (ev.name === 'bounce') sfx.bounce();
      else if (ev.name === 'specialFlame') sfx.specialFlame();
      else if (ev.name === 'specialLightning') sfx.specialLightning();
      else if (ev.name === 'starChime') sfx.specialStarChime(ev.arg1 || 0);
      else if (ev.name === 'specialIceDive') sfx.specialIceDive();
      else if (ev.name === 'nearMiss') sfx.nearMiss();
    }
  }

  // ===========================================================================
  // 3. 온라인 대기실 UI 버튼 이벤트 바인딩
  // ===========================================================================
  function bindOnlineLobbyButtons() {
    const btnSt = document.getElementById('btn-role-student');
    const btnAd = document.getElementById('btn-role-admin');
    if (btnSt) {
      btnSt.addEventListener('click', () => {
        onlineState.role = 'student';
        renderOnlineLobbyUI();
      });
    }
    if (btnAd) {
      btnAd.addEventListener('click', () => {
        onlineState.role = 'admin';
        renderOnlineLobbyUI();
      });
    }

    const btnRoomApply = document.getElementById('btn-online-room-apply');
    if (btnRoomApply) {
      btnRoomApply.addEventListener('click', () => {
        const inputEl = document.getElementById('online-room-code');
        const cleaned = String(inputEl.value || 'WINTER1').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12) || 'WINTER1';
        inputEl.value = cleaned;
        onlineState.roomCode = cleaned;
        onlineState.joined = false;
        onlineState.activeMatch = null;
        window.OnlineClient.switchRoom(cleaned);
        showToast(`방 코드 [${cleaned}] 대기실로 이동했습니다.`, 2000);
      });
    }

    const btnJoin = document.getElementById('btn-online-join');
    if (btnJoin) {
      btnJoin.addEventListener('click', () => {
        const nickInput = document.getElementById('online-nickname');
        const nick = String(nickInput.value || '').trim().slice(0, 12);
        if (!nick) {
          showToast('닉네임을 먼저 입력해 주세요!', 2200);
          nickInput.focus();
          return;
        }
        onlineState.nickname = nick;
        window.OnlineClient.joinStudentLobby();
      });
    }

    const btnLeave = document.getElementById('btn-online-leave');
    if (btnLeave) {
      btnLeave.addEventListener('click', () => {
        window.OnlineClient.leaveStudentLobby();
      });
    }

    const btnAdminMatch = document.getElementById('btn-admin-start-matching');
    if (btnAdminMatch) {
      btnAdminMatch.addEventListener('click', () => {
        const stIdx = Number(document.getElementById('admin-stadium-select').value);
        const formVal = document.getElementById('admin-formation-select').value;
        window.OnlineClient.adminStartMatching(stIdx, formVal);
      });
    }

    const btnAddDemo = document.getElementById('btn-admin-add-demo');
    if (btnAddDemo) {
      btnAddDemo.addEventListener('click', () => {
        window.OnlineClient.adminAddDemo();
      });
    }

    const btnResetRoom = document.getElementById('btn-admin-reset-room');
    if (btnResetRoom) {
      btnResetRoom.addEventListener('click', () => {
        window.OnlineClient.adminResetRoom();
      });
    }
  }

  // ===========================================================================
  // 4. Socket.IO 클라이언트 공개 API (`window.OnlineClient`)
  // ===========================================================================
  window.OnlineClient = {
    init() {
      bindOnlineLobbyButtons();

      if (typeof window.io === 'undefined') {
        onlineState.connected = false;
        renderOnlineLobbyUI();
        return;
      }

      socket = window.io({
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1200,
        reconnectionDelayMax: 5000
      });

      socket.on('connect', () => {
        onlineState.connected = true;
        onlineState.socketId = socket.id;
        socket.emit('room:join', { roomCode: onlineState.roomCode }, () => {
          // 재연결 시 이미 대기실에 입장한 학생이었다면 자동 재등록
          if (onlineState.joined && onlineState.nickname && game.phase === 'setup') {
            window.OnlineClient.joinStudentLobby(true);
          }
          renderOnlineLobbyUI();
        });
      });

      socket.on('disconnect', () => {
        onlineState.connected = false;
        renderOnlineLobbyUI();
      });

      socket.on('connect_error', () => {
        onlineState.connected = false;
        renderOnlineLobbyUI();
      });

      // 대기실 & 대진표 실시간 동기화
      socket.on('room:state', (state) => {
        if (!state || state.roomCode !== onlineState.roomCode) return;
        onlineState.roster = Array.isArray(state.roster) ? state.roster : [];
        onlineState.matches = Array.isArray(state.matches) ? state.matches : [];
        if (selectedMode === 'online') {
          renderOnlineLobbyUI();
        }
      });

      // 관리자가 매칭을 시작해 나에게 1:1 경기가 배정됨!
      socket.on('match:assigned', ({ match, mySide }) => {
        if (!match) return;
        finishReportedMatchId = null;
        onlineState.activeMatch = match;
        onlineState.mySide = mySide === 1 ? 1 : 0;
        selectedMode = 'online';

        const ballName = (BALL_STYLES[match.ballIdx] || BALL_STYLES[0]).name;
        const sideLabel = onlineState.mySide === 0 ? '왼쪽(호스트)' : '오른쪽(게스트)';
        showToast(`⚔️ 매칭 성사! ${match.hostName} VS ${match.guestName} · ${sideLabel} · 공: ${ballName}`, 3400);
        startMatch();
      });

      // 홀수 인원 부전승 안내
      socket.on('match:bye', ({ message }) => {
        showToast(message || '인원이 홀수여서 이번 라운드는 부전승 대기입니다.', 3600);
      });

      // 관리자가 방을 초기화해 대기실로 강제 복귀
      socket.on('match:force_lobby', () => {
        showToast('관리자가 대기실을 초기화하여 대기실로 복귀합니다.', 2600);
        openMenuModal(true);
      });

      // [호스트 수신] 게스트의 실시간 키 입력 누적
      socket.on('match:guest_input', ({ matchId, input }) => {
        if (!isOnlineHost() || !onlineState.activeMatch || onlineState.activeMatch.matchId !== matchId || !input) return;
        remoteInput.ix = Number(input.ix) || 0;
        remoteInput.iy = Number(input.iy) || 0;
        remoteInput.spaceDown = !!input.sd;
        if (input.sp) remoteInput.spacePressed = true;
        if (input.sr) remoteInput.spaceReleased = true;
        if (input.jp) remoteInput.jumpPressed = true;
        if (input.cp) remoteInput.cPressed = true;
        if (input.fp) remoteInput.fPressed = true;
      });

      // [게스트 수신] 호스트의 압축 상태 스냅샷
      socket.on('match:state_sync', ({ matchId, snapshot }) => {
        if (!isOnlineGuest() || !onlineState.activeMatch || onlineState.activeMatch.matchId !== matchId || !snapshot) return;
        game.guestTargetSnapshot = snapshot;
      });

      // [게스트 수신] 호스트의 연출/사운드 이벤트
      socket.on('match:event', ({ matchId, event }) => {
        if (!isOnlineGuest() || !onlineState.activeMatch || onlineState.activeMatch.matchId !== matchId) return;
        handleGuestNetworkEvent(event);
      });

      // [게스트/양쪽 수신] 서버 확정 경기 종료
      socket.on('match:ended', ({ matchId, winnerSide, winnerName, stats }) => {
        if (!onlineState.activeMatch || onlineState.activeMatch.matchId !== matchId) return;
        if (game.phase === 'gameover') return;
        game.phase = 'gameover';
        game.starPass.active = false;
        game.diving.active = false;
        onMatchEndedUI(winnerSide, { winnerName, stats });
      });

      // 상대 이탈(기권승)
      socket.on('match:opponent_left', ({ matchId, message }) => {
        if (!onlineState.activeMatch || onlineState.activeMatch.matchId !== matchId) return;
        if (game.phase === 'gameover') return;
        game.phase = 'gameover';
        game.starPass.active = false;
        game.diving.active = false;
        const mySide = onlineState.mySide;
        showToast(message || '상대방이 나가 기권승 처리되었습니다!', 3400);
        onMatchEndedUI(mySide, {
          forfeit: true,
          customMessage: message || '상대 선수가 접속을 종료하여 기권승으로 처리되었습니다!'
        });
      });

      renderOnlineLobbyUI();
    },

    switchRoom(roomCode) {
      if (!socket || !onlineState.connected) {
        renderOnlineLobbyUI();
        return;
      }
      socket.emit('room:join', { roomCode }, (res) => {
        if (res && res.ok && res.state) {
          onlineState.roster = res.state.roster || [];
          onlineState.matches = res.state.matches || [];
          renderOnlineLobbyUI();
        }
      });
    },

    joinStudentLobby(silent = false) {
      if (!socket || !onlineState.connected) {
        showToast('서버에 연결 중입니다. 잠시 후 다시 눌러 주세요!', 2400);
        return;
      }
      socket.emit('student:join_lobby', {
        roomCode: onlineState.roomCode,
        nickname: onlineState.nickname,
        teamIdx: onlineState.selectedTeamIdx
      }, (res) => {
        if (res && res.ok) {
          onlineState.joined = true;
          renderOnlineLobbyUI();
          if (!silent) showToast(`🐧 [${onlineState.nickname}] 대기실에 입장했습니다!`, 2000);
        } else {
          showToast((res && res.error) || '대기실 입장에 실패했습니다.', 2400);
        }
      });
    },

    leaveStudentLobby() {
      onlineState.joined = false;
      onlineState.activeMatch = null;
      if (socket && onlineState.connected) {
        socket.emit('student:leave_lobby', { roomCode: onlineState.roomCode });
      }
      renderOnlineLobbyUI();
      showToast('대기실에서 나갔습니다.', 1800);
    },

    returnToLobby() {
      if (socket && onlineState.connected && onlineState.joined) {
        socket.emit('student:return_lobby', {
          roomCode: onlineState.roomCode,
          teamIdx: onlineState.selectedTeamIdx
        });
      }
    },

    adminAddDemo() {
      if (!socket || !onlineState.connected) {
        showToast('서버 연결 후 이용해 주세요.', 2200);
        return;
      }
      socket.emit('admin:add_demo', { roomCode: onlineState.roomCode }, (res) => {
        if (res && res.ok) {
          showToast(`테스트 학생 [${res.name} (봇)] 추가 완료!`, 1800);
        }
      });
    },

    adminStartMatching(stadiumIdx, formation) {
      if (!socket || !onlineState.connected) {
        showToast('서버 연결 후 이용해 주세요.', 2200);
        return;
      }
      socket.emit('admin:start_matching', {
        roomCode: onlineState.roomCode,
        stadiumIdx,
        formation
      }, (res) => {
        if (res && res.ok) {
          const oddMsg = res.hasBye ? ' (홀수 1명 부전승 대기)' : '';
          showToast(`🎲 총 ${res.pairCount}개 1:1 매칭 완료! 랜덤 공 배정 후 경기 시작!${oddMsg}`, 3200);
        } else {
          showToast((res && res.error) || '매칭을 시작할 수 없습니다.', 2600);
        }
      });
    },

    adminResetRoom() {
      if (!socket || !onlineState.connected) return;
      socket.emit('admin:reset_room', { roomCode: onlineState.roomCode }, () => {
        showToast('🔄 대기실과 대진표를 초기화했습니다.', 2200);
      });
    },

    // [호스트 -> 서버 -> 게스트] 25Hz 주기적 상태 스냅샷 전송
    sendHostSnapshotTick(dt) {
      if (!socket || !onlineState.connected || !isOnlineHost() || !onlineState.activeMatch) return;
      hostSyncAccum += dt;
      if (hostSyncAccum < 0.04) return;
      hostSyncAccum = 0;

      socket.emit('match:state_sync', {
        matchId: onlineState.activeMatch.matchId,
        snapshot: buildHostSnapshot()
      });
    },

    // [호스트 -> 서버 -> 게스트] 사운드·이펙트·컷인 단발 이벤트 전송
    sendMatchEvent(event) {
      if (!socket || !onlineState.connected || !isOnlineHost() || !onlineState.activeMatch) return;
      socket.emit('match:event', {
        matchId: onlineState.activeMatch.matchId,
        event
      });
    },

    // [게스트 -> 서버 -> 호스트] 키 입력 실시간 전송 (1회성 트리거 즉시 발송)
    sendGuestInputTick(inp) {
      if (!socket || !onlineState.connected || !isOnlineGuest() || !onlineState.activeMatch) return;
      const hasTrigger = inp.spacePressed || inp.spaceReleased || inp.jumpPressed || inp.cPressed || inp.fPressed;
      const sig = `${inp.ix},${inp.iy},${inp.spaceDown ? 1 : 0}`;

      guestInputAccum += 0.016;
      if (!hasTrigger && sig === lastGuestInputSig && guestInputAccum < 0.08) return;

      lastGuestInputSig = sig;
      guestInputAccum = 0;
      socket.emit('match:guest_input', {
        matchId: onlineState.activeMatch.matchId,
        input: {
          ix: inp.ix,
          iy: inp.iy,
          sd: inp.spaceDown ? 1 : 0,
          sp: inp.spacePressed ? 1 : 0,
          sr: inp.spaceReleased ? 1 : 0,
          jp: inp.jumpPressed ? 1 : 0,
          cp: inp.cPressed ? 1 : 0,
          fp: inp.fPressed ? 1 : 0
        }
      });
    },

    // [호스트/봇전 -> 서버] 경기 종료 결과 보고
    reportMatchFinish(winnerSide, stats) {
      if (!socket || !onlineState.connected || !onlineState.activeMatch) return;
      const matchId = onlineState.activeMatch.matchId;
      if (finishReportedMatchId === matchId) return;
      finishReportedMatchId = matchId;

      socket.emit('match:finish', {
        matchId,
        winnerSide,
        stats
      });
    }
  };
})();