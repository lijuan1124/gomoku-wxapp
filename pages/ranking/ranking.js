// pages/ranking/ranking.js
Page({
  data: { rankings: [], totalStats: {} },

  onShow() { this.render(); },

  render() {
    const myName = (getApp().globalData.nickName) || (wx.getStorageSync('gomoku_nickname')) || '我';
    const allGames = wx.getStorageSync('gomoku_games') || [];
    
    const playerStats = {};

    for (const g of allGames) {
      const p1 = g.player1 || '未知';
      const p2 = g.player2 || '未知';
      const winner = g.winner;

      if (!playerStats[p1]) playerStats[p1] = { wins: 0, losses: 0, draws: 0 };
      if (!playerStats[p2]) playerStats[p2] = { wins: 0, losses: 0, draws: 0 };

      if (winner === 'draw') {
        playerStats[p1].draws++;
        playerStats[p2].draws++;
      } else if (winner === p1) {
        playerStats[p1].wins++;
        playerStats[p2].losses++;
      } else if (winner === p2) {
        playerStats[p2].wins++;
        playerStats[p1].losses++;
      }
    }

    const entries = [];
    for (const [name, s] of Object.entries(playerStats)) {
      const total = s.wins + s.losses;
      const wr = total > 0 ? s.wins / total : 0;
      entries.push({
        name, isMe: name === myName,
        wins: s.wins, losses: s.losses, draws: s.draws,
        winRate: wr, total: s.wins + s.losses + s.draws
      });
    }

    entries.sort((a, b) => b.winRate - a.winRate);

    const rankings = entries.map((r, i) => {
      const pct = Math.round(r.winRate * 100);
      let rankClass = '';
      if (i === 0) rankClass = 'top1';
      else if (i === 1) rankClass = 'top2';
      else if (i === 2) rankClass = 'top3';
      let wrClass = '';
      if (pct < 33) wrClass = 'low';
      else if (pct < 67) wrClass = 'mid';
      return { ...r, pct, rankClass, wrClass, index: i };
    });

    const myStats = playerStats[myName] || { wins: 0, losses: 0, draws: 0 };
    const totalTotal = myStats.wins + myStats.losses;
    const totalWinRate = totalTotal > 0 ? Math.round((myStats.wins / totalTotal) * 100) : 0;

    this.setData({ rankings, totalStats: {
      wins: myStats.wins, losses: myStats.losses, draws: myStats.draws,
      total: myStats.wins + myStats.losses + myStats.draws, winRate: totalWinRate
    }, myName });
  }
});