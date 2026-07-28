// 云函数：加入房间
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { roomCode, nickName = '我' } = event;

  const res = await db.collection('rooms').where({ roomCode }).get();
  if (res.data.length === 0) return { code: -1, msg: '房间不存在' };

  const room = res.data[0];
  if (room.status !== 'waiting') return { code: -1, msg: '房间已满' };
  if (room.players[0].openid === openid) return { code: -1, msg: '不能加入自己创建的房间' };

  // 添加第二个玩家，开始游戏
  const now = db.serverDate();
  await db.collection('rooms').doc(room._id).update({
    data: {
      players: room.players.concat({ openid, side: 'white', nickName }),
      status: 'playing',
      turnStartTime: now,
      updatedAt: now
    }
  });

  room.players.push({ openid, side: 'white', nickName });
  room.status = 'playing';
  return { code: 0, gameId: room._id, room };
};
