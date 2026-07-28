// 云函数：结束游戏
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { gameId, endType = 'surrender' } = event;

  const doc = await db.collection('rooms').doc(gameId).get();
  const room = doc.data;
  if (room.status !== 'playing') return { code: -1, msg: '游戏不在进行中' };

  const me = room.players.find(p => p.openid === openid);
  if (!me) return { code: -1, msg: '非本房间玩家' };

  room.status = 'ended';
  room.winner = me.side === 'black' ? 'white' : 'black';
  room.endedBy = openid;
  room.endType = endType;

  await db.collection('rooms').doc(gameId).update({
    data: { status: 'ended', winner: room.winner, endedBy: openid, endType, updatedAt: db.serverDate() }
  });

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
      endedBy: openid,
      createdAt: db.serverDate()
    }
  });

  return { code: 0, room };
};
