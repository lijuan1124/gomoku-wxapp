// 云函数: 游戏操作（悔棋/再来一局）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { gameId, action } = event;

  const doc = await db.collection('rooms').doc(gameId).get();
  const room = doc.data;

  const me = room.players.find(p => p.openid === openid);
  if (!me) return { code: -1, msg: '非本房间玩家' };
  const mySide = me.side;

  // ---- 请求悔棋 ----
  if (action === 'request') {
    if (room.status !== 'playing') return { code: -1, msg: '游戏未在进行' };
    if (room.moves.length === 0) return { code: -1, msg: '无棋子可悔' };
    const last = room.moves[room.moves.length - 1];
    if (last.player !== mySide) return { code: -1, msg: '最后一步不是你下的' };
    if (room.currentPlayer === mySide) return { code: -1, msg: '对方已下棋，不能悔棋' };
    const used = mySide === 'black' ? room.p1UndoCount : room.p2UndoCount;
    if (used >= room.maxUndo) return { code: -1, msg: '悔棋次数已用完' };
    await db.collection('rooms').doc(gameId).update({
      data: { undoRequested: _.set({ by: mySide }), updatedAt: db.serverDate() }
    });
    room.undoRequested = { by: mySide };
    return { code: 0, room };
  }

  // ---- 确认悔棋 ----
  if (action === 'confirm') {
    if (!room.undoRequested || room.undoRequested.by === mySide) return { code: -1, msg: '无待确认的悔棋' };
    const last = room.moves.pop();
    room.board[last.row][last.col] = null;
    room.currentPlayer = last.player;
    if (last.player === 'black') room.p1UndoCount++; else room.p2UndoCount++;
    await db.collection('rooms').doc(gameId).update({
      data: {
        board: room.board, moves: room.moves, currentPlayer: room.currentPlayer,
        winningStones: [], undoRequested: _.set(null),
        p1UndoCount: room.p1UndoCount, p2UndoCount: room.p2UndoCount,
        updatedAt: db.serverDate()
      }
    });
    return { code: 0, room };
  }

  // ---- 拒绝悔棋 ----
  if (action === 'reject') {
    if (!room.undoRequested || room.undoRequested.by === mySide) return { code: -1, msg: '无待确认的悔棋' };
    await db.collection('rooms').doc(gameId).update({
      data: { undoRequested: _.set(null), updatedAt: db.serverDate() }
    });
    return { code: 0, room };
  }

  // ---- 请求再来一局 ----
  if (action === 'requestRematch') {
    if (room.status !== 'ended') return { code: -1, msg: '游戏未结束' };
    await db.collection('rooms').doc(gameId).update({
      data: { rematchRequested: _.set({ by: mySide }), updatedAt: db.serverDate() }
    });
    return { code: 0, room };
  }

  // ---- 确认再来一局 ----
  if (action === 'confirmRematch') {
    if (room.status !== 'ended') return { code: -1, msg: '游戏未结束' };
    if (!room.rematchRequested || room.rematchRequested.by === mySide) return { code: -1, msg: '不是你发起的' };

    const players = room.players.map(p => ({ ...p, side: p.side === 'black' ? 'white' : 'black' }));
    const now = db.serverDate();
    await db.collection('rooms').doc(gameId).update({
      data: {
        board: Array(15).fill(null).map(() => Array(15).fill(null)),
        currentPlayer: 'black', moves: [], p1UndoCount: 0, p2UndoCount: 0,
        undoRequested: _.set(null), rematchRequested: _.set(null),
        status: 'playing', winner: null, winningStones: [], endedBy: null,
        turnStartTime: now,
        players, updatedAt: now
      }
    });
    room.board = Array(15).fill(null).map(() => Array(15).fill(null));
    room.currentPlayer = 'black'; room.moves = []; room.p1UndoCount = 0; room.p2UndoCount = 0;
    room.status = 'playing'; room.winner = null; room.winningStones = []; room.endedBy = null;
    room.players = players; room.rematchRequested = null;
    return { code: 0, room };
  }

  // ---- 拒绝再来一局 ----
  if (action === 'rejectRematch') {
    if (!room.rematchRequested || room.rematchRequested.by === mySide) return { code: -1, msg: '不是你发起的' };
    await db.collection('rooms').doc(gameId).update({
      data: { rematchRequested: _.set(null), updatedAt: db.serverDate() }
    });
    return { code: 0, room };
  }

  return { code: -1, msg: '未知操作' };
};
