// 云函数：落子
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const BOARD_SIZE = 15;

function checkWin(board, row, col, player) {
  const dirs = [[0,1],[1,0],[1,1],[1,-1]];
  for (const [dr, dc] of dirs) {
    let stones = [{row, col}];
    for (let i = 1; i < 5; i++) {
      const r = row + dr * i, c = col + dc * i;
      if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r][c] === player) stones.push({row: r, col: c});
      else break;
    }
    for (let i = 1; i < 5; i++) {
      const r = row - dr * i, c = col - dc * i;
      if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r][c] === player) stones.unshift({row: r, col: c});
      else break;
    }
    if (stones.length >= 5) return stones.slice(0, 5);
  }
  return null;
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { gameId, row, col } = event;

  const docRes = await db.collection('rooms').doc(gameId).get();
  const room = docRes.data;
  if (room.status !== 'playing') return { code: -1, msg: '游戏未在进行中' };

  // 找到当前用户在房间中的身份
  const myPlayer = room.players.find(p => p.openid === openid);
  if (!myPlayer) return { code: -1, msg: '你不是该房间的玩家' };
  if (room.currentPlayer !== myPlayer.side) return { code: -1, msg: '还没轮到你' };
  if (room.board[row][col]) return { code: -1, msg: '此处已有棋子' };

  room.board[row][col] = room.currentPlayer;
  room.moves.push({ row, col, player: room.currentPlayer });

  const winStones = checkWin(room.board, row, col, room.currentPlayer);
  if (winStones) {
    room.status = 'ended';
    room.winner = room.currentPlayer;
    room.winningStones = winStones;
  } else if (room.moves.length === BOARD_SIZE * BOARD_SIZE) {
    room.status = 'ended';
    room.winner = 'draw';
  } else {
    room.currentPlayer = room.currentPlayer === 'black' ? 'white' : 'black';
  }

  room.undoRequested = null;

  await db.collection('rooms').doc(gameId).update({
    data: {
      board: room.board,
      moves: room.moves,
      currentPlayer: room.currentPlayer,
      status: room.status,
      winner: room.winner,
      winningStones: room.winningStones || [],
      undoRequested: _.set(null),
      turnStartTime: room.status === 'playing' ? db.serverDate() : null,
      updatedAt: db.serverDate()
    }
  });

  // 游戏结束，记录到本地可读的集合
  if (room.status === 'ended') {
    const blackStones = room.moves.filter(m => m.player === 'black').length;
    const whiteStones = room.moves.filter(m => m.player === 'white').length;
    await db.collection('game_records').add({
      data: {
        gameId,
        blackPlayer: room.players.find(p => p.side === 'black').openid,
        blackNickName: (room.players.find(p => p.side === 'black') || {}).nickName || '我',
        whitePlayer: room.players.find(p => p.side === 'white').openid,
        whiteNickName: (room.players.find(p => p.side === 'white') || {}).nickName || '我',
        winner: room.winner,
        blackStones, whiteStones,
        p1Revoked: room.p1UndoCount > 0,
        p2Revoked: room.p2UndoCount > 0,
        endedBy: null,
        createdAt: db.serverDate()
      }
    });
  }

  return { code: 0, room };
};
