// 云函数：创建房间
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

function genRoomCode() {
  return String(Math.floor(10000 + Math.random() * 90000));
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { maxUndo = 1, nickName = '我' } = event;

  let roomCode;
  for (let i = 0; i < 10; i++) {
    roomCode = genRoomCode();
    const exist = await db.collection('rooms').where({ roomCode }).count();
    if (exist.total === 0) break;
  }

  const now = db.serverDate();
  const room = {
    roomCode,
    players: [{ openid, side: 'black', nickName }],
    board: Array(15).fill(null).map(() => Array(15).fill(null)),
    currentPlayer: 'black',
    moves: [],
    maxUndo: Math.max(0, Math.min(3, maxUndo)),
    p1UndoCount: 0,
    p2UndoCount: 0,
    status: 'waiting',
    winner: null,
    winningStones: [],
    endedBy: null,
    turnStartTime: now,
    createdAt: now
  };

  try {
    const res = await db.collection('rooms').add({ data: room });
    return { code: 0, gameId: res._id, roomCode, room };
  } catch (e) {
    console.error('[createGame] add error:', e);
    return { code: -1, msg: '数据库写入失败: ' + e.errMsg || e.message };
  }
};
