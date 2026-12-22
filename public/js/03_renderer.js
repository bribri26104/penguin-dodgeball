/**
 * =============================================================================
 * 펭귄 피구 (Penguin Dodgeball) - 파트 4: 2.5D 캔버스 렌더링 & 특수효과 엔진
 * - 3종 경기장(체육관·남극·바닷가) 이미지 및 폴백 배경
 * - 4대 종족 펭귄 스프라이트(음수 인덱스 방어 클램핑) & 심판 시트 렌더링
 * - V360W 스타일 3종 스월 패널 피구공 및 필살기 전용 광채·잔상
 * - 별빛 연계선, 번개 아크, 충격파, 빙결 조준원, 0.54초 필살기 컷인, 우승 폭죽
 * =============================================================================
 */

// =============================================================================
// 1. 메인 렌더 진입점 (캔버스 상태 안전 복구 보장)
// =============================================================================
function render() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.setLineDash([]);
  ctx.save();

  try {
    if (game.shakeTime > 0) {
      const mag = game.shakeIntensity * (game.shakeTime / 0.24);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    drawStadiumBackground();
    drawAimAndPassReticles();
    drawDivingTargetReticle();
    drawStarPassConstellation();
    drawShockwaves(true);

    // Y축(깊이) 기준 원근 정렬 렌더링 리스트
    const renderList = [];
    if (game.phase !== 'setup') {
      renderList.push({ y: game.referee.y, draw: () => drawReferee() });
    }
    for (const p of game.penguins) {
      renderList.push({ y: p.y, draw: () => drawPenguin(p) });
    }
    if (game.ball) {
      renderList.push({ y: game.ball.y + 0.015, draw: () => drawBall(game.ball) });
    }
    renderList.sort((a, b) => a.y - b.y);

    for (const item of renderList) item.draw();

    drawShockwaves(false);
    drawLightningBolts();
    drawWeatherOverlay();
    drawParticles();
    drawPopups();
    drawConfetti();
    drawScreenFlash();
    drawBanner();
    drawCutinOverlay();
  } finally {
    ctx.restore();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
  }
}

// =============================================================================
// 2. 경기장 3종 배경 & 폴백 코트 렌더링
// =============================================================================
function drawStadiumBackground() {
  const st = getCurrentStadium();
  const stAsset = assets.stadiums[st.id];

  if (stAsset && stAsset.status === 'loaded' && stAsset.img) {
    ctx.drawImage(stAsset.img, 0, 0, view.w, view.h);
    return;
  }

  if (st.id === 'antarctica') drawFallbackAntarctica();
  else if (st.id === 'beach') drawFallbackBeach();
  else drawFallbackGym();
}

function drawFallbackCourtLines(lineColor = 'rgba(255,255,255,0.92)', outerColor = 'rgba(255,255,255,0.55)') {
  const bTop = getOutfieldBounds(0);
  const bBot = getOutfieldBounds(1);

  // 외야 바깥 경계선
  const oTL = project(-bTop.outerX, bTop.topOuterY);
  const oTR = project(bTop.outerX, bTop.topOuterY);
  const oBR = project(bBot.outerX, bBot.botOuterY);
  const oBL = project(-bBot.outerX, bBot.botOuterY);

  ctx.strokeStyle = outerColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(oTL.x, oTL.groundY);
  ctx.lineTo(oTR.x, oTR.groundY);
  ctx.lineTo(oBR.x, oBR.groundY);
  ctx.lineTo(oBL.x, oBL.groundY);
  ctx.closePath();
  ctx.stroke();

  // 내야 경계선
  const tl = project(-1, 0), tr = project(1, 0);
  const br = project(1, 1),  bl = project(-1, 1);
  const tc = project(0, 0),  bc = project(0, 1);

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.groundY);
  ctx.lineTo(tr.x, tr.groundY);
  ctx.lineTo(br.x, br.groundY);
  ctx.lineTo(bl.x, bl.groundY);
  ctx.closePath();
  ctx.stroke();

  // 중앙선
  ctx.beginPath();
  ctx.moveTo(tc.x, tc.groundY);
  ctx.lineTo(bc.x, bc.groundY);
  ctx.stroke();

  // 중앙 점프볼 사각형
  const jTL = project(-0.14, 0.37), jTR = project(0.14, 0.37);
  const jBR = project(0.14, 0.63),  jBL = project(-0.14, 0.63);
  ctx.beginPath();
  ctx.moveTo(jTL.x, jTL.groundY);
  ctx.lineTo(jTR.x, jTR.groundY);
  ctx.lineTo(jBR.x, jBR.groundY);
  ctx.lineTo(jBL.x, jBL.groundY);
  ctx.closePath();
  ctx.stroke();
}

function drawFallbackGym() {
  const w = view.w, h = view.h;
  const horizon = h * 0.40;

  const wallGrad = ctx.createLinearGradient(0, 0, 0, horizon);
  wallGrad.addColorStop(0, '#c8ab7a');
  wallGrad.addColorStop(1, '#a98552');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, horizon);

  // 강당 무대
  ctx.fillStyle = '#5c262d';
  ctx.fillRect(w * 0.34, h * 0.14, w * 0.32, horizon - h * 0.14);
  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(w * 0.33, horizon - 12, w * 0.34, 14);

  // 좌우 창문
  ctx.fillStyle = '#bae6fd';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(w * (0.04 + i * 0.085), h * 0.07, w * 0.068, h * 0.09);
    ctx.fillRect(w * (0.72 + i * 0.085), h * 0.07, w * 0.068, h * 0.09);
  }

  // 마루 바닥
  const floorGrad = ctx.createLinearGradient(0, horizon, 0, h);
  floorGrad.addColorStop(0, '#d9984a');
  floorGrad.addColorStop(1, '#b87128');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  drawFallbackCourtLines('rgba(255,255,255,0.92)', 'rgba(255,255,255,0.65)');
}

function drawFallbackAntarctica() {
  const w = view.w, h = view.h;
  const horizon = h * 0.39;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
  skyGrad.addColorStop(0, '#1d84e8');
  skyGrad.addColorStop(1, '#93c5fd');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizon);

  // 설산
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  ctx.lineTo(w * 0.18, h * 0.10);
  ctx.lineTo(w * 0.36, horizon * 0.85);
  ctx.lineTo(w * 0.56, h * 0.16);
  ctx.lineTo(w * 0.82, h * 0.12);
  ctx.lineTo(w, horizon);
  ctx.closePath();
  ctx.fill();

  // 바다
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, horizon * 0.72, w, horizon * 0.28);

  // 빙판 코트 바닥
  const snowGrad = ctx.createLinearGradient(0, horizon, 0, h);
  snowGrad.addColorStop(0, '#f0f9ff');
  snowGrad.addColorStop(1, '#dbeafe');
  ctx.fillStyle = snowGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  drawFallbackCourtLines('#38bdf8', '#fb923c');
}

function drawFallbackBeach() {
  const w = view.w, h = view.h;
  const horizon = h * 0.38;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon * 0.7);
  skyGrad.addColorStop(0, '#0284c7');
  skyGrad.addColorStop(1, '#7dd3fc');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizon * 0.7);

  const seaGrad = ctx.createLinearGradient(0, horizon * 0.65, 0, horizon);
  seaGrad.addColorStop(0, '#0369a1');
  seaGrad.addColorStop(1, '#22d3ee');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, horizon * 0.65, w, horizon * 0.35);

  const sandGrad = ctx.createLinearGradient(0, horizon, 0, h);
  sandGrad.addColorStop(0, '#fef3c7');
  sandGrad.addColorStop(1, '#fde68a');
  ctx.fillStyle = sandGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  const bTop = getOutfieldBounds(0);
  const bBot = getOutfieldBounds(1);
  const oTL = project(-bTop.outerX, bTop.topOuterY);
  const oTR = project(bTop.outerX, bTop.topOuterY);
  const oBR = project(bBot.outerX, bBot.botOuterY);
  const oBL = project(-bBot.outerX, bBot.botOuterY);
  ctx.fillStyle = '#d98a2b';
  ctx.beginPath();
  ctx.moveTo(oTL.x, oTL.groundY);
  ctx.lineTo(oTR.x, oTR.groundY);
  ctx.lineTo(oBR.x, oBR.groundY);
  ctx.lineTo(oBL.x, oBL.groundY);
  ctx.closePath();
  ctx.fill();

  drawFallbackCourtLines('rgba(255,255,255,0.94)', 'rgba(255,255,255,0.75)');
}

// =============================================================================
// 3. 조준선, 패스 링, 다이빙 과녁, 별빛 연계선, 충격파, 번개 아크
// =============================================================================
function drawAimAndPassReticles() {
  const myCtrlId = getMyControlledId();
  const ctrl = game.penguins.find(p => p.id === myCtrlId);
  if (!ctrl || !game.ball || game.ball.state !== 'held' || game.ball.holderId !== ctrl.id) return;

  let ix = 0, iy = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) ix -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) ix += 1;
  if (keys['ArrowUp'] || keys['KeyW']) iy -= 1;
  if (keys['ArrowDown'] || keys['KeyS']) iy += 1;

  // 공격 타겟 조준 링
  const target = findBestTarget(ctrl, ix, iy);
  if (target) {
    const pos = project(target.x, target.y, target.z);
    const r = 24 * pos.scale;
    ctx.save();
    ctx.strokeStyle = ctrl.hasChanceBall ? '#fde047' : 'rgba(248, 113, 113, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.groundY, r, r * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 아군 패스 대상 링
  const passTarget = findBestPassTarget(ctrl, ix, iy);
  if (passTarget) {
    const pos = project(passTarget.x, passTarget.y, passTarget.z);
    const r = 24 * pos.scale;
    ctx.save();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.92)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.groundY, r, r * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 10px "Noto Sans KR"';
    ctx.textAlign = 'center';
    ctx.fillText('C 패스', pos.x, pos.groundY + 14 * pos.scale);
    ctx.restore();
  }
}

function drawDivingTargetReticle() {
  if (!game.diving.active || game.diving.phase !== 'aim') return;
  const pos = project(game.diving.targetX, game.diving.targetY, 0);
  const pulse = 1 + Math.sin(game.time * 22) * 0.12;
  const r = 40 * pos.scale * pulse;

  ctx.save();
  ctx.strokeStyle = '#67e8f9';
  ctx.fillStyle = 'rgba(34, 211, 238, 0.18)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.groundY, r, r * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pos.x - r * 1.1, pos.groundY); ctx.lineTo(pos.x + r * 1.1, pos.groundY);
  ctx.moveTo(pos.x, pos.groundY - r * 0.55); ctx.lineTo(pos.x, pos.groundY + r * 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawStarPassConstellation() {
  if (game.starPass.lines.length === 0) return;
  ctx.save();
  for (const ln of game.starPass.lines) {
    const a = Math.max(0, ln.life / ln.maxLife);
    const p1 = project(ln.x1, ln.y1, ln.z1);
    const p2 = project(ln.x2, ln.y2, ln.z2);
    ctx.globalAlpha = a * 0.85;
    ctx.strokeStyle = '#38bdf8';
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4.5 * a;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2 * a;
    ctx.stroke();
  }
  ctx.restore();
}

function drawShockwaves(groundPass) {
  for (const sw of game.shockwaves) {
    if (sw.groundOnly !== groundPass) continue;
    const progress = 1 - sw.life / sw.maxLife;
    const alpha = Math.max(0, sw.life / sw.maxLife);
    const pos = project(sw.x, sw.y, sw.groundOnly ? 0 : sw.z);
    const r = sw.maxRadius * progress * view.w * 0.42 * pos.scale;

    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = Math.max(1.5, 6 * alpha);
    ctx.beginPath();
    if (sw.groundOnly) {
      ctx.ellipse(pos.x, pos.groundY, r, r * 0.46, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(pos.x, pos.y, r * 0.65, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawLightningBolts() {
  if (game.lightningBolts.length === 0) return;
  ctx.save();
  for (const bolt of game.lightningBolts) {
    const alpha = Math.max(0, bolt.life / bolt.maxLife);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = bolt.color;
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 4.2 * alpha;
    ctx.beginPath();
    bolt.pts.forEach((pt, idx) => {
      const sp = project(pt.x, pt.y, pt.z);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8 * alpha;
    ctx.stroke();
  }
  ctx.restore();
}

// =============================================================================
// 4. 심판 · 펭귄 스프라이트 & 스월 피구공 렌더링
// =============================================================================
function drawReferee() {
  const ref = game.referee;
  const pos = project(ref.x, ref.y, ref.z || 0);
  const s = Math.max(0.2, pos.scale * (view.h / 600));

  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.groundY, 18 * s, 6.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const refAsset = assets.referee;
  if (refAsset && refAsset.status === 'loaded' && refAsset.rows) {
    const rowIdx = ref.phase === 'toss' ? 1 : 0;
    const rowFrames = refAsset.rows[rowIdx] || refAsset.rows[0];
    if (rowFrames && rowFrames.length > 0) {
      let colIdx = 0;
      if (rowIdx === 1) {
        colIdx = Math.max(0, Math.min(rowFrames.length - 1, Math.floor(ref.timer / 0.14)));
      } else {
        colIdx = ((Math.floor(game.time * 4) % rowFrames.length) + rowFrames.length) % rowFrames.length;
      }
      const frame = rowFrames[colIdx] || rowFrames[0];
      const baseTargetH = 92 * s;
      const pxScale = baseTargetH / Math.max(20, frame.scaleRef);
      const drawW = frame.w * pxScale;
      const drawH = frame.h * pxScale;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.drawImage(frame.canvas, -drawW * 0.5, -drawH + 4 * s, drawW, drawH);
      ctx.restore();
      return;
    }
  }

  // 기본 폴백 심판 그래픽
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.scale(s, s);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-9, -18, 6, 16);
  ctx.fillRect(3, -18, 6, 16);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-11, -30, 22, 14);
  ctx.fillStyle = '#bef264';
  ctx.beginPath();
  ctx.roundRect(-13, -52, 26, 24, 6);
  ctx.fill();
  const raise = ref.phase === 'toss' ? -22 : 0;
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-12, -46); ctx.lineTo(-18, -32 + raise);
  ctx.moveTo(12, -46); ctx.lineTo(18, -32 + raise);
  ctx.stroke();
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.arc(0, -61, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function getSpriteFrameIndex(p) {
  const clamp01 = (v) => Math.max(0, Math.min(0.9999, v));
  if (p.state === 'idle') return 0;
  if (p.state === 'walk') {
    const idx = Math.floor(p.animPhase * 0.8);
    return ((idx % 5) + 5) % 5;
  }
  if (p.state === 'jump') {
    if (p.vz > 0.65) return 1;
    if (p.vz > -0.35) return 2;
    if (p.z > 0.08) return 3;
    return 4;
  }
  if (p.state === 'catch') {
    const dur = Math.max(0.05, p.catchDuration || 0.30);
    return Math.floor(clamp01(1 - p.catchTimer / dur) * 5);
  }
  if (p.state === 'throw') {
    return Math.floor(clamp01(1 - p.stateTimer / 0.30) * 5);
  }
  if (p.state === 'hit') {
    return Math.floor(clamp01(1 - p.hitTimer / 0.78) * 5);
  }
  if (p.state === 'slide') {
    return Math.floor(clamp01(1 - p.slideTimer / 0.36) * 5);
  }
  return 0;
}

function drawFallbackSpeciesPenguin(p, sp) {
  if (p.state === 'slide') {
    ctx.translate(0, -10);
    ctx.fillStyle = sp.bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(2, 4, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(-22, 3, 6, 3.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(21, -2); ctx.lineTo(29, 1); ctx.lineTo(21, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(15, -3, 2.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const waddle = p.state === 'walk' ? Math.sin(p.animPhase) : 0;
  const bob = p.state === 'walk' ? Math.abs(Math.sin(p.animPhase)) * 3 : 0;
  ctx.translate(0, -bob);
  if (p.state === 'hit') ctx.rotate(-0.26);

  ctx.fillStyle = sp.id === 'emperor' ? '#334155' : '#f4a29e';
  ctx.beginPath();
  ctx.ellipse(-6, -2 + (p.state === 'jump' ? -5 : waddle * 3), 6, 3.5, 0, 0, Math.PI * 2);
  ctx.ellipse(7, -2 + (p.state === 'jump' ? -5 : -waddle * 3), 6, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = sp.bodyColor;
  ctx.beginPath();
  ctx.ellipse(0, -23, 15.5, 21.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.ellipse(3, -19, 10.5, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  if (sp.id === 'emperor') {
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.ellipse(4, -31, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (sp.id === 'macaroni') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(4, -40); ctx.lineTo(-4, -48);
    ctx.moveTo(6, -39); ctx.lineTo(2, -49);
    ctx.moveTo(8, -38); ctx.lineTo(9, -47);
    ctx.stroke();
  }

  ctx.fillStyle = sp.bodyColor;
  ctx.save();
  ctx.translate(-3, -24);
  let wingAngle = 0.25 + waddle * 0.35;
  if (p.state === 'jump') wingAngle = -1.15;
  else if (p.state === 'catch') wingAngle = -0.55;
  else if (p.state === 'throw') wingAngle = -0.85;
  else if (p.state === 'hit') wingAngle = -1.35;
  ctx.rotate(wingAngle);
  ctx.beginPath();
  ctx.ellipse(0, 7, 5, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (p.state === 'hit') {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -36); ctx.lineTo(9, -31);
    ctx.moveTo(9, -36); ctx.lineTo(4, -31);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(7.5, -34, sp.id === 'adelie' ? 4.3 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = sp.id === 'macaroni' ? '#dc2626' : '#0f172a';
    ctx.beginPath();
    ctx.arc(8.4, -34, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = sp.id === 'macaroni' ? '#ea580c' : (sp.id === 'little' ? '#334155' : '#f97316');
  ctx.beginPath();
  ctx.moveTo(12, -32);
  ctx.lineTo(21, -29);
  ctx.lineTo(12, -26);
  ctx.closePath();
  ctx.fill();
}

function drawPenguin(p) {
  const teamInfo = game.teams[p.team].info;
  const pos = project(p.x, p.y, p.z);
  const s = Math.max(0.2, pos.scale * (view.h / 600));
  const myTeam = getMyTeamIdx();
  const isMyCtrl = p.id === getMyControlledId();
  const isOppHumanCtrl = isRealOnlineMatch() && p.id === game.controlledIds[1 - myTeam];

  // 1. 그림자
  const shadowScale = Math.max(0.32, 1 - p.z * 0.42);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.groundY, (p.state === 'slide' ? 24 : 18) * s * shadowScale, 7 * s * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. 팀 구분 링 (왼쪽 팀: 하늘색 / 오른쪽 팀: 붉은색 — 상단 HUD 색상과 일치)
  const baseRingColor = p.team === 0 ? '#38bdf8' : '#fb7185';
  ctx.save();
  ctx.strokeStyle = isMyCtrl ? (p.team === 0 ? '#38bdf8' : '#f43f5e') : baseRingColor;
  ctx.globalAlpha = (isMyCtrl || isOppHumanCtrl) ? 1.0 : 0.65;
  ctx.lineWidth = isMyCtrl ? 3.4 : (isOppHumanCtrl ? 2.6 : 2.0);
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.groundY, (isMyCtrl ? 23.5 : 19) * s, (isMyCtrl ? 9.8 : 8) * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 3. 찬스볼 / 필살기 준비 오라
  const hasFullGauge = game.teams[p.team].gauge >= 100 && game.ball && game.ball.state === 'held' && game.ball.holderId === p.id;
  if (p.hasChanceBall || hasFullGauge) {
    const pulse = 1 + Math.sin(game.time * 15) * 0.14;
    const auraR = 38 * s * pulse;
    const grad = ctx.createRadialGradient(pos.x, pos.y - 24 * s, 4 * s, pos.x, pos.y - 24 * s, auraR);
    if (hasFullGauge) {
      grad.addColorStop(0, teamInfo.specialGlow + 'aa');
      grad.addColorStop(0.55, teamInfo.specialColor + '55');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grad.addColorStop(0, 'rgba(253, 224, 71, 0.62)');
      grad.addColorStop(0.6, 'rgba(56, 189, 248, 0.30)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 24 * s, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. 점프 정점 저스트 스파이크 반짝임
  const holdsBall = game.ball && game.ball.state === 'held' && game.ball.holderId === p.id;
  if (isMyCtrl && holdsBall && isPeakSweetSpot(p)) {
    const fl = 28 * s;
    ctx.save();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(pos.x - fl, pos.y - 28 * s); ctx.lineTo(pos.x + fl, pos.y - 28 * s);
    ctx.moveTo(pos.x, pos.y - 28 * s - fl); ctx.lineTo(pos.x, pos.y - 28 * s + fl);
    ctx.stroke();
    ctx.restore();
  }

  // 5. 캐치 타이밍 링
  if (p.catchTimer > 0) {
    const dur = Math.max(0.05, p.catchDuration || 0.30);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 22 * s, (25 + (dur - p.catchTimer) * 42) * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 6. 감전 경직 스파크
  if (p.stunTimer > 0) {
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 26 * s, 22 * s, game.time * 12, game.time * 12 + Math.PI * 1.2);
    ctx.stroke();
    ctx.restore();
  }

  // 7. 펭귄 본체 스프라이트 또는 폴백
  const spAsset = assets.sprites[teamInfo.id];
  const useSprite = spAsset && spAsset.status === 'loaded' && spAsset.frames;

  let drawnTopY = -56 * s;
  ctx.save();
  try {
    ctx.translate(pos.x, pos.y);
    if (p.invulnTimer > 0 && Math.floor(game.time * 16) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    if (useSprite) {
      const row = STATE_ROW_MAP[p.state] ?? 0;
      const rowFrames = spAsset.frames[row] || spAsset.frames[0];
      const rawCol = getSpriteFrameIndex(p);
      const col = Math.max(0, Math.min(rowFrames.length - 1, rawCol));
      const frame = rowFrames[col] || rowFrames[0];
      if (frame) {
        const baseTargetH = 68 * s;
        const pxScale = baseTargetH / Math.max(20, frame.scaleRef);
        const drawW = frame.w * pxScale;
        const drawH = frame.h * pxScale;
        drawnTopY = -drawH;

        ctx.scale(p.facing, 1);
        ctx.drawImage(frame.canvas, -drawW * 0.5, -drawH + 4 * s, drawW, drawH);
      }
    } else {
      ctx.scale(s * p.facing, s);
      drawFallbackSpeciesPenguin(p, teamInfo);
      drawnTopY = (p.state === 'slide' ? -28 : -54) * s;
    }
  } finally {
    ctx.restore();
  }

  // 8. 머리 위 배지 ("★선외야", "▼ 나", 상대 온라인 표시, 차징 바)
  const headY = pos.y + drawnTopY;

  if (p.isInitialOutfielder) {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
    ctx.beginPath();
    ctx.roundRect(pos.x - 23, headY - 15, 46, 15, 5);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 10px "Noto Sans KR"';
    ctx.textAlign = 'center';
    ctx.fillText('★선외야', pos.x, headY - 4);
  } else if (isMyCtrl) {
    ctx.fillStyle = p.team === 0 ? 'rgba(14, 165, 233, 0.94)' : 'rgba(244, 63, 94, 0.94)';
    ctx.beginPath();
    ctx.roundRect(pos.x - 18, headY - 16, 36, 15, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "Noto Sans KR"';
    ctx.textAlign = 'center';
    ctx.fillText('▼ 나', pos.x, headY - 5);
  } else if (isOppHumanCtrl) {
    ctx.fillStyle = 'rgba(100, 116, 139, 0.85)';
    ctx.beginPath();
    ctx.roundRect(pos.x - 20, headY - 16, 40, 15, 5);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px "Noto Sans KR"';
    ctx.textAlign = 'center';
    ctx.fillText('▼ 상대', pos.x, headY - 5);
  }

  // 파워 차징 바
  const chg = game.chargeStates[p.team];
  if (isMyCtrl && chg && chg.active) {
    const ratio = Math.min(1, chg.time / 0.75);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(pos.x - 22, headY - 26, 44, 6);
    ctx.fillStyle = ratio > 0.78 ? '#f43f5e' : '#facc15';
    ctx.fillRect(pos.x - 21, headY - 25, 42 * ratio, 4);
  }

  // 슬라이딩 쿨다운 미니바
  if (isMyCtrl && p.slideCooldown > 0) {
    const ratio = Math.max(0, Math.min(1, 1 - p.slideCooldown / 1.15));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(pos.x - 16, pos.groundY + 11, 32, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(pos.x - 16, pos.groundY + 11, 32 * ratio, 4);
  }
}

function drawBall(b) {
  const style = BALL_STYLES[selectedBallIdx] || BALL_STYLES[0];
  const pos = project(b.x, b.y, b.z);
  const r = (b.specialType ? 13.5 : 11.5) * pos.scale * (view.h / 600);

  // 1. 궤적 잔상
  for (let i = 0; i < b.trail.length; i++) {
    const t = b.trail[i];
    const tp = project(t.x, t.y, t.z);
    const alpha = (i + 1) / b.trail.length;
    let trailColor = style.trail;
    if (b.specialType === 'flame') trailColor = `rgba(249, 115, 22, ${alpha * 0.78})`;
    else if (b.specialType === 'lightning') trailColor = `rgba(250, 204, 21, ${alpha * 0.75})`;
    else if (b.specialType === 'star') trailColor = `rgba(56, 189, 248, ${alpha * 0.75})`;
    else if (b.specialType === 'diving') trailColor = `rgba(103, 232, 249, ${alpha * 0.78})`;
    else if (b.state === 'pass') trailColor = `rgba(52, 211, 153, ${alpha * 0.55})`;
    else if (b.isChance) trailColor = `rgba(253, 224, 71, ${alpha * 0.65})`;

    ctx.fillStyle = trailColor;
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, r * (0.38 + alpha * 0.68), 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. 바닥 그림자
  const shScale = Math.max(0.32, 1 - b.z * 0.48);
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.groundY, r * shScale, r * 0.42 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. 특수 광채 오라
  if (b.specialType || b.isChance) {
    const glowColor = b.specialType === 'flame' ? 'rgba(249, 115, 22, 0.55)'
      : b.specialType === 'lightning' ? 'rgba(250, 204, 21, 0.55)'
      : b.specialType === 'diving' ? 'rgba(103, 232, 249, 0.55)'
      : 'rgba(253, 224, 71, 0.48)';
    const g = ctx.createRadialGradient(pos.x, pos.y, r * 0.4, pos.x, pos.y, r * 2.1);
    g.addColorStop(0, glowColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. V360W 스타일 3갈래 스월 패널 피구공
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  const baseGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.1, 0, 0, r * 1.05);
  baseGrad.addColorStop(0, style.baseLight);
  baseGrad.addColorStop(0.65, style.baseMid);
  baseGrad.addColorStop(1, style.baseDark);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  ctx.save();
  ctx.rotate(b.spin);
  const panelGrad = ctx.createLinearGradient(-r, -r, r, r);
  panelGrad.addColorStop(0, style.panelLight);
  panelGrad.addColorStop(1, style.panelDark);
  ctx.fillStyle = panelGrad;
  ctx.strokeStyle = style.seam;
  ctx.lineWidth = 1.1;

  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.45, -r * 0.52, r * 1.05, -r * 0.18);
    ctx.arc(0, 0, r * 1.05, -0.17, 0.48);
    ctx.quadraticCurveTo(r * 0.42, -r * 0.08, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  const shine = ctx.createRadialGradient(-r * 0.34, -r * 0.34, r * 0.05, -r * 0.25, -r * 0.25, r * 0.72);
  shine.addColorStop(0, 'rgba(255,255,255,0.58)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();

  ctx.strokeStyle = b.specialType ? '#ffffff' : 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = b.specialType ? 1.8 : 1.2;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.stroke();
}

// =============================================================================
// 5. 날씨, 파티클, 팝업, 폭죽, 플래시, 배너, 필살기 컷인 오버레이
// =============================================================================
function drawWeatherOverlay() {
  const st = getCurrentStadium();
  if (st.weather === 'snow') {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (const s of game.snowflakes) {
      ctx.beginPath();
      ctx.arc(s.x * view.w, s.y * view.h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawParticles() {
  for (const pt of game.particles) {
    const pos = project(pt.x, pt.y, pt.z);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    const sz = pt.size * pos.scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pt.rot);
    ctx.fillStyle = pt.color;

    if (pt.shape === 'star') {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a1 = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const a2 = a1 + Math.PI / 5;
        if (i === 0) ctx.moveTo(Math.cos(a1) * sz * 1.4, Math.sin(a1) * sz * 1.4);
        else ctx.lineTo(Math.cos(a1) * sz * 1.4, Math.sin(a1) * sz * 1.4);
        ctx.lineTo(Math.cos(a2) * sz * 0.6, Math.sin(a2) * sz * 0.6);
      }
      ctx.closePath();
      ctx.fill();
    } else if (pt.shape === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(0, -sz * 1.4); ctx.lineTo(sz * 0.9, 0);
      ctx.lineTo(0, sz * 1.4);  ctx.lineTo(-sz * 0.9, 0);
      ctx.closePath();
      ctx.fill();
    } else if (pt.shape === 'spark') {
      ctx.fillRect(-sz * 1.5, -sz * 0.35, sz * 3.0, sz * 0.7);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, sz, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawPopups() {
  for (const pop of game.popups) {
    const pos = project(pop.x, pop.y, pop.z);
    ctx.save();
    ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
    ctx.font = `900 ${pop.size}px "Jua", "Noto Sans KR"`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.lineWidth = 4;
    ctx.strokeText(pop.text, pos.x, pos.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pos.x, pos.y);
    ctx.restore();
  }
}

function drawConfetti() {
  if (game.confetti.length === 0) return;
  ctx.save();
  for (const cf of game.confetti) {
    ctx.save();
    ctx.translate(cf.x * view.w, cf.y * view.h);
    ctx.rotate(cf.rot);
    ctx.fillStyle = cf.color;
    ctx.fillRect(-cf.size * 0.5, -cf.size * 0.3, cf.size, cf.size * 0.6);
    ctx.restore();
  }
  ctx.restore();
}

function drawScreenFlash() {
  if (game.screenFlash.alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = game.screenFlash.alpha;
  ctx.fillStyle = game.screenFlash.color;
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.restore();
}

function drawBanner() {
  if (game.banner.timer <= 0) return;
  const alpha = Math.min(1, game.banner.timer * 2.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  const cx = view.w * 0.5;
  const cy = view.h * 0.16;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.beginPath();
  ctx.roundRect(cx - 220, cy - 30, 440, 62, 16);
  ctx.fill();
  ctx.strokeStyle = game.banner.color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = 'bold 22px "Jua", "Noto Sans KR"';
  ctx.fillStyle = game.banner.color;
  ctx.textAlign = 'center';
  ctx.fillText(game.banner.text, cx, cy - 2);

  if (game.banner.subtext) {
    ctx.font = 'bold 12px "Noto Sans KR"';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(game.banner.subtext, cx, cy + 20);
  }
  ctx.restore();
}

function drawCutinOverlay() {
  if (!game.cutin.active || !game.cutin.species) return;
  const sp = game.cutin.species;
  const progress = 1 - game.cutin.timer / game.cutin.maxTimer;
  const slideIn = Math.min(1, progress * 5.2);
  const cy = view.h * 0.48;
  const bandH = view.h * 0.30;

  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
  ctx.fillRect(0, 0, view.w, view.h);

  const grad = ctx.createLinearGradient(0, cy - bandH / 2, view.w, cy + bandH / 2);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.45, sp.specialColor);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, cy - bandH / 2, view.w, bandH);

  ctx.strokeStyle = sp.specialGlow;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, cy - bandH / 2); ctx.lineTo(view.w, cy - bandH / 2);
  ctx.moveTo(0, cy + bandH / 2); ctx.lineTo(view.w, cy + bandH / 2);
  ctx.stroke();

  // 스피드 라인
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const ly = cy - bandH * 0.42 + (i / 9) * bandH * 0.84;
    const offset = ((progress * 1400 + i * 190) % (view.w + 260)) - 130;
    ctx.beginPath();
    ctx.moveTo(offset, ly);
    ctx.lineTo(offset + 140, ly);
    ctx.stroke();
  }

  // 확대된 펭귄 초상화
  const portraitX = game.cutin.teamIdx === 0
    ? view.w * (0.24 * slideIn)
    : view.w * (1 - 0.24 * slideIn);
  const spAsset = assets.sprites[sp.id];
  if (spAsset && spAsset.status === 'loaded' && spAsset.frames && spAsset.frames[3]) {
    const frame = spAsset.frames[3][1] || spAsset.frames[0][0];
    const targetH = bandH * 1.05;
    const sc = targetH / Math.max(20, frame.scaleRef);
    const dw = frame.w * sc;
    const dh = frame.h * sc;
    ctx.save();
    ctx.translate(portraitX, cy + dh * 0.42);
    ctx.scale(game.cutin.teamIdx === 0 ? 1 : -1, 1);
    ctx.drawImage(frame.canvas, -dw * 0.5, -dh, dw, dh);
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(portraitX, cy + 52);
    ctx.scale(game.cutin.teamIdx === 0 ? 2.6 : -2.6, 2.6);
    drawFallbackSpeciesPenguin({ state: 'throw', animPhase: 0 }, sp);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.font = 'bold 18px "Noto Sans KR"';
  ctx.fillStyle = '#fef9c3';
  ctx.fillText(`${sp.icon} ${sp.name} 필살기`, view.w * 0.55, cy - 22);

  ctx.font = '900 44px "Jua", "Noto Sans KR"';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7;
  ctx.strokeText(`${sp.specialName}!!`, view.w * 0.55, cy + 28);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${sp.specialName}!!`, view.w * 0.55, cy + 28);
  ctx.restore();
}