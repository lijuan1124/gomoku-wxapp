// pages/history/history.js
Page({
  data: {
    total: 0, wins: 0, losses: 0, draws: 0, winRate: 0,
    ringColor: '#07C160',
    opponentGroups: []
  },

  onShow() {
    this.render();
  },

  render() {
    const myName = (getApp().globalData.nickName) || (wx.getStorageSync('gomoku_nickname')) || '我';
    const allGames = wx.getStorageSync('gomoku_games') || [];
    const total = allGames.length;
    if (total === 0) {
      this.setData({ total: 0 });
      return;
    }

    const wins = allGames.filter(g => g.winner === myName).length;
    const losses = allGames.filter(g => g.winner !== myName && g.winner !== 'draw').length;
    const draws = allGames.filter(g => g.winner === 'draw').length;
    const nonDraw = wins + losses;
    const winRate = nonDraw > 0 ? Math.round(wins / nonDraw * 100) : 0;
    const ringColor = winRate >= 67 ? '#07C160' : winRate >= 33 ? '#EF9F27' : '#D84644';

    const map = {};
    for (const g of allGames) {
      const opp = g.player1 === myName ? g.player2 : g.player1;
      if (!map[opp]) map[opp] = [];
      map[opp].push(g);
    }

    const oppOrder = Object.keys(map).sort((a, b) => {
      const la = map[a][map[a].length - 1].id;
      const lb = map[b][map[b].length - 1].id;
      return lb - la;
    });

    const opponentGroups = oppOrder.map(opp => {
      const games = map[opp];
      const myWins = games.filter(g => g.winner === myName).length;
      const myLosses = games.filter(g => g.winner === opp).length;
      const myWinRate = (myWins + myLosses) > 0 ? Math.round(myWins / (myWins + myLosses) * 100) : 0;
      let wrClass = '';
      if (myWinRate < 33) wrClass = 'low';
      else if (myWinRate < 67) wrClass = 'mid';

      const reversed = [...games].reverse();
      const gameList = reversed.map(g => {
        const iWin = g.winner === myName;
        const iLose = g.winner === opp;
        const isDraw = g.winner === 'draw';
        let resultClass, resultIcon;
        if (isDraw) { resultClass = 'draw'; resultIcon = '平'; }
        else if (iWin) { resultClass = 'win'; resultIcon = '胜'; }
        else { resultClass = 'lose'; resultIcon = '负'; }

        const parts = [];
        parts.push('黑' + g.blackStones + '子 / 白' + g.whiteStones + '子');
        if (g.p1Revoked || g.p2Revoked) {
          const r = [];
          if (g.p1Revoked) r.push(myName + '悔棋');
          if (g.p2Revoked) r.push(opp + '悔棋');
          parts.push(r.join('、'));
        }
        if (g.endedBy) {
          parts.push((g.endedBy === myName ? myName : opp) + '主动结束');
        }
        return { id: g.id, date: g.date, resultClass, resultIcon, detail: parts.join(' | ') };
      });

      return { oppName: opp, myWins, myLosses, games: gameList, winRate: myWinRate, wrClass };
    });

    this.setData({ total, wins, losses, draws, winRate, ringColor, opponentGroups });
  }
});