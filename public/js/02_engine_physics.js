/**
 * =============================================================================
 * 펭귄 피구 (Penguin Dodgeball) - 파트 3: 2.5D 피구 물리, 5:5 선외야 규칙, 4대 필살기, AI
 * - 오프라인 싱글/토너먼트, 온라인 봇전, 실시간 1:1 온라인(호스트 권위 + 게스트 보간) 완벽 지원
 * - 점프 스파이크(선차징 점프 · 정점 저스트 스파이크 · 체공 보정 · 급강하 각도)
 * - 파이팅 게이지 + 컷인 + 4대 필살기(불꽃슛 · 번개슛 · 슈퍼 스타 패스 · 고공 다이빙 슛)
 * =============================================================================
 */

// =============================================================================
// 1. 온라인 이벤트 중계 헬퍼 (호스트 -> 게스트 효과음/이펙트 동기화)
// =============================================================================
function emitNetEvent(type, data = {}) {
  if (isOnlineHost() && window.OnlineClient && typeof window.OnlineClient.sendMatchEvent === 'function') {
    window.OnlineClient.sendMatchEvent({ type, ...data });
  }
}

// =============================================================================
// 2. 엔티티 생성 & 경기 초기화
// =============================================================================
function createPenguin(id, teamIdx, role, x, y, isInitialOutfielder = false, outfieldSlot = 0, nick = '펭귄') {
  return {
    id,
    nick,
    team: teamIdx,
    role,
    isInitialOutfielder,
    outfieldSlot,
    x, y, z: 0,
    vx: 0, vy: 0, vz: 0,
    recoilVx: 0, recoilVy: 0,
    facing: teamIdx === 0 ? 1 : -1,
    state: 'idle',
    stateTimer: 0,
    animPhase: Math.random() * Math.PI * 2,
    catchTimer: 0,
    catchDuration: 0.30,
    catchCooldown: 0,
    slideTimer: 0,
    slideCooldown: 0,
    slideDirX: 0,
    slideDirY: 0,
    hitTimer: 0,
    stunTimer: 0,
    invulnTimer: 0,
    nearMissCooldown: 0,
    hasChanceBall: false,
    matchOuts: 0,
    matchCatches: 0,
    matchSpecials: 0,
    aiTimer: 0.4 + Math.random() * 0.6,
    aiTargetX: x,
    aiTargetY: y,
    aiThrowWait: 0
  };
}

function createBall() {
  return {
    x: 0, y: 0.5, z: 0.20,
    vx: 0, vy: 0, vz: 0,
    state: 'jumpball',
    holderId: null,
    ownerTeam: -1,
    passerId: null,
    passTargetId: null,
    passIgnoreTimer: 0,
    isChance: false,
    isSpike: false,
    specialType: null, // null | 'flame' | 'lightning' | 'star' | 'diving'
    flameBoosted: false,
    zigTime: 0,
    zigBaseVx: 0,
    zigBaseVy: 0,
    nearMissChecked: {},
    live: false,
    trail: [],
    spin: 0,
    looseStuckTimer: 0
  };
}

function getOutfieldSlotPos(teamIdx, slotIndex) {
  const bMid = getOutfieldBounds(0.5);
  const bTop = getOutfieldBounds(0.0);
  const bBot = getOutfieldBounds(1.0);
  const sideSign = teamIdx === 0 ? 1 : -1;
  const sideX = sideSign * ((bMid.innerX + bMid.outerX) * 0.5);
  const topY = (bTop.topInnerY + bTop.topOuterY) * 0.5;
  const botY = (bBot.botInnerY + bBot.botOuterY) * 0.5;

  if (selectedFormation === 'sides') {
    const ys = [0.50, 0.24, 0.76, 0.36, 0.64];
    return { x: sideX, y: ys[slotIndex % ys.length] };
  }
  if (selectedFormation === 'topbottom') {
    const pts = [
      { x: sideSign * 0.52, y: topY },
      { x: sideSign * 0.52, y: botY },
      { x: sideSign * 0.26, y: topY },
      { x: sideSign * 0.78, y: botY },
      { x: sideX, y: 0.50 }
    ];
    return pts[slotIndex % pts.length];
  }
  // balanced (상·하·좌·우 균형 - 기본)
  const pts = [
    { x: sideX, y: 0.50 },
    { x: sideSign * 0.52, y: topY },
    { x: sideSign * 0.52, y: botY },
    { x: sideX, y: 0.22 },
    { x: sideX, y: 0.78 }
  ];
  return pts[slotIndex % pts.length];
}

function startMatch() {
  sfx.init();
  if (selectedMode === 'tournament') {
    if (!tournament.active) initTournamentState();
    applyCurrentTournamentRoundSettings();
  } else if (selectedMode === 'online' && onlineState.activeMatch) {
    tournament.active = false;
    tournament.isChampion = false;
    const m = onlineState.activeMatch;
    selectedPlayerTeamIdx = m.hostTeamIdx;
    selectedAITeamIdx = m.guestTeamIdx;
    selectedStadiumIdx = m.stadiumIdx;
    selectedBallIdx = m.ballIdx;
    selectedFormation = m.formation || 'balanced';
    selectedDifficulty = 'normal';
  } else {
    tournament.active = false;
    tournament.isChampion = false;
  }

  game.matchToken++;
  game.phase = 'jumpball';
  game.time = 0;
  game.hitstop = 0;
  game.shakeTime = 0;
  game.screenFlash.alpha = 0;
  game.particles = [];
  game.popups = [];
  game.shockwaves = [];
  game.lightningBolts = [];
  game.confetti = [];
  game.guestTargetSnapshot = null;
  game.chargeStates = [
    { active: false, time: 0 },
    { active: false, time: 0 }
  ];
  game.cutin = { active: false, timer: 0, maxTimer: 0.54, teamIdx: 0, species: null, onComplete: null };
  game.starPass = { active: false, team: 0, timer: 0, chains: 0, maxChains: 5, lines: [], currentHolderId: null };
  game.diving = { active: false, penguinId: null, team: 0, phase: 'rise', timer: 0, targetX: 0.5, targetY: 0.5 };

  // 원격 입력 초기화
  remoteInput.ix = 0; remoteInput.iy = 0;
  remoteInput.spaceDown = false; remoteInput.spacePressed = false; remoteInput.spaceReleased = false;
  remoteInput.jumpPressed = false; remoteInput.cPressed = false; remoteInput.fPressed = false;

  game.teams[0] = { info: SPECIES_TEAMS[selectedPlayerTeamIdx], initialOutfielderUsed: false, outsScored: 0, catches: 0, chanceOuts: 0, specialsUsed: 0, gauge: 0 };
  game.teams[1] = { info: SPECIES_TEAMS[selectedAITeamIdx], initialOutfielderUsed: false, outsScored: 0, catches: 0, chanceOuts: 0, specialsUsed: 0, gauge: 0 };

  game.penguins = [];

  // 왼쪽 팀 (Team 0): 내야 4 + 선외야 1
  const pInPos = [
    { x: -0.15, y: 0.50 },
    { x: -0.50, y: 0.26 },
    { x: -0.50, y: 0.74 },
    { x: -0.80, y: 0.50 }
  ];
  pInPos.forEach((pos, i) => {
    game.penguins.push(createPenguin(`p_${i}`, 0, 'infield', pos.x, pos.y, false, i, PENGUIN_NICKNAMES[i]));
  });
  const pSubPos = getOutfieldSlotPos(0, 0);
  game.penguins.push(createPenguin('p_sub', 0, 'outfield', pSubPos.x, pSubPos.y, true, 0, PENGUIN_NICKNAMES[4]));

  // 오른쪽 팀 (Team 1): 내야 4 + 선외야 1
  const aiInPos = [
    { x: 0.15, y: 0.50 },
    { x: 0.50, y: 0.26 },
    { x: 0.50, y: 0.74 },
    { x: 0.80, y: 0.50 }
  ];
  aiInPos.forEach((pos, i) => {
    game.penguins.push(createPenguin(`ai_${i}`, 1, 'infield', pos.x, pos.y, false, i, PENGUIN_NICKNAMES[i]));
  });
  const aiSubPos = getOutfieldSlotPos(1, 0);
  game.penguins.push(createPenguin('ai_sub', 1, 'outfield', aiSubPos.x, aiSubPos.y, true, 0, PENGUIN_NICKNAMES[4]));

  game.controlledIds = ['p_0', 'ai_0'];
  game.ball = createBall();
  game.ball.x = 0;
  game.ball.y = 0.50;
  game.ball.z = 0.26;
  game.ball.vz = 2.10;
  game.ball.state = 'jumpball';

  game.referee = { x: 0, y: 0.44, z: 0, phase: 'toss', timer: 0 };

  if (tournament.active) {
    const rName = tournament.roundNames[tournament.round];
    const opp = SPECIES_TEAMS[selectedAITeamIdx];
    showBanner(`🏆 토너먼트 ${rName}`, `VS ${opp.icon} ${opp.name}팀 · X 키로 점프볼!`, '#facc15', 2.4);
  } else if (selectedMode === 'online' && onlineState.activeMatch) {
    const m = onlineState.activeMatch;
    const ballName = (BALL_STYLES[m.ballIdx] || BALL_STYLES[0]).name;
    const sideText = onlineState.mySide === 0 ? '왼쪽 팀 (호스트)' : '오른쪽 팀 (게스트)';
    showBanner(
      `🌐 ${m.hostName} VS ${m.guestName}`,
      `내 진영: ${sideText} · 랜덤 공: ${ballName} · X 점프볼!`,
      '#c4b5fd',
      2.8
    );
  } else {
    showBanner('점프볼!', 'X 키로 점프해 공을 먼저 잡으세요!', '#38bdf8', 2.0);
  }

  sfx.whistle();
  if (typeof updateHUD === 'function') updateHUD();

  const setupModal = document.getElementById('setup-modal');
  const goModal = document.getElementById('gameover-modal');
  if (setupModal) setupModal.classList.add('hidden');
  if (goModal) goModal.classList.add('hidden');
}

// =============================================================================
// 3. VFX, 게이지, 조준, 영역 경계 및 외야 모서리 경유 이동
// =============================================================================
function showBanner(text, subtext = '', color = '#38bdf8', duration = 1.6, fromNet = false) {
  game.banner = { text, subtext, color, timer: duration, maxTimer: duration };
  if (!fromNet) emitNetEvent('banner', { text, subtext, color, duration });
}

function addPopup(x, y, z, text, color = '#ffffff', size = 18, fromNet = false) {
  game.popups.push({ x, y, z, text, color, size, life: 1.05, maxLife: 1.05 });
  if (!fromNet) emitNetEvent('popup', { x, y, z, text, color, size });
}

function spawnParticles(x, y, z, count, color, speed = 0.75, size = 4, opts = {}) {
  const shape = opts.shape || 'circle';
  const grav = opts.gravity !== undefined ? opts.gravity : 2.5;
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.28 + Math.random() * 0.72) * speed;
    game.particles.push({
      x, y, z,
      vx: Math.cos(ang) * spd + (opts.biasVx || 0),
      vy: Math.sin(ang) * spd * 0.65 + (opts.biasVy || 0),
      vz: (opts.vzMin !== undefined ? opts.vzMin : 0.35) + Math.random() * (opts.vzSpread !== undefined ? opts.vzSpread : 0.9),
      color: Array.isArray(color) ? color[i % color.length] : color,
      size: size * (0.65 + Math.random() * 0.7),
      shape,
      gravity: grav,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 10,
      life: (opts.life || 0.42) * (0.65 + Math.random() * 0.5),
      maxLife: opts.life || 0.55
    });
  }
  if (!opts.fromNet && count >= 10) {
    emitNetEvent('particles', { x, y, z, count: Math.min(20, count), color, speed, size, shape });
  }
}

function spawnShockwave(x, y, z, color, maxRadius = 0.35, duration = 0.35, groundOnly = true, fromNet = false) {
  game.shockwaves.push({
    x, y, z, color, maxRadius,
    life: duration, maxLife: duration, groundOnly
  });
  if (!fromNet) emitNetEvent('shockwave', { x, y, z, color, maxRadius, duration, groundOnly });
}

function spawnLightningBolt(x1, y1, z1, x2, y2, z2, color = '#67e8f9', life = 0.24, fromNet = false) {
  const pts = [{ x: x1, y: y1, z: z1 }];
  const segs = 6;
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    pts.push({
      x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 0.08,
      y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 0.08,
      z: z1 + (z2 - z1) * t + (Math.random() - 0.5) * 0.09
    });
  }
  pts.push({ x: x2, y: y2, z: z2 });
  game.lightningBolts.push({ pts, color, life, maxLife: life });
  if (!fromNet) emitNetEvent('lightning', { x1, y1, z1, x2, y2, z2, color, life });
}

function triggerScreenFlash(color = '#ffffff', alpha = 0.45, fromNet = false) {
  game.screenFlash.color = color;
  game.screenFlash.alpha = Math.max(game.screenFlash.alpha, alpha);
  if (!fromNet) emitNetEvent('flash', { color, alpha });
}

function addGauge(teamIdx, amount, reasonPopup = null, p = null) {
  if (teamIdx !== 0 && teamIdx !== 1) return;
  const t = game.teams[teamIdx];
  const mul = (teamIdx === 1 && !isRealOnlineMatch()) ? DIFFICULTIES[selectedDifficulty].gaugeMul : 1.0;
  const prev = t.gauge;
  t.gauge = Math.min(100, t.gauge + amount * mul);

  if (reasonPopup && p) {
    addPopup(p.x, p.y, p.z + 0.44, reasonPopup, '#fde047', 16);
  }
  if (prev < 100 && t.gauge >= 100) {
    if (teamIdx === 0) {
      showBanner(`⚡ ${t.info.specialName} 준비 완료!`, '공을 들고 [F] 키를 눌러 필살기를 발동하세요!', t.info.specialGlow, 2.0, true);
    } else if (isRealOnlineMatch()) {
      emitNetEvent('banner', {
        text: `⚡ ${t.info.specialName} 준비 완료!`,
        subtext: '공을 들고 [F] 키를 눌러 필살기를 발동하세요!',
        color: t.info.specialGlow,
        duration: 2.0
      });
    }
    sfx.specialStarChime(4);
    emitNetEvent('sfx', { name: 'starChime', arg1: 4 });
  }
  if (typeof updateHUD === 'function') updateHUD();
}

function getInfielders(teamIdx) {
  return game.penguins.filter(p => p.team === teamIdx && p.role === 'infield');
}

function getOutfielders(teamIdx) {
  return game.penguins.filter(p => p.team === teamIdx && p.role === 'outfield');
}

function findBestTarget(thrower, aimX = 0, aimY = 0) {
  const enemies = getInfielders(1 - thrower.team);
  if (enemies.length === 0) return null;

  let best = null;
  let bestScore = Infinity;
  const hasAim = Math.hypot(aimX, aimY) > 0.1;
  for (const e of enemies) {
    const dx = e.x - thrower.x;
    const dy = e.y - thrower.y;
    const dist = Math.hypot(dx, dy);
    let anglePenalty = 0;
    if (hasAim) {
      const dot = (dx * aimX + dy * aimY) / (dist * Math.hypot(aimX, aimY) + 0.0001);
      anglePenalty = (1 - dot) * 1.45;
    }
    const score = dist + anglePenalty;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

function findBestPassTarget(passer, aimX = 0, aimY = 0) {
  const teammates = game.penguins.filter(t => t.team === passer.team && t.id !== passer.id && t.hitTimer <= 0);
  if (teammates.length === 0) return null;

  const hasAim = Math.hypot(aimX, aimY) > 0.1;
  let best = null;
  let bestScore = -Infinity;

  for (const t of teammates) {
    const dx = t.x - passer.x;
    const dy = t.y - passer.y;
    const dist = Math.hypot(dx, dy) + 0.001;
    let score = 0;
    if (t.role !== passer.role) score += 1.1;
    if (hasAim) {
      const dot = (dx * aimX + dy * aimY) / (dist * Math.hypot(aimX, aimY));
      score += dot * 2.4;
    } else {
      score += Math.min(1.0, dist * 0.45);
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function isPeakSweetSpot(p) {
  return p.z > 0.21 && Math.abs(p.vz) < 0.54;
}

/**
 * 임의의 좌표를 해당 팀의 유효한 외야 ㄷ자 통로 안으로 투영합니다.
 */
function clampPointToOutfield(teamIdx, x, y) {
  const b = getOutfieldBounds(y);
  let cx = x;
  let cy = y;

  if (teamIdx === 0) {
    cx = Math.max(0.06, Math.min(b.outerX, cx));
    cy = Math.max(b.topOuterY, Math.min(b.botOuterY, cy));
    if (cx < b.innerX && cy > b.topInnerY && cy < b.botInnerY) {
      const dRight = b.innerX - cx;
      const dTop = cy - b.topInnerY;
      const dBot = b.botInnerY - cy;
      const m = Math.min(dRight, dTop, dBot);
      if (m === dRight) cx = b.innerX;
      else if (m === dTop) cy = b.topInnerY;
      else cy = b.botInnerY;
    }
  } else {
    cx = Math.max(-b.outerX, Math.min(-0.06, cx));
    cy = Math.max(b.topOuterY, Math.min(b.botOuterY, cy));
    if (cx > -b.innerX && cy > b.topInnerY && cy < b.botInnerY) {
      const dLeft = cx - (-b.innerX);
      const dTop = cy - b.topInnerY;
      const dBot = b.botInnerY - cy;
      const m = Math.min(dLeft, dTop, dBot);
      if (m === dLeft) cx = -b.innerX;
      else if (m === dTop) cy = b.topInnerY;
      else cy = b.botInnerY;
    }
  }

  return { x: cx, y: cy };
}

function clampPenguinToZone(p) {
  if (p.role === 'infield') {
    if (p.team === 0) {
      p.x = Math.max(-0.95, Math.min(-0.04, p.x));
    } else {
      p.x = Math.max(0.04, Math.min(0.95, p.x));
    }
    p.y = Math.max(COURT.inMinY, Math.min(COURT.inMaxY, p.y));
  } else {
    const pt = clampPointToOutfield(p.team, p.x, p.y);
    p.x = pt.x;
    p.y = pt.y;
  }
}

/**
 * 축 분리 충돌 처리(Axis-Separated Wall Sliding):
 * 외야 오목 코너에서 X축과 Y축을 분리해 충돌 보정함으로써
 * 코너 끼임 및 좌우 떨림 없이 벽면을 따라 매끄럽게 미끄러져 이동합니다.
 */
function movePenguinWithWallSlide(p, stepX, stepY) {
  if (p.role !== 'outfield') {
    p.x += stepX;
    p.y += stepY;
    clampPenguinToZone(p);
    return;
  }

  const sideSign = p.team === 0 ? 1 : -1;
  const bCur = getOutfieldBounds(p.y);
  const prevX = p.x;
  const prevY = p.y;

  // 1) X축 이동 및 내야 금지 구역 수직벽 슬라이딩
  let nx = prevX + stepX;
  if (sideSign > 0) {
    nx = Math.max(0.06, Math.min(bCur.outerX, nx));
    if (nx < bCur.innerX && prevY > bCur.topInnerY && prevY < bCur.botInnerY) {
      nx = bCur.innerX;
    }
  } else {
    nx = Math.max(-bCur.outerX, Math.min(-0.06, nx));
    if (nx > -bCur.innerX && prevY > bCur.topInnerY && prevY < bCur.botInnerY) {
      nx = -bCur.innerX;
    }
  }

  // 2) Y축 이동 및 내야 금지 구역 수평벽 슬라이딩
  let ny = Math.max(bCur.topOuterY, Math.min(bCur.botOuterY, prevY + stepY));
  const inForbiddenX = sideSign > 0 ? (nx < bCur.innerX) : (nx > -bCur.innerX);
  if (inForbiddenX && ny > bCur.topInnerY && ny < bCur.botInnerY) {
    if (prevY <= bCur.topInnerY) {
      ny = bCur.topInnerY;
    } else if (prevY >= bCur.botInnerY) {
      ny = bCur.botInnerY;
    } else {
      ny = Math.abs(ny - bCur.topInnerY) < Math.abs(ny - bCur.botInnerY)
        ? bCur.topInnerY
        : bCur.botInnerY;
    }
  }

  // 3) 원근 외곽선(y에 따른 outerX 변화) 최종 보정
  const bNew = getOutfieldBounds(ny);
  if (sideSign > 0) {
    nx = Math.max(0.06, Math.min(bNew.outerX, nx));
  } else {
    nx = Math.max(-bNew.outerX, Math.min(-0.06, nx));
  }

  p.x = nx;
  p.y = ny;
}

/**
 * 외야 ㄷ자 통로를 따라 이동할 때의 실제 경로 거리를 계산합니다.
 */
function getOutfieldCorridorDistance(teamIdx, x1, y1, x2, y2) {
  const b = getOutfieldBounds(0.5);
  const sideSign = teamIdx === 0 ? 1 : -1;
  const laneX = sideSign * ((b.innerX + b.outerX) * 0.5);
  const topY = (b.topInnerY + b.topOuterY) * 0.5;
  const botY = (b.botInnerY + b.botOuterY) * 0.5;

  const p1 = clampPointToOutfield(teamIdx, x1, y1);
  const p2 = clampPointToOutfield(teamIdx, x2, y2);

  const onSide1 = sideSign > 0 ? p1.x >= b.innerX : p1.x <= -b.innerX;
  const onSide2 = sideSign > 0 ? p2.x >= b.innerX : p2.x <= -b.innerX;
  const onTop1 = p1.y <= b.topInnerY;
  const onTop2 = p2.y <= b.topInnerY;
  const onBot1 = p1.y >= b.botInnerY;
  const onBot2 = p2.y >= b.botInnerY;

  if ((onSide1 && onSide2) || (onTop1 && onTop2) || (onBot1 && onBot2)) {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
  }
  if ((onTop1 && onSide2) || (onSide1 && onTop2)) {
    return Math.hypot(laneX - p1.x, topY - p1.y) + Math.hypot(p2.x - laneX, p2.y - topY);
  }
  if ((onBot1 && onSide2) || (onSide1 && onBot2)) {
    return Math.hypot(laneX - p1.x, botY - p1.y) + Math.hypot(p2.x - laneX, p2.y - botY);
  }
  const c1Y = onTop1 ? topY : botY;
  const c2Y = onTop2 ? topY : botY;
  return Math.hypot(laneX - p1.x, c1Y - p1.y) + Math.abs(c2Y - c1Y) + Math.hypot(p2.x - laneX, p2.y - c2Y);
}

/**
 * 2단계 직각 코너 경유 + 벽 슬라이딩 + 방향 전환 히스테리시스로
 * 외야 AI가 코너에 걸려 떨지 않고 목표까지 정확히 이동합니다.
 */
function navigateOutfieldToward(p, tx, ty, speed, dt) {
  const b = getOutfieldBounds(p.y);
  const bMid = getOutfieldBounds(0.5);
  const sideSign = p.team === 0 ? 1 : -1;
  const laneX = sideSign * ((bMid.innerX + bMid.outerX) * 0.5);
  const topLaneY = (b.topInnerY + b.topOuterY) * 0.5;
  const botLaneY = (b.botInnerY + b.botOuterY) * 0.5;

  // 목표 좌표를 유효한 외야 ㄷ자 통로 안으로 투영
  const goal = clampPointToOutfield(p.team, tx, ty);

  const pInSideStrict = sideSign > 0 ? p.x >= b.innerX : p.x <= -b.innerX;
  const gInSideStrict = sideSign > 0 ? goal.x >= b.innerX : goal.x <= -b.innerX;
  const pInTopStrict = p.y <= b.topInnerY;
  const gInTopStrict = goal.y <= b.topInnerY;
  const pInBotStrict = p.y >= b.botInnerY;
  const gInBotStrict = goal.y >= b.botInnerY;

  // 같은 볼록 직선 통로(상단 / 하단 / 사이드)를 공유할 때만 직선 이동
  const canGoDirect =
    (pInSideStrict && gInSideStrict) ||
    (pInTopStrict && gInTopStrict) ||
    (pInBotStrict && gInBotStrict);

  let wx = goal.x;
  let wy = goal.y;

  if (!canGoDirect) {
    if (pInTopStrict && !pInSideStrict) {
      // 상단 레인 -> 사이드 코너까지 완전히 진입
      wx = laneX;
      wy = topLaneY;
    } else if (pInBotStrict && !pInSideStrict) {
      // 하단 레인 -> 사이드 코너까지 완전히 진입
      wx = laneX;
      wy = botLaneY;
    } else {
      // 사이드 레인 -> 목표가 상단이면 상단 코너, 하단이면 하단 코너로 수직 이동
      wx = laneX;
      wy = gInTopStrict ? topLaneY : botLaneY;
    }
  }

  const dx = wx - p.x;
  const dy = wy - p.y;
  const d = Math.hypot(dx, dy);

  if (d > 0.022) {
    const step = Math.min(d, speed * dt);
    movePenguinWithWallSlide(p, (dx / d) * step, (dy / d) * step);
    // 방향 전환 히스테리시스: 미세 떨림으로 좌우가 번갈아 뒤집히는 현상 방지
    if (Math.abs(dx) > 0.06) {
      p.facing = dx > 0 ? 1 : -1;
    }
    p.state = 'walk';
  } else {
    p.state = 'idle';
    p.facing = p.team === 0 ? -1 : 1;
  }
}

/**
 * 중앙선(-0.02~+0.02) 및 내야선~외야선 경계 틈새 사각지대를 완전히 제거한
 * 팀별 외야 루즈볼 인식 판정입니다.
 */
function isOutfieldBallForTeam(teamIdx, b) {
  if (teamIdx === 0) {
    return b.x >= 0 && (b.x >= 0.93 || b.y <= 0.06 || b.y >= 0.94);
  }
  return b.x < 0 && (b.x <= -0.93 || b.y <= 0.06 || b.y >= 0.94);
}

/**
 * 직선 거리가 아닌 실제 ㄷ자 외야 통로 이동 거리를 기준으로
 * 가장 빨리 공에 도달할 수 있는 외야수 1마리를 선정합니다.
 */
function isClosestOutfielderForBall(p, b) {
  const ctrlId = game.controlledIds[p.team];
  const outs = getOutfielders(p.team).filter(
    o => o.hitTimer <= 0 && o.stunTimer <= 0 && o.id !== ctrlId
  );
  if (outs.length === 0) return false;

  let closest = outs[0];
  let minD = getOutfieldCorridorDistance(p.team, closest.x, closest.y, b.x, b.y);
  for (let i = 1; i < outs.length; i++) {
    const d = getOutfieldCorridorDistance(p.team, outs[i].x, outs[i].y, b.x, b.y);
    if (d < minD) {
      minD = d;
      closest = outs[i];
    }
  }
  return closest.id === p.id;
}

// =============================================================================
// 4. 액션: 투구, 점프 스파이크, 하이 패스, 캐치, 배치기, 4대 종족 필살기
// =============================================================================
function throwBall(p, powerRatio = 0.5, aimX = 0, aimY = 0, opts = {}) {
  const b = game.ball;
  if (b.holderId !== p.id && !opts.forceFromStarPass) return;

  const spStats = game.teams[p.team].info.stats;
  const isChance = p.hasChanceBall || !!opts.forceChance;
  const isJumpShot = (p.z > 0.08) && !opts.specialType;
  const isSweetSpike = isJumpShot && (opts.isSweetSpike || isPeakSweetSpot(p));
  const effectivePower = isSweetSpike ? 1.0 : powerRatio;

  const target = opts.explicitTarget || findBestTarget(p, aimX, aimY);
  let dirX = p.team === 0 ? 1 : -1;
  let dirY = aimY * 0.35;
  let targetDist = 1.0;

  if (target) {
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    targetDist = Math.hypot(dx, dy) || 1;
    dirX = dx / targetDist;
    dirY = dy / targetDist;
    p.facing = dx >= 0 ? 1 : -1;
  }

  let baseSpeed = (1.42 + effectivePower * 0.56) * spStats.throwPower;
  if (isJumpShot) baseSpeed *= (isSweetSpike ? 1.26 : 1.15);
  if (isChance) baseSpeed *= 1.32;

  const specialType = opts.specialType || null;
  if (specialType === 'flame') baseSpeed = 2.05 * spStats.throwPower;
  else if (specialType === 'lightning') baseSpeed = 2.22 * spStats.throwPower;
  else if (specialType === 'star') baseSpeed = (2.15 + Math.min(3, opts.starChains || 1) * 0.22);
  else if (specialType === 'diving') baseSpeed = 2.65;

  b.state = 'thrown';
  b.holderId = null;
  b.ownerTeam = p.team;
  b.passerId = p.id;
  b.passTargetId = null;
  b.passIgnoreTimer = 0.25;
  b.live = true;
  b.isChance = isChance;
  b.isSpike = isJumpShot || specialType === 'diving';
  b.specialType = specialType;
  b.flameBoosted = false;
  b.zigTime = 0;
  b.nearMissChecked = {};

  b.x = p.x + p.facing * 0.06;
  b.y = p.y;
  b.z = p.z + 0.16;
  b.vx = dirX * baseSpeed;
  b.vy = dirY * baseSpeed;
  b.zigBaseVx = b.vx;
  b.zigBaseVy = b.vy;

  if (specialType === 'diving') {
    const tFlight = Math.max(0.18, targetDist / baseSpeed);
    b.vz = (0.14 - b.z) / tFlight;
  } else if (isJumpShot) {
    const tFlight = Math.max(0.22, targetDist / baseSpeed);
    const grav = COURT.gravity * (isChance ? 0.32 : 0.55);
    b.vz = (0.15 - b.z + 0.5 * grav * tFlight * tFlight) / tFlight;
    b.vz = Math.min(-0.18, Math.max(-1.6, b.vz));
  } else if (specialType === 'flame' || specialType === 'lightning' || specialType === 'star') {
    b.vz = 0.12;
  } else {
    b.vz = isChance ? 0.22 : 0.42;
  }

  b.trail = [];
  p.hasChanceBall = false;
  p.state = 'throw';
  p.stateTimer = 0.30;

  if (specialType === 'flame') {
    sfx.specialFlame();
    emitNetEvent('sfx', { name: 'specialFlame' });
    addPopup(p.x, p.y, p.z + 0.46, '🔥 불꽃슛!!', '#fb923c', 22);
    spawnParticles(p.x, p.y, p.z + 0.18, 28, ['#f97316', '#fde047', '#ef4444'], 1.35, 6);
    spawnShockwave(p.x, p.y, p.z + 0.15, '#f97316', 0.32, 0.32, false);
    game.shakeTime = 0.22; game.shakeIntensity = 7;
  } else if (specialType === 'lightning') {
    sfx.specialLightning();
    emitNetEvent('sfx', { name: 'specialLightning' });
    addPopup(p.x, p.y, p.z + 0.46, '⚡ 번개슛!!', '#facc15', 22);
    spawnParticles(p.x, p.y, p.z + 0.18, 26, ['#facc15', '#67e8f9', '#ffffff'], 1.4, 5, { shape: 'spark' });
    triggerScreenFlash('#e0f2fe', 0.35);
    game.shakeTime = 0.20; game.shakeIntensity = 7;
  } else if (specialType === 'star') {
    sfx.throwBall(true, true);
    emitNetEvent('sfx', { name: 'throwBall', arg1: true, arg2: true });
    addPopup(p.x, p.y, p.z + 0.46, `⭐ 스타 슛 (${opts.starChains || 1}연계)!`, '#fde047', 22);
    spawnParticles(p.x, p.y, p.z + 0.18, 28, ['#fde047', '#38bdf8', '#ffffff'], 1.35, 6, { shape: 'star' });
    spawnShockwave(p.x, p.y, p.z + 0.15, '#38bdf8', 0.36, 0.36, false);
    game.shakeTime = 0.22; game.shakeIntensity = 7;
  } else if (specialType === 'diving') {
    sfx.specialIceDive();
    emitNetEvent('sfx', { name: 'specialIceDive' });
    addPopup(p.x, p.y, p.z + 0.42, '❄️ 다이빙 스파이크!!', '#67e8f9', 22);
    spawnParticles(p.x, p.y, p.z + 0.12, 26, ['#67e8f9', '#e0f2fe', '#38bdf8'], 1.3, 5.5, { shape: 'diamond' });
    game.shakeTime = 0.22; game.shakeIntensity = 8;
  } else {
    sfx.throwBall(isChance, isJumpShot);
    emitNetEvent('sfx', { name: 'throwBall', arg1: isChance, arg2: isJumpShot });
    if (isSweetSpike) {
      addPopup(p.x, p.y, p.z + 0.42, isChance ? '⚡ 황금 스파이크!!' : '💥 저스트 스파이크!', '#fde047', 20);
      spawnParticles(p.x, p.y, p.z + 0.18, 18, ['#fde047', '#ffffff', '#38bdf8'], 1.1, 5, { shape: 'spark' });
      spawnShockwave(p.x, p.y, p.z + 0.15, '#fde047', 0.24, 0.26, false);
      game.shakeTime = 0.14; game.shakeIntensity = 5;
    } else if (isChance) {
      addPopup(p.x, p.y, p.z + 0.40, '🔥 찬스볼 슛!', '#fde047', 19);
      spawnParticles(p.x, p.y, p.z + 0.18, 16, '#fde047', 1.0, 5);
      game.shakeTime = 0.14; game.shakeIntensity = 5;
    } else if (isJumpShot) {
      addPopup(p.x, p.y, p.z + 0.36, '점프 스파이크!', '#38bdf8', 16);
      spawnParticles(p.x, p.y, p.z + 0.16, 10, '#7dd3fc', 0.8, 4);
    }
  }
}

function passBall(p, aimX = 0, aimY = 0) {
  const b = game.ball;
  if (b.holderId !== p.id) return;

  const target = findBestPassTarget(p, aimX, aimY);
  if (!target) {
    throwBall(p, 0.4, aimX, aimY);
    return;
  }

  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const dist = Math.hypot(dx, dy) || 0.2;
  const flightTime = Math.max(0.46, Math.min(0.92, dist * 0.56));
  const passGrav = COURT.gravity * 0.68;

  b.state = 'pass';
  b.holderId = null;
  b.ownerTeam = p.team;
  b.passerId = p.id;
  b.passTargetId = target.id;
  b.passIgnoreTimer = 0.35;
  b.live = false;
  b.isChance = p.hasChanceBall;
  b.isSpike = false;
  b.specialType = null;
  b.x = p.x;
  b.y = p.y;
  b.z = p.z + 0.18;
  b.vx = dx / flightTime;
  b.vy = dy / flightTime;
  b.vz = 0.5 * passGrav * flightTime + 0.36;
  b.trail = [];

  p.facing = dx >= 0 ? 1 : -1;
  p.hasChanceBall = false;
  p.state = 'throw';
  p.stateTimer = 0.26;

  sfx.passBall();
  emitNetEvent('sfx', { name: 'passBall' });
  addPopup(p.x, p.y, p.z + 0.36, '하이 패스!', '#6ee7b7', 15);
  spawnParticles(p.x, p.y, p.z + 0.16, 8, '#6ee7b7', 0.55, 3.5);
}

function triggerCatch(p) {
  if (p.catchCooldown > 0 || p.hitTimer > 0 || p.slideTimer > 0 || p.stunTimer > 0) return;
  const win = game.teams[p.team].info.stats.catchWindow;
  p.catchDuration = win;
  p.catchTimer = win;
  p.catchCooldown = 0.54;
  p.state = 'catch';
  p.stateTimer = win;
}

function triggerSlide(p, dx, dy) {
  if (p.slideCooldown > 0 || p.hitTimer > 0 || p.stunTimer > 0 || p.z > 0.05) return;
  let dirX = dx, dirY = dy;
  if (Math.hypot(dirX, dirY) < 0.1) {
    dirX = p.facing;
    dirY = 0;
  } else {
    const len = Math.hypot(dirX, dirY);
    dirX /= len;
    dirY /= len;
  }
  p.slideDirX = dirX;
  p.slideDirY = dirY;
  p.facing = dirX >= 0 ? 1 : -1;
  p.slideTimer = 0.36;
  p.slideCooldown = 1.15;
  p.state = 'slide';
  p.stateTimer = 0.36;
  sfx.slide();
  emitNetEvent('sfx', { name: 'slide' });
  spawnParticles(p.x, p.y, 0.03, 12, ['#e0f2fe', '#ffffff'], 0.72, 4);
}

function triggerSpecial(p) {
  const teamData = game.teams[p.team];
  if (teamData.gauge < 100) return false;
  if (game.ball.state !== 'held' || game.ball.holderId !== p.id) return false;
  if (game.cutin.active || game.starPass.active || game.diving.active) return false;

  teamData.gauge = 0;
  teamData.specialsUsed++;
  p.matchSpecials++;
  game.chargeStates[p.team].active = false;
  game.chargeStates[p.team].time = 0;
  if (typeof updateHUD === 'function') updateHUD();

  const sp = teamData.info;
  sfx.cutin();
  triggerScreenFlash(sp.specialGlow, 0.42);
  emitNetEvent('cutin', { teamIdx: p.team, speciesId: sp.id });

  game.cutin = {
    active: true,
    timer: 0.54,
    maxTimer: 0.54,
    teamIdx: p.team,
    species: sp,
    onComplete: () => executeSpeciesSpecial(p, sp)
  };
  return true;
}

function executeSpeciesSpecial(p, sp) {
  if (game.phase !== 'playing') return;

  if (sp.id === 'emperor') {
    throwBall(p, 1.0, 0, 0, { specialType: 'flame', forceChance: true });
  } else if (sp.id === 'macaroni') {
    throwBall(p, 1.0, 0, 0, { specialType: 'lightning', forceChance: true });
  } else if (sp.id === 'little') {
    startSuperStarPass(p);
  } else if (sp.id === 'adelie') {
    startHighDivingShot(p);
  }
}

function startSuperStarPass(starter) {
  game.starPass = {
    active: true,
    team: starter.team,
    timer: 3.3,
    chains: 0,
    maxChains: 5,
    lines: [],
    currentHolderId: starter.id
  };
  const isHumanStarter = starter.team === 0 || isRealOnlineMatch();
  showBanner(
    '⭐ 슈퍼 스타 패스!',
    isHumanStarter ? '원하는 순간 [Space]로 초고속 스타 슛!' : '쇠푸른펭귄 별빛 연계 공격!',
    '#38bdf8',
    2.2
  );
  launchNextStarPass(starter);
}

function launchNextStarPass(fromP) {
  const sp = game.starPass;
  if (!sp.active) return;

  const mates = game.penguins.filter(t => t.team === sp.team && t.id !== fromP.id && t.hitTimer <= 0);
  if (mates.length === 0 || sp.chains >= sp.maxChains) {
    finishSuperStarPass(fromP);
    return;
  }

  mates.sort((a, b) => Math.hypot(b.x - fromP.x, b.y - fromP.y) - Math.hypot(a.x - fromP.x, a.y - fromP.y));
  const pickPool = mates.slice(0, Math.min(3, mates.length));
  const nextP = pickPool[Math.floor(Math.random() * pickPool.length)];

  const lineObj = { x1: fromP.x, y1: fromP.y, z1: fromP.z + 0.18, x2: nextP.x, y2: nextP.y, z2: nextP.z + 0.18, life: 1.8, maxLife: 1.8 };
  sp.lines.push(lineObj);
  if (sp.lines.length > 6) sp.lines.shift();
  emitNetEvent('starline', lineObj);

  const dx = nextP.x - fromP.x;
  const dy = nextP.y - fromP.y;
  const dist = Math.hypot(dx, dy) || 0.2;
  const speed = 3.15;

  const b = game.ball;
  b.state = 'starpass';
  b.holderId = null;
  b.ownerTeam = sp.team;
  b.passerId = fromP.id;
  b.passTargetId = nextP.id;
  b.passIgnoreTimer = 0.08;
  b.live = false;
  b.specialType = 'star';
  b.x = fromP.x;
  b.y = fromP.y;
  b.z = fromP.z + 0.20;
  b.vx = (dx / dist) * speed;
  b.vy = (dy / dist) * speed;
  b.vz = 0.15;
  b.trail = [];

  fromP.facing = dx >= 0 ? 1 : -1;
  fromP.state = 'throw';
  fromP.stateTimer = 0.22;

  sfx.specialStarChime(sp.chains);
  emitNetEvent('sfx', { name: 'starChime', arg1: sp.chains });
  spawnParticles(fromP.x, fromP.y, fromP.z + 0.2, 12, ['#fde047', '#38bdf8', '#ffffff'], 0.9, 5, { shape: 'star' });
  addPopup(fromP.x, fromP.y, fromP.z + 0.36, `★ ${sp.chains + 1}연계!`, '#fde047', 16);
}

function finishSuperStarPass(shooter) {
  const chains = Math.max(1, game.starPass.chains);
  game.starPass.active = false;
  if (!shooter) return;
  game.controlledIds[shooter.team] = shooter.id;
  throwBall(shooter, 1.0, 0, 0, {
    specialType: 'star',
    forceChance: true,
    forceFromStarPass: true,
    starChains: chains
  });
}

function startHighDivingShot(p) {
  const target = findBestTarget(p, 0, 0);
  game.diving = {
    active: true,
    penguinId: p.id,
    team: p.team,
    phase: 'rise',
    timer: 0.42,
    targetX: target ? target.x : (p.team === 0 ? 0.55 : -0.55),
    targetY: target ? target.y : 0.50
  };
  p.vz = 2.65;
  p.state = 'jump';
  sfx.jump(true);
  emitNetEvent('sfx', { name: 'jump', arg1: true });
  spawnParticles(p.x, p.y, 0.05, 22, ['#67e8f9', '#e0f2fe', '#ffffff'], 1.15, 5, { shape: 'diamond' });
  spawnShockwave(p.x, p.y, 0.02, '#67e8f9', 0.30, 0.36, true);
  showBanner('❄️ 고공 다이빙 슛!', '방향키로 과녁 조준 후 내려꽂기!', '#67e8f9', 1.8);
}

function handlePenguinHit(victim, ball) {
  const wasChance = ball.isChance;
  const wasSpecial = !!ball.specialType;
  const spType = ball.specialType;
  const attackerTeam = ball.ownerTeam;

  victim.hitTimer = 0.78;
  victim.state = 'hit';
  victim.stateTimer = 0.78;
  victim.vx = Math.sign(ball.vx || (victim.team === 0 ? -1 : 1)) * (wasSpecial ? 0.95 : 0.72);
  victim.vy = ball.vy * 0.25;
  victim.vz = wasSpecial ? 1.05 : 0.85;

  if (spType === 'lightning') {
    const nearbyEnemies = getInfielders(victim.team).filter(
      e => e.id !== victim.id && Math.hypot(e.x - victim.x, e.y - victim.y) < 0.48
    );
    for (const ne of nearbyEnemies) {
      ne.stunTimer = 0.48;
      spawnLightningBolt(victim.x, victim.y, victim.z + 0.18, ne.x, ne.y, ne.z + 0.18, '#facc15', 0.32);
      spawnParticles(ne.x, ne.y, ne.z + 0.16, 12, ['#facc15', '#67e8f9'], 0.85, 4, { shape: 'spark' });
      addPopup(ne.x, ne.y, ne.z + 0.38, '⚡ 찌릿!', '#facc15', 16);
    }
    triggerScreenFlash('#e0f2fe', 0.35);
  }

  if (spType === 'diving') {
    spawnShockwave(victim.x, victim.y, 0.03, '#67e8f9', 0.46, 0.45, true);
    spawnParticles(victim.x, victim.y, 0.10, 32, ['#67e8f9', '#e0f2fe', '#ffffff'], 1.4, 6, { shape: 'diamond' });
  }

  if (spType === 'flame') {
    spawnShockwave(victim.x, victim.y, 0.12, '#f97316', 0.48, 0.42, false);
    spawnParticles(victim.x, victim.y, 0.18, 34, ['#f97316', '#fde047', '#ef4444'], 1.5, 6.5);
    triggerScreenFlash('#ffedd5', 0.32);
  }

  ball.live = false;
  ball.isChance = false;
  ball.isSpike = false;
  ball.specialType = null;
  ball.state = 'loose';
  ball.vx = -ball.vx * 0.30;
  ball.vy = (Math.random() - 0.5) * 0.6;
  ball.vz = 1.1;

  sfx.hit(wasChance || wasSpecial);
  emitNetEvent('sfx', { name: 'hit', arg1: wasChance || wasSpecial });
  spawnParticles(victim.x, victim.y, victim.z + 0.16, wasSpecial ? 28 : (wasChance ? 22 : 14), wasChance ? '#fde047' : '#ffffff', 1.15, 5);
  addPopup(victim.x, victim.y, victim.z + 0.44, wasSpecial ? '💥 필살 아웃!!' : (wasChance ? '💥 아웃!!' : '아웃!'), '#fb7185', wasSpecial ? 24 : 20);

  if (wasSpecial || wasChance) {
    game.hitstop = wasSpecial ? 0.085 : 0.06;
    game.shakeTime = wasSpecial ? 0.30 : 0.22;
    game.shakeIntensity = wasSpecial ? 11 : 8;
    if (attackerTeam >= 0 && wasChance) game.teams[attackerTeam].chanceOuts++;
  } else {
    game.shakeTime = 0.12;
    game.shakeIntensity = 4;
  }

  if (attackerTeam >= 0) {
    game.teams[attackerTeam].outsScored++;
    addGauge(attackerTeam, 8);
    const thrower = game.penguins.find(pg => pg.id === ball.passerId);
    if (thrower && thrower.team === attackerTeam) thrower.matchOuts++;
  }
  addGauge(victim.team, 30);

  // 5:5 선외야 교대 규칙
  const teamData = game.teams[victim.team];
  victim.role = 'outfield';
  victim.isInitialOutfielder = false;

  if (!teamData.initialOutfielderUsed) {
    const sub = game.penguins.find(p => p.team === victim.team && p.isInitialOutfielder);
    if (sub) {
      teamData.initialOutfielderUsed = true;
      sub.isInitialOutfielder = false;
      sub.role = 'infield';
      sub.x = victim.team === 0 ? -0.62 : 0.62;
      sub.y = 0.50;
      sub.z = 0.35;
      sub.vz = 0.62;
      sub.invulnTimer = 1.2;
      spawnParticles(sub.x, sub.y, 0.10, 18, teamData.info.accent, 0.95, 5);
      showBanner(
        '선외야 투입! (교대)',
        `${teamData.info.name} 선외야가 내야로 들어왔습니다!`,
        teamData.info.accent,
        1.8
      );
    }
  }

  const token = game.matchToken;
  setTimeout(() => {
    if (game.matchToken !== token || game.phase !== 'playing') return;
    const outList = getOutfielders(victim.team);
    const slotIdx = Math.max(0, outList.indexOf(victim));
    const slot = getOutfieldSlotPos(victim.team, slotIdx);
    victim.x = slot.x;
    victim.y = slot.y;
    victim.vx = 0;
    victim.vy = 0;
    victim.z = 0;
    clampPenguinToZone(victim);
  }, 420);

  if (typeof updateHUD === 'function') updateHUD();
  checkWinCondition();
}

function checkWinCondition() {
  const pLeft = getInfielders(0).length;
  const aiLeft = getInfielders(1).length;
  if (pLeft === 0 || aiLeft === 0) {
    game.phase = 'gameover';
    game.starPass.active = false;
    game.diving.active = false;
    const winnerSide = aiLeft === 0 ? 0 : 1;

    // 온라인 경기인 경우 서버에 최종 결과 보고
    if (selectedMode === 'online' && onlineState.activeMatch && window.OnlineClient) {
      window.OnlineClient.reportMatchFinish(winnerSide, {
        time: game.time,
        teams: [
          {
            outsScored: game.teams[0].outsScored,
            catches: game.teams[0].catches,
            chanceOuts: game.teams[0].chanceOuts,
            specialsUsed: game.teams[0].specialsUsed
          },
          {
            outsScored: game.teams[1].outsScored,
            catches: game.teams[1].catches,
            chanceOuts: game.teams[1].chanceOuts,
            specialsUsed: game.teams[1].specialsUsed
          }
        ]
      });
    }

    if (typeof onMatchEndedUI === 'function') {
      onMatchEndedUI(winnerSide);
    }
  }
}

// =============================================================================
// 5. 자동 조작권 전환, 양방향 플레이어 입력 처리 & AI 로직
// =============================================================================
function updateControlledPenguinForTeam(teamIdx) {
  if (game.diving.active && game.diving.team === teamIdx) {
    game.controlledIds[teamIdx] = game.diving.penguinId;
    return;
  }

  const b = game.ball;
  if (b.state === 'held') {
    const holder = game.penguins.find(p => p.id === b.holderId);
    if (holder && holder.team === teamIdx) {
      game.controlledIds[teamIdx] = holder.id;
      return;
    }
  }

  const infield = getInfielders(teamIdx);
  if (infield.length === 0) return;

  if ((b.state === 'thrown' && b.ownerTeam === (1 - teamIdx)) || b.state === 'loose' || b.state === 'jumpball') {
    let closest = infield[0];
    let minD = Infinity;
    for (const p of infield) {
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < minD) { minD = d; closest = p; }
    }
    const curId = game.controlledIds[teamIdx];
    const current = game.penguins.find(p => p.id === curId);
    if (!current || current.role !== 'infield' || Math.hypot(current.x - b.x, current.y - b.y) > minD + 0.22) {
      game.controlledIds[teamIdx] = closest.id;
    }
    return;
  }

  const curId = game.controlledIds[teamIdx];
  const current = game.penguins.find(p => p.id === curId);
  if (!current || current.role !== 'infield') {
    game.controlledIds[teamIdx] = infield[0].id;
  }
}

function getLocalPlayerInput() {
  let ix = 0, iy = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) ix -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) ix += 1;
  if (keys['ArrowUp'] || keys['KeyW']) iy -= 1;
  if (keys['ArrowDown'] || keys['KeyS']) iy += 1;

  return {
    ix,
    iy,
    spaceDown: !!(keys['Space'] || keys['KeyZ']),
    spacePressed: !!(justPressed['Space'] || justPressed['KeyZ']),
    spaceReleased: !!(justReleased['Space'] || justReleased['KeyZ']),
    jumpPressed: !!(justPressed['KeyX'] || justPressed['ShiftLeft'] || justPressed['ShiftRight']),
    cPressed: !!justPressed['KeyC'],
    fPressed: !!(justPressed['KeyF'] || justPressed['KeyV'])
  };
}

function applyPlayerInputToTeam(teamIdx, inp, dt) {
  const ctrl = game.penguins.find(p => p.id === game.controlledIds[teamIdx]);
  const chg = game.chargeStates[teamIdx];

  if (!ctrl || ctrl.hitTimer > 0 || ctrl.stunTimer > 0) {
    chg.active = false;
    chg.time = 0;
    return;
  }
  if (game.diving.active && game.diving.penguinId === ctrl.id) return;

  const spStats = game.teams[teamIdx].info.stats;

  // 8방향 이동 (외야 코너 벽 슬라이딩 적용)
  if (ctrl.slideTimer <= 0) {
    if (inp.ix !== 0 || inp.iy !== 0) {
      const len = Math.hypot(inp.ix, inp.iy);
      const speed = 0.68 * spStats.speed;
      movePenguinWithWallSlide(ctrl, (inp.ix / len) * speed * dt, (inp.iy / len) * speed * dt);
      if (inp.ix !== 0) ctrl.facing = inp.ix > 0 ? 1 : -1;
      if (ctrl.z === 0 && ctrl.stateTimer <= 0) ctrl.state = 'walk';
    } else if (ctrl.z === 0 && ctrl.stateTimer <= 0) {
      ctrl.state = 'idle';
    }
  }

  // 점프 (선차징 유지)
  if (inp.jumpPressed && ctrl.z === 0 && ctrl.slideTimer <= 0) {
    ctrl.vz = 1.56;
    ctrl.state = 'jump';
    sfx.jump(false);
    emitNetEvent('sfx', { name: 'jump', arg1: false });
  }

  const holdsBall = game.ball.state === 'held' && game.ball.holderId === ctrl.id;

  // 필살기 발동 (F / V)
  if (inp.fPressed && holdsBall && game.teams[teamIdx].gauge >= 100) {
    triggerSpecial(ctrl);
    return;
  }

  // 던지기 (선차징 / 정점 저스트 스파이크) 또는 캐치
  if (inp.spacePressed) {
    if (holdsBall) {
      if (ctrl.z > 0.08 && isPeakSweetSpot(ctrl)) {
        throwBall(ctrl, 1.0, inp.ix, inp.iy, { isSweetSpike: true });
        chg.active = false;
        chg.time = 0;
      } else {
        chg.active = true;
        chg.time = 0;
      }
    } else if (!game.starPass.active) {
      triggerCatch(ctrl);
    }
  }

  if (chg.active && holdsBall) {
    chg.time = Math.min(0.75, chg.time + dt);
    if (inp.spaceReleased || !inp.spaceDown) {
      throwBall(ctrl, chg.time / 0.75, inp.ix, inp.iy);
      chg.active = false;
      chg.time = 0;
    }
  } else if (!holdsBall) {
    chg.active = false;
    chg.time = 0;
  }

  // 패스 또는 배치기 슬라이딩 (C)
  if (inp.cPressed) {
    if (holdsBall) passBall(ctrl, inp.ix, inp.iy);
    else triggerSlide(ctrl, inp.ix, inp.iy);
  }
}

function updateAI(p, dt) {
  if (p.stunTimer > 0) {
    p.state = 'hit';
    return;
  }

  const diff = DIFFICULTIES[selectedDifficulty];
  const spStats = game.teams[p.team].info.stats;
  const b = game.ball;
  const isHumanTeammate = p.team === 0 || isRealOnlineMatch();
  const moveSpeed = (isHumanTeammate ? 0.56 : 0.56 * diff.speedMul) * spStats.speed;

  // 점프볼 AI (오프라인/봇전에서만 오른쪽 AI 중앙 펭귄 점프)
  if (game.phase === 'jumpball') {
    if (!isRealOnlineMatch() && p.id === 'ai_0' && b.z < 0.62 && b.vz < 0.22 && p.z === 0) {
      p.vz = 1.50;
      p.state = 'jump';
    }
    return;
  }

  // 공 보유 시 동작
  if (b.state === 'held' && b.holderId === p.id) {
    p.aiThrowWait -= dt;
    if (p.aiThrowWait <= 0) {
      if (isHumanTeammate) {
        passBall(p);
      } else {
        if (game.teams[1].gauge >= 100 && Math.random() < 0.78) {
          if (triggerSpecial(p)) return;
        }
        if (Math.random() < 0.20 && getOutfielders(1).length > 0 && p.role === 'infield') {
          passBall(p);
        } else {
          if (selectedDifficulty !== 'easy' && p.z === 0 && Math.random() < (selectedDifficulty === 'hard' ? 0.34 : 0.16)) {
            p.vz = 1.50;
            p.state = 'jump';
            p.aiThrowWait = 0.26;
            return;
          }
          throwBall(p, 0.45 + Math.random() * 0.55);
        }
      }
    }
    return;
  }

  // 날아오는 적 공 회피 / 캐치
  if (b.live && b.ownerTeam !== p.team && p.role === 'infield') {
    const dist = Math.hypot(b.x - p.x, b.y - p.y);
    const approaching = (b.vx * (p.x - b.x) + b.vy * (p.y - b.y)) > 0;
    if (approaching && dist < 0.46) {
      const catchMul = b.specialType ? 0.48 : 1.0;
      if (!isHumanTeammate && dist < 0.23 && p.catchCooldown <= 0 && Math.random() < diff.catchProb * catchMul * dt * 10) {
        triggerCatch(p);
        return;
      }
      const dodgeSkill = isHumanTeammate ? 0.68 : diff.dodgeSkill;
      if (Math.random() < dodgeSkill) {
        const perpX = -b.vy;
        const perpY = b.vx;
        const len = Math.hypot(perpX, perpY) || 1;
        p.x += (perpX / len) * moveSpeed * 1.12 * dt;
        p.y += (perpY / len) * moveSpeed * 1.12 * dt;
        p.state = 'walk';
        clampPenguinToZone(p);
        return;
      }
    }
  }

  // 루즈볼 추적
  if (b.state === 'loose') {
    if (p.role === 'infield') {
      const ballOnMySide = (p.team === 0 && b.x <= 0.02) || (p.team === 1 && b.x >= -0.02);
      const ballReachableInfield = Math.abs(b.x) <= 1.00 && b.y >= 0.01 && b.y <= 0.99;
      if (ballOnMySide && ballReachableInfield) {
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.03) {
          p.x += (dx / d) * moveSpeed * dt;
          p.y += (dy / d) * moveSpeed * dt;
          if (Math.abs(dx) > 0.04) p.facing = dx >= 0 ? 1 : -1;
          p.state = 'walk';
          clampPenguinToZone(p);
          return;
        }
      }
    } else if (isOutfieldBallForTeam(p.team, b) && isClosestOutfielderForBall(p, b)) {
      navigateOutfieldToward(p, b.x, b.y, moveSpeed * 1.08, dt);
      return;
    }
  }

  // 대기 포지셔닝
  if (p.role === 'outfield') {
    const outList = getOutfielders(p.team);
    const slotIdx = Math.max(0, outList.indexOf(p));
    const slot = getOutfieldSlotPos(p.team, slotIdx);
    navigateOutfieldToward(p, slot.x, slot.y, moveSpeed * 0.72, dt);
    return;
  }

  p.aiTimer -= dt;
  if (p.aiTimer <= 0) {
    p.aiTimer = 0.8 + Math.random() * 1.2;
    p.aiTargetX = p.team === 0 ? (-0.20 - Math.random() * 0.66) : (0.20 + Math.random() * 0.66);
    p.aiTargetY = 0.16 + Math.random() * 0.68;
  }

  const dx = p.aiTargetX - p.x;
  const dy = p.aiTargetY - p.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.04) {
    p.x += (dx / d) * moveSpeed * 0.65 * dt;
    p.y += (dy / d) * moveSpeed * 0.65 * dt;
    p.facing = p.team === 0 ? 1 : -1;
    p.state = 'walk';
  } else {
    p.state = 'idle';
    p.facing = p.team === 0 ? 1 : -1;
  }
  clampPenguinToZone(p);
}

// =============================================================================
// 6. 메인 업데이트 루프 (호스트/싱글 물리 + 게스트 스냅샷 보간)
// =============================================================================
function updateCommonVisualEffects(dt) {
  for (const s of game.snowflakes) {
    s.y += s.speed * dt;
    s.x += s.vx * dt;
    if (s.y > 1) { s.y = 0; s.x = Math.random(); }
    if (s.x < 0) s.x = 1;
    if (s.x > 1) s.x = 0;
  }

  if (game.screenFlash.alpha > 0) {
    game.screenFlash.alpha = Math.max(0, game.screenFlash.alpha - dt * 1.8);
  }

  if (game.confetti.length > 0) {
    for (const cf of game.confetti) {
      cf.x += cf.vx * dt;
      cf.y += cf.vy * dt;
      cf.rot += cf.vrot * dt;
      if (cf.y > 1.08) { cf.y = -0.05; cf.x = Math.random(); }
    }
  }

  for (let i = game.particles.length - 1; i >= 0; i--) {
    const pt = game.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z = Math.max(0, pt.z + pt.vz * dt);
    pt.vz -= pt.gravity * dt;
    pt.rot += pt.vrot * dt;
    pt.life -= dt;
    if (pt.life <= 0) game.particles.splice(i, 1);
  }

  for (let i = game.shockwaves.length - 1; i >= 0; i--) {
    game.shockwaves[i].life -= dt;
    if (game.shockwaves[i].life <= 0) game.shockwaves.splice(i, 1);
  }

  for (let i = game.lightningBolts.length - 1; i >= 0; i--) {
    game.lightningBolts[i].life -= dt;
    if (game.lightningBolts[i].life <= 0) game.lightningBolts.splice(i, 1);
  }

  for (let i = game.popups.length - 1; i >= 0; i--) {
    const pop = game.popups[i];
    pop.z += 0.34 * dt;
    pop.life -= dt;
    if (pop.life <= 0) game.popups.splice(i, 1);
  }

  for (let i = game.starPass.lines.length - 1; i >= 0; i--) {
    game.starPass.lines[i].life -= dt;
    if (game.starPass.lines[i].life <= 0) game.starPass.lines.splice(i, 1);
  }
}

// 실시간 1:1 온라인 게스트(오른쪽) 화면의 부드러운 스냅샷 보간 업데이트
function updateGuestVisuals(dt) {
  updateCommonVisualEffects(dt);

  if (game.shakeTime > 0) game.shakeTime -= dt;
  if (game.banner.timer > 0) game.banner.timer -= dt;
  if (game.cutin.active) {
    game.cutin.timer -= dt;
    if (game.cutin.timer <= 0) game.cutin.active = false;
  }

  const snap = game.guestTargetSnapshot;
  if (!snap) return;

  const lerp = Math.min(1, dt * 18);
  game.phase = snap.phase;
  game.time = snap.time;
  game.controlledIds[0] = snap.c0;
  game.controlledIds[1] = snap.c1;
  game.chargeStates[0].active = !!snap.ch0a;
  game.chargeStates[0].time = snap.ch0t || 0;
  game.chargeStates[1].active = !!snap.ch1a;
  game.chargeStates[1].time = snap.ch1t || 0;

  if (snap.ref) {
    game.referee.x += (snap.ref.x - game.referee.x) * lerp;
    game.referee.y += (snap.ref.y - game.referee.y) * lerp;
    game.referee.phase = snap.ref.p;
    game.referee.timer = snap.ref.t;
  }

  if (snap.t0) {
    game.teams[0].gauge = snap.t0.g;
    game.teams[0].initialOutfielderUsed = !!snap.t0.s;
    game.teams[0].outsScored = snap.t0.o;
    game.teams[0].catches = snap.t0.c;
  }
  if (snap.t1) {
    game.teams[1].gauge = snap.t1.g;
    game.teams[1].initialOutfielderUsed = !!snap.t1.s;
    game.teams[1].outsScored = snap.t1.o;
    game.teams[1].catches = snap.t1.c;
  }

  if (snap.dv) {
    game.diving.active = !!snap.dv.a;
    game.diving.phase = snap.dv.ph || 'rise';
    game.diving.team = snap.dv.tm || 0;
    game.diving.targetX = snap.dv.tx || 0;
    game.diving.targetY = snap.dv.ty || 0.5;
  }

  if (snap.sp) {
    game.starPass.active = !!snap.sp.a;
    game.starPass.chains = snap.sp.c || 0;
  }

  // 펭귄 10마리 보간
  if (Array.isArray(snap.ps)) {
    for (let i = 0; i < snap.ps.length && i < game.penguins.length; i++) {
      const src = snap.ps[i];
      const dst = game.penguins[i];
      if (Math.hypot(src.x - dst.x, src.y - dst.y) > 0.45) {
        dst.x = src.x; dst.y = src.y; dst.z = src.z;
      } else {
        dst.x += (src.x - dst.x) * lerp;
        dst.y += (src.y - dst.y) * lerp;
        dst.z += (src.z - dst.z) * lerp;
      }
      dst.vz = src.vz;
      dst.facing = src.f;
      dst.state = src.st;
      dst.stateTimer = src.stm;
      dst.role = src.r === 0 ? 'infield' : 'outfield';
      dst.isInitialOutfielder = !!src.io;
      dst.hasChanceBall = !!src.cb;
      dst.catchTimer = src.ct;
      dst.slideCooldown = src.sc;
      dst.stunTimer = src.sn;
      dst.invulnTimer = src.iv;
      dst.animPhase += dt * (dst.state === 'walk' ? 14 : 5);
    }
  }

  // 공 보간 & 잔상 생성
  if (snap.b && game.ball) {
    const sb = snap.b;
    const b = game.ball;
    if (Math.hypot(sb.x - b.x, sb.y - b.y) > 0.65) {
      b.x = sb.x; b.y = sb.y; b.z = sb.z;
      b.trail = [];
    } else {
      b.x += (sb.x - b.x) * Math.min(1, dt * 24);
      b.y += (sb.y - b.y) * Math.min(1, dt * 24);
      b.z += (sb.z - b.z) * Math.min(1, dt * 24);
    }
    b.state = sb.st;
    b.holderId = sb.h || null;
    b.isChance = !!sb.cb;
    b.isSpike = !!sb.sk;
    b.specialType = sb.sp || null;
    b.spin += dt * (b.state === 'thrown' ? 20 : 6);

    if (b.state === 'thrown' || b.state === 'pass' || b.state === 'starpass') {
      b.trail.push({ x: b.x, y: b.y, z: b.z });
      const maxTr = b.specialType ? 18 : 12;
      if (b.trail.length > maxTr) b.trail.shift();
    } else {
      b.trail = [];
    }
  }

  const timerEl = document.getElementById('hud-timer');
  if (timerEl && typeof formatTime === 'function') {
    timerEl.textContent = formatTime(game.time);
  }
  if (typeof updateHUD === 'function') updateHUD();
}

function update(dt) {
  // 실시간 1:1 온라인 게스트는 서버 중계 스냅샷 보간 모드 실행
  if (isOnlineGuest() && (game.phase === 'playing' || game.phase === 'jumpball' || game.phase === 'gameover')) {
    if (window.OnlineClient && typeof window.OnlineClient.sendGuestInputTick === 'function') {
      window.OnlineClient.sendGuestInputTick(getLocalPlayerInput());
    }
    updateGuestVisuals(dt);
    return;
  }

  updateCommonVisualEffects(dt);

  // 필살기 0.54초 컷인 정지 연출
  if (game.cutin.active) {
    game.cutin.timer -= dt;
    if (game.cutin.timer <= 0) {
      game.cutin.active = false;
      const cb = game.cutin.onComplete;
      game.cutin.onComplete = null;
      if (cb) cb();
    }
    return;
  }

  if (game.phase !== 'playing' && game.phase !== 'jumpball') return;

  if (game.hitstop > 0) {
    game.hitstop -= dt;
    return;
  }

  if (game.shakeTime > 0) game.shakeTime -= dt;
  if (game.banner.timer > 0) game.banner.timer -= dt;
  if (game.phase === 'playing') game.time += dt;

  // 심판 토스 모션 후 위쪽 사이드라인으로 이동
  if (game.referee.phase === 'toss') {
    game.referee.timer += dt;
    if (game.referee.timer > 0.92) game.referee.phase = 'watch';
  } else if (game.referee.phase === 'watch') {
    const targetY = -0.11;
    game.referee.y += (targetY - game.referee.y) * Math.min(1, dt * 3.2);
  }

  const localInp = getLocalPlayerInput();

  // 슈퍼 스타 패스 진행 및 발사 트리거
  if (game.starPass.active) {
    game.starPass.timer -= dt;
    const team0Fire = game.starPass.team === 0 && localInp.spacePressed;
    const team1Fire = game.starPass.team === 1 && (
      isRealOnlineMatch()
        ? remoteInput.spacePressed
        : (game.starPass.chains >= 3 && game.starPass.timer < 2.2)
    );
    if (team0Fire || team1Fire || game.starPass.timer <= 0) {
      const holder = game.penguins.find(p => p.id === (game.ball.holderId || game.starPass.currentHolderId))
        || game.penguins.find(p => p.team === game.starPass.team);
      finishSuperStarPass(holder);
    }
  }

  // 고공 다이빙 슛 진행
  if (game.diving.active) {
    updateDivingSpecial(dt, localInp);
  }

  // 조작권 자동 전환 (Team 0은 항상, Team 1은 실시간 1:1일 때)
  updateControlledPenguinForTeam(0);
  if (isRealOnlineMatch()) {
    updateControlledPenguinForTeam(1);
  }

  // 플레이어 입력 적용
  applyPlayerInputToTeam(0, localInp, dt);
  if (isRealOnlineMatch()) {
    applyPlayerInputToTeam(1, remoteInput, dt);
  }

  // 모든 펭귄 물리 및 AI 업데이트
  for (const p of game.penguins) {
    const isDivingActor = game.diving.active && game.diving.penguinId === p.id;
    const isHumanControlled = (p.id === game.controlledIds[0]) || (isRealOnlineMatch() && p.id === game.controlledIds[1]);

    p.animPhase += dt * (p.state === 'walk' ? 14 : 5);
    if (p.catchTimer > 0) p.catchTimer -= dt;
    if (p.catchCooldown > 0) p.catchCooldown -= dt;
    if (p.slideCooldown > 0) p.slideCooldown -= dt;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.stunTimer > 0) p.stunTimer -= dt;
    if (p.nearMissCooldown > 0) p.nearMissCooldown -= dt;
    if (p.stateTimer > 0) p.stateTimer -= dt;

    // 강타 캐치 뒤로 밀림 반동
    if (Math.hypot(p.recoilVx, p.recoilVy) > 0.02) {
      movePenguinWithWallSlide(p, p.recoilVx * dt, p.recoilVy * dt);
      const damp = Math.pow(0.06, dt);
      p.recoilVx *= damp;
      p.recoilVy *= damp;
      if (Math.random() < dt * 32) {
        spawnParticles(p.x, p.y, 0.02, 1, '#cbd5e1', 0.35, 3, { fromNet: true });
      }
    } else {
      p.recoilVx = 0;
      p.recoilVy = 0;
    }

    // 배치기 슬라이딩 (남극 빙판 부스트)
    if (p.slideTimer > 0) {
      const boost = game.teams[p.team].info.stats.slideBoost;
      const iceMul = getCurrentStadium().id === 'antarctica' ? 1.14 : 1.0;
      p.slideTimer -= dt;
      movePenguinWithWallSlide(
        p,
        p.slideDirX * 1.25 * boost * iceMul * dt,
        p.slideDirY * 1.05 * boost * iceMul * dt
      );
      p.state = 'slide';
      if (Math.random() < dt * (iceMul > 1 ? 38 : 28)) {
        spawnParticles(p.x - p.slideDirX * 0.05, p.y, 0.02, 1, iceMul > 1 ? ['#67e8f9', '#ffffff'] : '#e0f2fe', 0.38, 3.5, { fromNet: true });
      }
    }

    // 피격 넉백 또는 AI 실행
    if (p.hitTimer > 0) {
      p.hitTimer -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    } else if (!isDivingActor && !isHumanControlled && p.slideTimer <= 0) {
      updateAI(p, dt);
    }

    // 수직 물리 (정점 체공 보정)
    if (!isDivingActor && (p.z > 0 || p.vz !== 0)) {
      const holdsBall = game.ball && game.ball.state === 'held' && game.ball.holderId === p.id;
      const hangMul = (holdsBall && p.z > 0.18 && Math.abs(p.vz) < 0.52) ? 0.44 : 1.0;
      p.z += p.vz * dt;
      p.vz -= COURT.gravity * hangMul * dt;
      if (p.z <= 0) {
        p.z = 0;
        p.vz = 0;
        if (p.state === 'jump') p.state = 'idle';
      }
    }
  }

  updateBall(dt);

  // 원격 1회성 트리거 소비 초기화
  remoteInput.jumpPressed = false;
  remoteInput.spacePressed = false;
  remoteInput.spaceReleased = false;
  remoteInput.cPressed = false;
  remoteInput.fPressed = false;

  // 호스트 상태 스냅샷 전송
  if (isOnlineHost() && window.OnlineClient && typeof window.OnlineClient.sendHostSnapshotTick === 'function') {
    window.OnlineClient.sendHostSnapshotTick(dt);
  }

  const timerEl = document.getElementById('hud-timer');
  if (timerEl && typeof formatTime === 'function') {
    timerEl.textContent = formatTime(game.time);
  }
}

function updateDivingSpecial(dt, localInp) {
  const dv = game.diving;
  const p = game.penguins.find(pg => pg.id === dv.penguinId);
  if (!p) { dv.active = false; return; }

  if (dv.phase === 'rise') {
    p.z += p.vz * dt;
    p.vz -= COURT.gravity * 0.85 * dt;
    p.state = 'jump';
    if (Math.random() < dt * 36) {
      spawnParticles(p.x + (Math.random() - 0.5) * 0.10, p.y, p.z, 1, ['#67e8f9', '#e0f2fe'], 0.45, 4, { shape: 'diamond', fromNet: true });
    }
    if (p.vz <= 0.15) {
      dv.phase = 'aim';
      dv.timer = 0.52;
      p.vz = 0;
    }
  } else if (dv.phase === 'aim') {
    dv.timer -= dt;
    let fireNow = false;

    if (dv.team === 0) {
      dv.targetX = Math.max(0.08, Math.min(0.95, dv.targetX + localInp.ix * 1.15 * dt));
      dv.targetY = Math.max(0.08, Math.min(0.92, dv.targetY + localInp.iy * 1.15 * dt));
      fireNow = localInp.spacePressed;
    } else if (isRealOnlineMatch()) {
      dv.targetX = Math.max(-0.95, Math.min(-0.08, dv.targetX + remoteInput.ix * 1.15 * dt));
      dv.targetY = Math.max(0.08, Math.min(0.92, dv.targetY + remoteInput.iy * 1.15 * dt));
      fireNow = remoteInput.spacePressed;
    } else {
      const t = findBestTarget(p, 0, 0);
      if (t) {
        dv.targetX += (t.x - dv.targetX) * Math.min(1, dt * 6);
        dv.targetY += (t.y - dv.targetY) * Math.min(1, dt * 6);
      }
    }

    p.facing = dv.targetX >= p.x ? 1 : -1;
    if (dv.timer <= 0 || fireNow) {
      dv.phase = 'dive';
      p.vz = -2.4;
      p.state = 'throw';
      throwBall(p, 1.0, 0, 0, {
        specialType: 'diving',
        forceChance: true,
        explicitTarget: { x: dv.targetX, y: dv.targetY }
      });
    }
  } else if (dv.phase === 'dive') {
    p.z += p.vz * dt;
    p.vz -= COURT.gravity * 0.9 * dt;
    if (p.z <= 0) {
      p.z = 0;
      p.vz = 0;
      p.state = 'idle';
      clampPenguinToZone(p);
      spawnParticles(p.x, p.y, 0.03, 14, '#e0f2fe', 0.75, 4);
      dv.active = false;
    }
  }
}

function updateBall(dt) {
  const b = game.ball;
  b.spin += dt * (b.state === 'thrown' ? 20 : (b.state === 'starpass' ? 28 : 6));
  if (b.passIgnoreTimer > 0) b.passIgnoreTimer -= dt;

  if (b.state === 'held') {
    const holder = game.penguins.find(p => p.id === b.holderId);
    if (!holder) { b.state = 'loose'; return; }
    b.x = holder.x + holder.facing * 0.055;
    b.y = holder.y + 0.01;
    b.z = holder.z + 0.14;
    b.trail = [];
    b.looseStuckTimer = 0;
    return;
  }

  // 1) 슈퍼 스타 패스 자동 유도 비행
  if (b.state === 'starpass') {
    const target = game.penguins.find(p => p.id === b.passTargetId);
    if (!target) {
      b.state = 'loose';
      game.starPass.active = false;
      return;
    }
    const dx = target.x - b.x;
    const dy = target.y - b.y;
    const dist = Math.hypot(dx, dy);
    const speed = 3.25;
    if (dist < 0.12) {
      game.starPass.chains++;
      game.starPass.currentHolderId = target.id;
      game.controlledIds[target.team] = target.id;
      spawnParticles(target.x, target.y, target.z + 0.18, 12, ['#fde047', '#38bdf8'], 0.85, 4.5, { shape: 'star' });
      if (game.starPass.chains >= game.starPass.maxChains) {
        finishSuperStarPass(target);
      } else {
        launchNextStarPass(target);
      }
      return;
    }
    b.x += (dx / dist) * speed * dt;
    b.y += (dy / dist) * speed * dt;
    b.z = 0.22 + Math.sin(game.time * 24) * 0.03;
    b.trail.push({ x: b.x, y: b.y, z: b.z });
    if (b.trail.length > 16) b.trail.shift();
    if (Math.random() < dt * 45) {
      spawnParticles(b.x, b.y, b.z, 1, ['#fde047', '#38bdf8', '#ffffff'], 0.35, 3.5, { shape: 'star', gravity: 0.4, fromNet: true });
    }
    return;
  }

  // 2) 하이 패스 아군 유도 보정
  if (b.state === 'pass' && b.passTargetId) {
    const tgt = game.penguins.find(p => p.id === b.passTargetId);
    if (tgt && tgt.hitTimer <= 0) {
      const dx = tgt.x - b.x;
      const dy = tgt.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.04) {
        const curSpd = Math.hypot(b.vx, b.vy) || 1.2;
        b.vx += ((dx / dist) * curSpd - b.vx) * Math.min(1, dt * 4.5);
        b.vy += ((dy / dist) * curSpd - b.vy) * Math.min(1, dt * 4.5);
      }
    }
  }

  // 3) 필살기 특수 비행 물리
  if (b.state === 'thrown' && b.specialType === 'flame') {
    const crossedCenter = (b.ownerTeam === 0 && b.x >= 0) || (b.ownerTeam === 1 && b.x <= 0);
    if (!b.flameBoosted && crossedCenter) {
      b.flameBoosted = true;
      b.vx *= 1.38;
      b.vy *= 1.38;
      sfx.specialFlame();
      emitNetEvent('sfx', { name: 'specialFlame' });
      spawnShockwave(b.x, b.y, b.z, '#f97316', 0.36, 0.32, false);
      spawnParticles(b.x, b.y, b.z, 22, ['#f97316', '#fde047', '#ef4444'], 1.25, 5.5);
      addPopup(b.x, b.y, b.z + 0.30, '🔥 2단 점화!', '#fde047', 18);
      game.shakeTime = 0.14; game.shakeIntensity = 6;
    }
    if (Math.random() < dt * 55) {
      spawnParticles(b.x, b.y, b.z, 1, ['#f97316', '#fde047', '#ef4444'], 0.45, 4.5, { gravity: 0.4, fromNet: true });
    }
  } else if (b.state === 'thrown' && b.specialType === 'lightning') {
    b.zigTime += dt;
    const perpLen = Math.hypot(b.zigBaseVx, b.zigBaseVy) || 1;
    const px = -b.zigBaseVy / perpLen;
    const py = b.zigBaseVx / perpLen;
    const wave = Math.cos(b.zigTime * 22) * 1.15;
    b.vx = b.zigBaseVx + px * wave;
    b.vy = b.zigBaseVy + py * wave;
    if (Math.random() < dt * 48) {
      spawnParticles(b.x, b.y, b.z, 1, ['#facc15', '#67e8f9', '#ffffff'], 0.65, 4, { shape: 'spark', gravity: 0.5, fromNet: true });
    }
    if (b.trail.length >= 2 && Math.random() < dt * 24) {
      const prev = b.trail[Math.max(0, b.trail.length - 3)];
      spawnLightningBolt(prev.x, prev.y, prev.z, b.x, b.y, b.z, '#67e8f9', 0.14);
    }
  } else if (b.state === 'thrown' && b.specialType === 'diving') {
    if (Math.random() < dt * 50) {
      spawnParticles(b.x, b.y, b.z, 1, ['#67e8f9', '#e0f2fe', '#ffffff'], 0.45, 4.5, { shape: 'diamond', gravity: 0.6, fromNet: true });
    }
  }

  // 기본 이동 및 중력
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;

  let gravMul = 0.72;
  if (b.state === 'pass') gravMul = 0.68;
  else if (b.state === 'thrown' && b.specialType) gravMul = b.specialType === 'diving' ? 0.18 : 0.22;
  else if (b.state === 'thrown' && b.isChance) gravMul = 0.34;
  else if (b.state === 'thrown' && b.isSpike) gravMul = 0.55;
  b.vz -= COURT.gravity * gravMul * dt;

  if (b.state === 'thrown' || b.state === 'pass') {
    b.trail.push({ x: b.x, y: b.y, z: b.z });
    const maxTrail = b.specialType ? 20 : (b.isChance ? 15 : (b.state === 'pass' ? 14 : 8));
    if (b.trail.length > maxTrail) b.trail.shift();
  } else {
    b.trail = [];
  }

  // 바닥 바운드
  if (b.z <= 0.05) {
    b.z = 0.05;
    if (b.state === 'thrown' && b.specialType === 'diving') {
      spawnShockwave(b.x, b.y, 0.03, '#67e8f9', 0.44, 0.42, true);
      spawnParticles(b.x, b.y, 0.06, 26, ['#67e8f9', '#e0f2fe', '#ffffff'], 1.25, 5.5, { shape: 'diamond' });
      sfx.hit(true);
      emitNetEvent('sfx', { name: 'hit', arg1: true });
      game.shakeTime = 0.18; game.shakeIntensity = 7;
    }
    if (Math.abs(b.vz) > 0.24) {
      b.vz = -b.vz * 0.54;
      sfx.bounce();
      emitNetEvent('sfx', { name: 'bounce' });
    } else {
      b.vz = 0;
    }
    b.vx *= 0.87;
    b.vy *= 0.87;

    if (b.state === 'thrown' || b.state === 'pass' || b.state === 'jumpball') {
      b.live = false;
      b.isChance = false;
      b.isSpike = false;
      b.specialType = null;
      b.state = 'loose';
      if (game.phase === 'jumpball') {
        game.phase = 'playing';
        showBanner('경기 시작!', '공을 먼저 잡으세요!', '#38bdf8', 1.2);
      }
    }
  }

  // 코트 외곽 안전 반사
  const bd = getOutfieldBounds(b.y);
  const maxBX = bd.outerX - 0.02;
  const minBY = bd.topOuterY + 0.01;
  const maxBY = bd.botOuterY - 0.01;
  if (b.x < -maxBX) { b.x = -maxBX; b.vx = Math.abs(b.vx) * 0.62; b.live = false; b.specialType = null; b.state = 'loose'; }
  if (b.x >  maxBX) { b.x =  maxBX; b.vx = -Math.abs(b.vx) * 0.62; b.live = false; b.specialType = null; b.state = 'loose'; }
  if (b.y <  minBY) { b.y =  minBY; b.vy = Math.abs(b.vy) * 0.62; b.live = false; b.specialType = null; b.state = 'loose'; }
  if (b.y >  maxBY) { b.y =  maxBY; b.vy = -Math.abs(b.vy) * 0.62; b.live = false; b.specialType = null; b.state = 'loose'; }

  // 정지 루즈볼 사각지대 방지 안전장치 (2.5초 이상 멈춰 있으면 가까운 코트 쪽으로 살짝 굴림)
  if (b.state === 'loose' && b.z <= 0.08 && Math.hypot(b.vx, b.vy) < 0.08) {
    b.looseStuckTimer = (b.looseStuckTimer || 0) + dt;
    if (b.looseStuckTimer > 2.5) {
      b.looseStuckTimer = 0;
      const targetX = Math.abs(b.x) < 0.08
        ? (b.x >= 0 ? 0.35 : -0.35)
        : (b.x > 0 ? Math.min(0.65, b.x - 0.16) : Math.max(-0.65, b.x + 0.16));
      const targetY = b.y < 0.10 ? 0.25 : (b.y > 0.90 ? 0.75 : 0.50);
      const ndx = targetX - b.x;
      const ndy = targetY - b.y;
      const nd = Math.hypot(ndx, ndy) || 1;
      b.vx = (ndx / nd) * 0.65;
      b.vy = (ndy / nd) * 0.65;
      b.vz = 0.35;
    }
  } else {
    b.looseStuckTimer = 0;
  }

  // 펭귄 충돌 & 아슬아슬 회피 판정
  for (const p of game.penguins) {
    if (p.hitTimer > 0) continue;
    if (b.passIgnoreTimer > 0 && p.id === b.passerId) continue;

    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const horizDist = Math.hypot(dx, dy);

    const penguinHeight = p.slideTimer > 0 ? 0.14 : 0.34;
    const zOverlap = (b.z >= p.z - 0.06) && (b.z <= p.z + penguinHeight);

    // 점프볼 획득
    if (b.state === 'jumpball' && horizDist < 0.24 && Math.abs(b.z - (p.z + 0.20)) < 0.30 && p.z > 0.06) {
      grabBall(p, false);
      game.phase = 'playing';
      showBanner('경기 시작!', `${game.teams[p.team].info.name} 선공!`, game.teams[p.team].info.accent, 1.3);
      return;
    }
    // 루즈볼 또는 아군 패스 수령 (외야수는 경계선 바로 앞 공도 깔끔히 줍도록 반경 보정)
    const basePickup = p.role === 'outfield' ? 0.155 : 0.12;
    const pickupRadius = p.slideTimer > 0 ? 0.18 : (b.state === 'pass' ? 0.16 : basePickup);
    const passZOk = b.state === 'pass' ? (b.z <= p.z + 0.44) : zOverlap;
    if ((b.state === 'loose' || (b.state === 'pass' && b.ownerTeam === p.team)) && horizDist < pickupRadius && passZOk) {
      grabBall(p, b.isChance);
      if (b.state === 'held') game.controlledIds[p.team] = p.id;
      return;
    }

    // 상대의 살아있는 투구 피격 / 캐치 / 아슬아슬 회피
    if (b.state === 'thrown' && b.live && b.ownerTeam !== p.team && p.role === 'infield' && p.invulnTimer <= 0) {
      const hitRadius = p.catchTimer > 0 ? 0.165 : 0.098;
      const effectiveZOverlap = b.specialType === 'diving' ? (b.z <= p.z + 0.52) : zOverlap;

      if (horizDist < hitRadius && effectiveZOverlap) {
        if (p.catchTimer > 0) {
          const isSuperCatch = !!b.specialType;
          const ballSpeed = Math.hypot(b.vx, b.vy);
          const isStrong = ballSpeed > 1.78 || b.isChance || b.isSpike || isSuperCatch;

          if (isStrong) {
            const dirLen = Math.hypot(b.vx, b.vy) || 1;
            const recoilPower = b.specialType === 'flame' ? 2.45 : (isSuperCatch ? 1.75 : (b.isChance ? 1.25 : 0.88));
            p.recoilVx = (b.vx / dirLen) * recoilPower;
            p.recoilVy = (b.vy / dirLen) * recoilPower * 0.55;
            spawnParticles(p.x, p.y, 0.04, 14, ['#e2e8f0', '#38bdf8'], 0.8, 4);
          }

          grabBall(p, true);
          game.teams[p.team].catches++;
          p.matchCatches++;
          sfx.catchBall(isStrong);
          emitNetEvent('sfx', { name: 'catchBall', arg1: isStrong });
          spawnParticles(p.x, p.y, p.z + 0.18, isSuperCatch ? 26 : 18, isSuperCatch ? '#fde047' : '#38bdf8', 1.0, 5, { shape: 'spark' });
          spawnShockwave(p.x, p.y, p.z + 0.16, isSuperCatch ? '#fde047' : '#38bdf8', 0.28, 0.28, false);

          if (isSuperCatch) {
            addPopup(p.x, p.y, p.z + 0.48, '⚡ 슈퍼 캐치!!', '#fde047', 22);
            addGauge(p.team, 35);
            game.hitstop = 0.07;
            game.shakeTime = 0.20; game.shakeIntensity = 7;
          } else if (isStrong) {
            addPopup(p.x, p.y, p.z + 0.46, '✨ 강타 캐치!', '#38bdf8', 20);
            addGauge(p.team, 18);
            game.hitstop = 0.05;
            game.shakeTime = 0.12; game.shakeIntensity = 4;
          } else {
            addPopup(p.x, p.y, p.z + 0.44, '✨ 캐치! 찬스볼!', '#38bdf8', 19);
            addGauge(p.team, 18);
            game.hitstop = 0.04;
          }
          if (typeof updateHUD === 'function') updateHUD();
          return;
        } else {
          handlePenguinHit(p, b);
          return;
        }
      } else if (!b.nearMissChecked[p.id] && p.nearMissCooldown <= 0 && horizDist < 0.25 && b.z < 0.55) {
        const passed = (b.vx * (b.x - p.x) + b.vy * (b.y - p.y)) > 0;
        if (passed) {
          b.nearMissChecked[p.id] = true;
          p.nearMissCooldown = 1.1;
          sfx.nearMiss();
          emitNetEvent('sfx', { name: 'nearMiss' });
          addGauge(p.team, 12, '💨 아슬아슬 회피!', p);
          spawnParticles(p.x, p.y, p.z + 0.15, 8, '#bae6fd', 0.6, 3.5);
        }
      }
    }
  }
}

function grabBall(p, grantChance = false) {
  const b = game.ball;
  b.state = 'held';
  b.holderId = p.id;
  b.live = false;
  b.isSpike = false;
  b.specialType = null;
  b.vx = 0; b.vy = 0; b.vz = 0;
  b.looseStuckTimer = 0;
  p.hasChanceBall = grantChance;
  const diff = DIFFICULTIES[selectedDifficulty];
  p.aiThrowWait = diff.throwDelay[0] + Math.random() * (diff.throwDelay[1] - diff.throwDelay[0]);
  if (typeof updateHUD === 'function') updateHUD();
}