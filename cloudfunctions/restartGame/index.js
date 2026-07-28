// 云函数：再来一局（重置当前房间）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { gameId } = event;

  const doc = await db.collection('rooms').doc(gameId).get();
  const room = doc.data;
  if (room.status !== 'ended') return { code: -1, msg: '游戏未结束' };

  // 交换黑白方
  const players = room.players.map(p => ({ ...p, side: p.side === 'black' ? 'white' : 'black' }));

  await db.collection('rooms').doc(gameId).update({
    data: {
      board: Array(15).fill(null).map(() => Array(15).fill(null)),
      currentPlayer: 'black',
      moves: [],
      p1UndoCount: 0,
      p2UndoCount: 0,
      undoRequested: null,
      status: 'playing',
      winner: null,
      winningStones: [],
      endedBy: null,
      players,
      updatedAt: db.serverDate()
    }
  });

  room.board = Array(15).fill(null).map(() => Array(15).fill(null));
  room.currentPlayer = 'black';
  room.moves = [];
  room.p1UndoCount = 0;
  room.p2UndoCount = 0;
  room.undoRequested = null;
  room.status = 'playing';
  room.winner = null;
  room.winningStones = [];
  room.endedBy = null;
  room.players = players;

  return { code: 0, room };
};
