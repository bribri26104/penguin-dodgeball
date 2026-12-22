/**
 * =============================================================================
 * 펭귄 피구 (Penguin Dodgeball) - 실시간 온라인 대기실 & 1:1 대전 중계 서버
 * - Express: public/ 정적 파일(HTML, CSS, JS, PNG 에셋) 서빙
 * - Socket.IO: 학급 방 코드 대기실, 관리자 랜덤 매칭, 호스트-게스트 실시간 1:1 동기화
 * =============================================================================
 */

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingInterval: 15000,
  pingTimeout: 25000
});

const PORT = process.env.PORT || 3000;

// public 폴더 정적 서빙 (브라우저에서 PNG 투명화 시 보안 차단 없이 즉시 동작)
app.use(express.static(path.join(__dirname, 'public')));

// Render 헬스 체크 및 서버 깨어남 확인용 엔드포인트
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'penguin-dodgeball',
    uptimeSec: Math.floor(process.uptime()),
    activeRooms: rooms.size
  });
});

// =============================================================================
// 인메모리 학급 대기실 & 매치 관리
// =============================================================================
const SPECIES_COUNT = 4; // 0: 황제, 1: 쇠푸른, 2: 마카로니, 3: 아델리
const STADIUM_COUNT = 3; // 0: 체육관, 1: 남극, 2: 바닷가
const BALL_COUNT = 3;    // 0: 옐로우·블루, 1: 레드·화이트, 2: 민트·퍼플

const DEMO_NAMES = [
  '눈송이', '빙하왕', '참치헌터', '남극질주',
  '얼음스파이크', '파도타기', '눈보라', '황금펭귄'
];

/**
 * rooms: Map<roomCode, {
 *   code: string,
 *   students: Map<studentId, StudentInfo>,
 *   matches: Map<matchId, MatchInfo>,
 *   demoSeq: number,
 *   matchSeq: number
 * }>
 */
const rooms = new Map();

// socket.id -> { roomCode, studentId, activeMatchId }
const socketMeta = new Map();

function sanitizeRoomCode(raw) {
  const cleaned = String(raw || 'WINTER1')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 12);
  return cleaned || 'WINTER1';
}

function getOrCreateRoom(rawCode) {
  const code = sanitizeRoomCode(rawCode);
  if (!rooms.has(code)) {
    rooms.set(code, {
      code,
      students: new Map(),
      matches: new Map(),
      demoSeq: 1,
      matchSeq: 1
    });
  }
  return rooms.get(code);
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function serializeRoomState(room) {
  const roster = Array.from(room.students.values())
    .sort((a, b) => a.joinedAt - b.joinedAt);
  const matches = Array.from(room.matches.values())
    .sort((a, b) => a.createdAt - b.createdAt);
  return {
    roomCode: room.code,
    roster,
    matches
  };
}

function broadcastRoomState(room) {
  io.to(`room:${room.code}`).emit('room:state', serializeRoomState(room));
}

function cleanupEmptyRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  const socketsInRoom = io.sockets.adapter.rooms.get(`room:${code}`);
  if ((!socketsInRoom || socketsInRoom.size === 0) && room.students.size === 0) {
    rooms.delete(code);
  }
}

// =============================================================================
// Socket.IO 이벤트 핸들러
// =============================================================================
io.on('connection', (socket) => {
  socketMeta.set(socket.id, {
    roomCode: null,
    studentId: socket.id,
    activeMatchId: null
  });

  /**
   * 1. 학급 방 코드 입장 / 변경
   */
  socket.on('room:join', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const nextCode = sanitizeRoomCode(payload.roomCode);

      // 기존 방에서 퇴장 처리
      if (meta.roomCode && meta.roomCode !== nextCode) {
        const prevRoom = rooms.get(meta.roomCode);
        socket.leave(`room:${meta.roomCode}`);
        if (prevRoom && prevRoom.students.has(socket.id)) {
          prevRoom.students.delete(socket.id);
          broadcastRoomState(prevRoom);
        }
        cleanupEmptyRoom(meta.roomCode);
      }

      const room = getOrCreateRoom(nextCode);
      meta.roomCode = room.code;
      meta.activeMatchId = null;
      socket.join(`room:${room.code}`);

      const state = serializeRoomState(room);
      socket.emit('room:state', state);
      if (typeof ack === 'function') ack({ ok: true, socketId: socket.id, state });
    } catch (err) {
      console.error('[room:join error]', err);
      if (typeof ack === 'function') ack({ ok: false, error: '방 입장에 실패했습니다.' });
    }
  });

  /**
   * 2. 학생 대기실 등록 / 닉네임·팀 변경
   */
  socket.on('student:join_lobby', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const room = getOrCreateRoom(payload.roomCode || meta.roomCode);
      if (meta.roomCode !== room.code) {
        if (meta.roomCode) socket.leave(`room:${meta.roomCode}`);
        meta.roomCode = room.code;
        socket.join(`room:${room.code}`);
      }

      const nickname = String(payload.nickname || '').trim().slice(0, 12);
      if (!nickname) {
        if (typeof ack === 'function') ack({ ok: false, error: '닉네임을 입력해 주세요.' });
        return;
      }

      let teamIdx = Number(payload.teamIdx);
      if (!Number.isInteger(teamIdx) || teamIdx < -1 || teamIdx >= SPECIES_COUNT) {
        teamIdx = -1; // 미정(매칭 시 랜덤 배정)
      }

      const existing = room.students.get(socket.id);
      const studentRecord = {
        userId: socket.id,
        nickname,
        teamIdx,
        status: existing && existing.status === 'matched' ? 'matched' : 'waiting',
        matchId: existing ? existing.matchId : null,
        isDemo: false,
        joinedAt: existing ? existing.joinedAt : Date.now()
      };

      room.students.set(socket.id, studentRecord);
      broadcastRoomState(room);

      if (typeof ack === 'function') ack({ ok: true, student: studentRecord });
    } catch (err) {
      console.error('[student:join_lobby error]', err);
      if (typeof ack === 'function') ack({ ok: false, error: '대기실 등록 중 오류가 발생했습니다.' });
    }
  });

  /**
   * 3. 학생 대기실 나가기
   */
  socket.on('student:leave_lobby', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const code = sanitizeRoomCode(payload.roomCode || meta.roomCode);
      const room = rooms.get(code);
      if (room && room.students.has(socket.id)) {
        room.students.delete(socket.id);
        meta.activeMatchId = null;
        broadcastRoomState(room);
      }
      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      console.error('[student:leave_lobby error]', err);
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  /**
   * 4. 경기 종료 후 대기실 복귀 (재매칭 대기)
   */
  socket.on('student:return_lobby', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const code = sanitizeRoomCode(payload.roomCode || meta.roomCode);
      const room = rooms.get(code);
      meta.activeMatchId = null;
      if (room && room.students.has(socket.id)) {
        const st = room.students.get(socket.id);
        st.status = 'waiting';
        st.matchId = null;
        // 원래 미정(-1)을 선택하고 싶다면 유지, 아니면 현재 선택 유지
        if (typeof payload.teamIdx === 'number' && payload.teamIdx >= -1 && payload.teamIdx < SPECIES_COUNT) {
          st.teamIdx = payload.teamIdx;
        }
        broadcastRoomState(room);
      }
      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      console.error('[student:return_lobby error]', err);
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  /**
   * 5. 관리자: 테스트 학생(AI 봇) 1명 추가 (혼자 테스트 & 홀수 인원 보충용)
   */
  socket.on('admin:add_demo', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const room = getOrCreateRoom(payload.roomCode || meta.roomCode);
      const seq = room.demoSeq++;
      const demoId = `DEMO_${Date.now()}_${seq}`;
      const name = `${DEMO_NAMES[(seq - 1) % DEMO_NAMES.length]}${seq}`;
      const teamChoice = Math.random() < 0.45 ? -1 : Math.floor(Math.random() * SPECIES_COUNT);

      room.students.set(demoId, {
        userId: demoId,
        nickname: `${name} (봇)`,
        teamIdx: teamChoice,
        status: 'waiting',
        matchId: null,
        isDemo: true,
        joinedAt: Date.now()
      });

      broadcastRoomState(room);
      if (typeof ack === 'function') ack({ ok: true, name });
    } catch (err) {
      console.error('[admin:add_demo error]', err);
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  /**
   * 6. 관리자: 랜덤 매칭 및 1:1 경기 자동 시작
   * - 팀 미정(-1) 학생은 4대 종족 중 랜덤 배정
   * - 피구공 종류는 항상 3종 중 랜덤 배정
   */
  socket.on('admin:start_matching', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const room = getOrCreateRoom(payload.roomCode || meta.roomCode);

      // 대기 중이거나 직전 부전승(bye)이었던 학생들 수집
      const candidates = Array.from(room.students.values()).filter(
        (s) => s.status === 'waiting' || s.status === 'bye'
      );

      if (candidates.length < 2) {
        if (typeof ack === 'function') {
          ack({ ok: false, error: '랜덤 매칭을 시작하려면 대기 중인 학생이 최소 2명 이상 필요합니다.' });
        }
        return;
      }

      const shuffled = shuffleArray(candidates);
      const pairCount = Math.floor(shuffled.length / 2);
      const adminStadiumIdx = Number(payload.stadiumIdx);
      const formation = ['balanced', 'topbottom', 'sides'].includes(payload.formation)
        ? payload.formation
        : 'balanced';

      const createdMatches = [];
      const now = Date.now();

      for (let i = 0; i < pairCount; i++) {
        let p1 = shuffled[i * 2];
        let p2 = shuffled[i * 2 + 1];

        // 한 명이 실제 학생이고 한 명이 테스트 봇이면 실제 학생을 호스트(왼쪽)로 배치
        if (p1.isDemo && !p2.isDemo) {
          const tmp = p1;
          p1 = p2;
          p2 = tmp;
        }

        // 팀 미선택(-1) 시 4대 펭귄 종족 중 랜덤 배정
        const hostTeamIdx = (p1.teamIdx >= 0 && p1.teamIdx < SPECIES_COUNT)
          ? p1.teamIdx
          : Math.floor(Math.random() * SPECIES_COUNT);
        const guestTeamIdx = (p2.teamIdx >= 0 && p2.teamIdx < SPECIES_COUNT)
          ? p2.teamIdx
          : Math.floor(Math.random() * SPECIES_COUNT);

        // 피구공은 항상 3종 중 랜덤 배정
        const ballIdx = Math.floor(Math.random() * BALL_COUNT);

        // 경기장은 관리자 선택 또는 랜덤(-1)
        const stadiumIdx = (Number.isInteger(adminStadiumIdx) && adminStadiumIdx >= 0 && adminStadiumIdx < STADIUM_COUNT)
          ? adminStadiumIdx
          : Math.floor(Math.random() * STADIUM_COUNT);

        const matchId = `${room.code}_M${room.matchSeq++}_${now}`;
        const isVsBot = p1.isDemo || p2.isDemo;

        const matchInfo = {
          matchId,
          roomCode: room.code,
          hostUid: p1.userId,
          guestUid: p2.userId,
          hostName: p1.nickname,
          guestName: p2.nickname,
          hostTeamIdx,
          guestTeamIdx,
          stadiumIdx,
          ballIdx,
          formation,
          isVsBot,
          status: 'playing', // 'playing' | 'finished' | 'aborted'
          winnerSide: null,  // 0: host, 1: guest
          winnerName: null,
          createdAt: now + i
        };

        room.matches.set(matchId, matchInfo);
        createdMatches.push(matchInfo);

        // 학생 상태 업데이트 (랜덤 배정된 팀 반영)
        p1.teamIdx = hostTeamIdx;
        p1.status = 'matched';
        p1.matchId = matchId;

        p2.teamIdx = guestTeamIdx;
        p2.status = 'matched';
        p2.matchId = matchId;

        // 실제 소켓에 매치 시작 알림 전송
        if (!p1.isDemo) {
          const hostMeta = socketMeta.get(p1.userId);
          if (hostMeta) hostMeta.activeMatchId = matchId;
          io.to(p1.userId).emit('match:assigned', { match: matchInfo, mySide: 0 });
        }
        if (!p2.isDemo) {
          const guestMeta = socketMeta.get(p2.userId);
          if (guestMeta) guestMeta.activeMatchId = matchId;
          io.to(p2.userId).emit('match:assigned', { match: matchInfo, mySide: 1 });
        }
      }

      // 홀수 인원 처리 (부전승 대기 안내)
      let byeStudent = null;
      if (shuffled.length % 2 === 1) {
        byeStudent = shuffled[shuffled.length - 1];
        byeStudent.status = 'bye';
        byeStudent.matchId = null;
        if (!byeStudent.isDemo) {
          io.to(byeStudent.userId).emit('match:bye', {
            message: '인원이 홀수여서 이번 라운드는 부전승 대기입니다. 다음 라운드에 우선 배정됩니다!'
          });
        }
      }

      broadcastRoomState(room);

      if (typeof ack === 'function') {
        ack({
          ok: true,
          pairCount,
          hasBye: !!byeStudent,
          matches: createdMatches
        });
      }
    } catch (err) {
      console.error('[admin:start_matching error]', err);
      if (typeof ack === 'function') ack({ ok: false, error: '매칭 생성 중 오류가 발생했습니다.' });
    }
  });

  /**
   * 7. 관리자: 대기실 & 대진표 초기화
   */
  socket.on('admin:reset_room', (payload = {}, ack) => {
    try {
      const meta = socketMeta.get(socket.id);
      const room = getOrCreateRoom(payload.roomCode || meta.roomCode);

      // 진행 중인 경기 취소 통보
      for (const m of room.matches.values()) {
        if (m.status === 'playing') {
          if (!m.hostUid.startsWith('DEMO_')) io.to(m.hostUid).emit('match:force_lobby');
          if (!m.guestUid.startsWith('DEMO_')) io.to(m.guestUid).emit('match:force_lobby');
        }
      }

      room.matches.clear();

      for (const [uid, st] of room.students.entries()) {
        if (st.isDemo) {
          room.students.delete(uid);
        } else {
          st.status = 'waiting';
          st.matchId = null;
          const m = socketMeta.get(uid);
          if (m) m.activeMatchId = null;
        }
      }

      broadcastRoomState(room);
      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      console.error('[admin:reset_room error]', err);
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  /**
   * 8. 실시간 1:1 경기 동기화 중계 (호스트 권위 + 게스트 입력 전송)
   */
  // 게스트(오른쪽) -> 호스트(왼쪽) 키 입력 전송
  socket.on('match:guest_input', (payload = {}) => {
    const meta = socketMeta.get(socket.id);
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const match = room.matches.get(payload.matchId);
    if (!match || match.status !== 'playing' || match.guestUid !== socket.id) return;

    io.to(match.hostUid).emit('match:guest_input', {
      matchId: match.matchId,
      input: payload.input
    });
  });

  // 호스트(왼쪽) -> 게스트(오른쪽) 압축 상태 스냅샷 전송 (~25Hz)
  socket.on('match:state_sync', (payload = {}) => {
    const meta = socketMeta.get(socket.id);
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const match = room.matches.get(payload.matchId);
    if (!match || match.status !== 'playing' || match.hostUid !== socket.id || match.isVsBot) return;

    io.to(match.guestUid).emit('match:state_sync', {
      matchId: match.matchId,
      snapshot: payload.snapshot
    });
  });

  // 호스트 -> 게스트 단발 연출 이벤트(효과음, 배너, 팝업, 컷인, 번개, 충격파) 전송
  socket.on('match:event', (payload = {}) => {
    const meta = socketMeta.get(socket.id);
    if (!meta || !meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const match = room.matches.get(payload.matchId);
    if (!match || match.hostUid !== socket.id || match.isVsBot) return;

    io.to(match.guestUid).emit('match:event', {
      matchId: match.matchId,
      event: payload.event
    });
  });

  /**
   * 9. 경기 종료 결과 보고 -> 관리자 대진표 실시간 승자 반영
   */
  socket.on('match:finish', (payload = {}) => {
    try {
      const meta = socketMeta.get(socket.id);
      if (!meta || !meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const match = room.matches.get(payload.matchId);
      if (!match || match.status !== 'playing') return;

      // 호스트 또는 봇전 플레이어만 종료 확정
      if (match.hostUid !== socket.id && match.guestUid !== socket.id) return;

      const winnerSide = payload.winnerSide === 1 ? 1 : 0;
      match.status = 'finished';
      match.winnerSide = winnerSide;
      match.winnerName = winnerSide === 0 ? match.hostName : match.guestName;

      // 양쪽 클라이언트에게 최종 결과 통보
      const resultPayload = {
        matchId: match.matchId,
        winnerSide,
        winnerName: match.winnerName,
        stats: payload.stats || null
      };

      if (!match.hostUid.startsWith('DEMO_')) {
        io.to(match.hostUid).emit('match:ended', resultPayload);
      }
      if (!match.guestUid.startsWith('DEMO_')) {
        io.to(match.guestUid).emit('match:ended', resultPayload);
      }

      broadcastRoomState(room);
    } catch (err) {
      console.error('[match:finish error]', err);
    }
  });

  /**
   * 10. 접속 종료(중도 이탈) 처리
   */
  socket.on('disconnect', () => {
    try {
      const meta = socketMeta.get(socket.id);
      socketMeta.delete(socket.id);
      if (!meta || !meta.roomCode) return;

      const room = rooms.get(meta.roomCode);
      if (!room) return;

      // 대기실 목록에서 제거
      const wasInRoster = room.students.delete(socket.id);

      // 진행 중이던 경기가 있으면 상대에게 알림 및 부전승 처리
      let matchChanged = false;
      for (const match of room.matches.values()) {
        if (match.status === 'playing' && (match.hostUid === socket.id || match.guestUid === socket.id)) {
          const leftWasHost = match.hostUid === socket.id;
          const remainUid = leftWasHost ? match.guestUid : match.hostUid;
          match.status = 'finished';
          match.winnerSide = leftWasHost ? 1 : 0;
          match.winnerName = (leftWasHost ? match.guestName : match.hostName) + ' (기권승)';
          matchChanged = true;

          if (remainUid && !remainUid.startsWith('DEMO_')) {
            io.to(remainUid).emit('match:opponent_left', {
              matchId: match.matchId,
              message: '상대 선수가 접속을 종료하여 기권승으로 처리되었습니다!'
            });
          }
        }
      }

      if (wasInRoster || matchChanged) {
        broadcastRoomState(room);
      }
      cleanupEmptyRoom(meta.roomCode);
    } catch (err) {
      console.error('[disconnect cleanup error]', err);
    }
  });
});

server.listen(PORT, () => {
  console.log(`🐧 펭귄 피구 온라인 서버 실행 중: http://localhost:${PORT}`);
});