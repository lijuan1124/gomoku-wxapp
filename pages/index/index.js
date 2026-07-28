const BOARD_SIZE = 15;

let CELL_SIZE = 36, PADDING = 40, CANVAS_SIZE = 0, STONE_RADIUS = 11;

Page({
  data: {
    // 房间
    roomMode: '',        // '' | 'create' | 'join' | 'game'
    roomCode: '',
    gameId: '',
    mySide: '',          // 'black' | 'white'
    undoNum: 1,
    joinCode: '',
    roomWaiting: false,

    // 游戏
    opponentName: '等待中...',
    myName: '',
    currentPlayer: 'black',
    gameOver: false,
    maxUndo: 0,
    p1UndoLeft: 0,
    p2UndoLeft: 0,
    undoDisabled: true,
    endDisabled: true,
    undoBtnShow: true,
    timer: 60,
    timerRunning: false,

    // 弹窗
    showUndoModal: false,
    showEndModal: false,
    showGameOver: false,
    showResultModal: false,
    resultTitle: '',
    resultDesc: '',
    gameOverTitle: '',
    gameOverDesc: '',
    undoTargetName: '',
    undoRequester: '',
    undoPending: false,   // 有对方发起的悔棋请求待确认
    undoAlert: '',

    // Canvas
    canvasStyle: '',
  },

  gameState: {
    board: [],
    currentPlayer: 'black',
    moves: [],
    gameOver: false,
    winner: null,
    winningStones: [],
    p1UndoCount: 0,
    p2UndoCount: 0,
    maxUndoPerPlayer: 1
  },

  ctx: null, canvasNode: null, dpr: 1, canvasRect: null, canvasInited: false,
  _movePending: false,
  roomWatcher: null,
  _watchTimer: null,    // 轮询兜底
  _undoModalLock: false, // 加固悔棋弹窗锁，初始化
  _lastMoveCount: -1, // 记录上一次的落子数量
  _lastRoomChange: 0,
  _gameOverShown: false,
  _initRetried: false,

  onLoad() {
    const name = getApp().globalData.nickName || wx.getStorageSync('gomoku_nickname') || '';
    this.setData({ myName: name });
  },
  onShow() {
    // 切回页面，只要是游戏模式强制刷新棋盘
    if (this.data.roomMode === 'game') {
      if (this.canvasInited && this.ctx) {
        this.drawBoard();
      } else {
        this.canvasInited = false;
        this.canvasInited = false; this._cr = 0; wx.nextTick(() => this.initCanvas());
      }
    }
    if (this.data.roomMode === '' && !this.data.myName) {
      this.setData({ myName: getApp().globalData.nickName || '棋友' });
    }
  },

  onUnload() { this.stopWatching(); this._stopTimer(); },

  // =========== Canvas ===========

  initCanvas() {
    const that = this;
    if (!this._cr) this._cr = 0;

    const sys = wx.getSystemInfoSync();
    const dpr = sys.pixelRatio;
    const fs = Math.min(sys.windowWidth - 32, 390);

    wx.createSelectorQuery().in(this)
      .select('#boardCanvas')
      .fields({ node: true, size: true })
      .exec(res => {
        if (!res || !res[0] || !res[0].node) {
          that.canvasInited = false;
          that._cr++;
          if (that._cr < 50) setTimeout(() => that.initCanvas(), 100);
          return;
        }
        that._cr = 0;
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        CANVAS_SIZE = Math.floor(fs);
        CELL_SIZE = (CANVAS_SIZE - 80) / 14;
        STONE_RADIUS = Math.max(6, Math.floor(CELL_SIZE / 2) - 1);
        canvas.width = CANVAS_SIZE * dpr;
        canvas.height = CANVAS_SIZE * dpr;
        ctx.scale(dpr, dpr);
        that.ctx = ctx; that.canvasNode = canvas; that.dpr = dpr;
        that.canvasRect = { left: 0, top: 0, width: CANVAS_SIZE, height: CANVAS_SIZE };
        that.canvasInited = true;
        that._lastFP = null;
        that.setData({ canvasStyle: 'width:' + CANVAS_SIZE + 'px;height:' + CANVAS_SIZE + 'px' });
        that.drawBoard();
      });
  },

  // 确保画布可用，不可用就重新初始化
  ensureCanvas() {
    if (!this.canvasInited || !this.ctx) {
      this.canvasInited = false; this._cr = 0; this.initCanvas();
      return;
    }
    const that = this;
    wx.createSelectorQuery().in(this).select('#boardCanvas').fields({ rect: true }).exec(res => {
      if (res && res[0]) that.canvasRect = { left: res[0].left || 0, top: res[0].top || 0, width: res[0].width || CANVAS_SIZE, height: res[0].height || CANVAS_SIZE };
      that.drawBoard();
    });
  },

  drawBoard() {
    const ctx = this.ctx;
    if (!ctx) { this.canvasInited = false; this._cr = 0; this.initCanvas(); return; }
    const gs = this.gameState;
    const fp = JSON.stringify(gs.board) + '|' + gs.currentPlayer + '|' + gs.moves.length + '|' + (gs.gameOver ? '1' : '0') + '|' + (this._previewStone ? this._previewStone.row + ',' + this._previewStone.col : '');
    if (fp === this._lastFP) return;
    this._lastFP = fp;

    const size = CANVAS_SIZE;
    // 棋盘底色填充
    ctx.fillStyle = '#DEB887';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#8B7355'; ctx.lineWidth = 1;
    const ep = PADDING + CELL_SIZE * 14;
    for (let i = 0; i < 15; i++) {
      const p = PADDING + i * CELL_SIZE;
      ctx.beginPath(); ctx.moveTo(PADDING, p); ctx.lineTo(ep, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, PADDING); ctx.lineTo(p, ep); ctx.stroke();
    }
    // 天元星位点
    const sr = Math.max(2, Math.floor(CELL_SIZE / 6));
    ctx.fillStyle = '#8B7355';
    [[3,3],[3,7],[3,11],[7,3],[7,7],[7,11],[11,3],[11,7],[11,11]].forEach(([r,c]) => {
      ctx.beginPath(); ctx.arc(PADDING + c * CELL_SIZE, PADDING + r * CELL_SIZE, sr, 0, Math.PI * 2); ctx.fill();
    });
    // 绘制所有棋子
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) if (gs.board[r][c]) this._drawStone(r, c, gs.board[r][c]);
    // 绘制预览棋子（优化样式）
    if (this._previewStone) {
      const { row, col } = this._previewStone;
      const x = PADDING + col * CELL_SIZE, y = PADDING + row * CELL_SIZE;
      const isBlack = this.data.mySide === 'black';
      const strokeColor = isBlack ? '#000' : '#fff';
      
      ctx.beginPath();
      ctx.arc(x, y, STONE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = isBlack ? 'rgba(0, 0, 0, 0.35)' : 'rgba(255, 255, 255, 0.7)';
      ctx.fill();
      
      ctx.beginPath();
      ctx.arc(x, y, STONE_RADIUS, 0, Math.PI * 2);
      ctx.setLineDash([4, 2]);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 最后一步红点标记
    if (gs.moves.length > 0 && !gs.gameOver) {
      const l = gs.moves[gs.moves.length - 1];
      ctx.fillStyle = '#D84644';
      ctx.beginPath(); ctx.arc(PADDING + l.col * CELL_SIZE, PADDING + l.row * CELL_SIZE, Math.max(3, Math.floor(STONE_RADIUS / 3)), 0, Math.PI * 2); ctx.fill();
    }
    // 胜利连线
    if (gs.winningStones && gs.winningStones.length > 0) {
      ctx.strokeStyle = '#D84644'; ctx.lineWidth = 3;
      const f = gs.winningStones[0], l = gs.winningStones[gs.winningStones.length - 1];
      ctx.beginPath(); ctx.moveTo(PADDING + f.col * CELL_SIZE, PADDING + f.row * CELL_SIZE);
      ctx.lineTo(PADDING + l.col * CELL_SIZE, PADDING + l.row * CELL_SIZE); ctx.stroke();
    }
  },

  _drawStone(row, col, player) {
    const ctx = this.ctx, x = PADDING + col * CELL_SIZE, y = PADDING + row * CELL_SIZE;
    const o = Math.max(2, Math.floor(STONE_RADIUS / 4));
    const g = ctx.createRadialGradient(x - o, y - o, 1, x, y, STONE_RADIUS);
    if (player === 'black') { g.addColorStop(0, '#555'); g.addColorStop(1, '#111'); }
    else { g.addColorStop(0, '#fff'); g.addColorStop(1, '#ccc'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, STONE_RADIUS, 0, Math.PI * 2); ctx.fill();
    if (player === 'white') { ctx.strokeStyle = '#bbb'; ctx.lineWidth = 1; ctx.stroke(); }
  },

  // =========== 房间逻辑 ===========
  onCreateRoom() {
    const name = getApp().globalData.nickName || wx.getStorageSync('gomoku_nickname') || '';
    this.setData({ roomMode: 'create', roomCode: '', roomWaiting: false, myName: name });
    if (!name) {
      wx.showToast({ title: '请先设置昵称', icon: 'none' });
    }
  },

  onCopyRoomCode() {
    wx.setClipboardData({
      data: this.data.roomCode,
      success: () => wx.showToast({ title: '已复制，发给对方', icon: 'none' })
    });
  },

  onJoinRoom() {
    this.setData({ roomMode: 'join', joinCode: '', myName: getApp().globalData.nickName || '' });
  },

  onEditNickname() {
    const that = this;
    wx.showModal({
      title: '修改昵称',
      editable: true,
      placeholderText: '输入新昵称',
      content: '',
      success: res => {
        if (res.confirm && res.content && res.content.trim()) {
          const name = res.content.trim().slice(0, 12);
          wx.setStorageSync('gomoku_nickname', name);
          getApp().globalData.nickName = name;
          that.setData({ myName: name });
        }
      }
    });
  },

  onBack() {
    this.setData({ roomMode: '', roomCode: '', gameId: '', mySide: '', opponentName: '' });
    this.stopWatching();
    this._undoModalLock = false;
    // 清除画布，避免首页显示旧棋盘
    this.canvasInited = false;
    this.ctx = null;
    this._lastFP = null;
    wx.showTabBar({ animation: false });
  },

  onJoinCodeInput(e) { this.setData({ joinCode: e.detail.value.toUpperCase() }); },

  onUndoNumMinus() {
    if (this.data.undoNum > 0) this.setData({ undoNum: this.data.undoNum - 1 });
  },

  onUndoNumPlus() {
    if (this.data.undoNum < 3) this.setData({ undoNum: this.data.undoNum + 1 });
  },

  // 确认创建房间
  onConfirmCreate() {
    const that = this;
    const myName = getApp().globalData.nickName || '我';
    wx.showLoading({ title: '创建中...' });
    wx.cloud.callFunction({
      name: 'createGame',
      data: { maxUndo: Math.max(0, Math.min(3, this.data.undoNum)), nickName: myName },
      success: res => {
        wx.hideLoading();
        if (res.result.code !== 0) { wx.showToast({ title: res.result.msg || '创建失败', icon: 'none' }); return; }
        const { gameId, roomCode } = res.result;
        that.setData({ roomCode, gameId, mySide: 'black', roomWaiting: true, maxUndo: that.data.undoNum, myName });
        that._initFromRoom(res.result.room);
        that.startWatching();
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '请先部署云函数', icon: 'none' });
      }
    });
  },

  // 确认加入房间【重点修复：加入后强制初始化画布】
  onConfirmJoin() {
    const code = this.data.joinCode;
    if (!code) return;
    const that = this;
    const myName = getApp().globalData.nickName || '我';
    wx.showLoading({ title: '加入中...' });
    wx.cloud.callFunction({
      name: 'joinRoom',
      data: { roomCode: code, nickName: myName },
      success: res => {
        wx.hideLoading();
        if (res.result.code !== 0) { wx.showToast({ title: res.result.msg || '加入失败', icon: 'none', duration: 3000 }); return; }
        const room = res.result.room;
        const selfPlayer = room.players.find(p => p.openid === getApp().globalData.openid);
        const mySide = selfPlayer.side;
        that.setData({
          gameId: res.result.gameId,
          mySide: mySide,
          roomMode: 'game',
          roomWaiting: false,
          maxUndo: room.maxUndo,
          myName
        });
        wx.hideTabBar({ animation: false });
        that._initFromRoom(room);
        that.startWatching();
      },
      fail: err => {
        wx.hideLoading();
        wx.showModal({ title: '加入失败', content: err.errMsg || '请先部署云函数', showCancel: false });
      }
    });
  },

  // 初始化房间数据
  _initFromRoom(room) {
    this._lastFP = null;
    this.gameState.board = room.board;
    this.gameState.currentPlayer = room.currentPlayer;
    this.gameState.moves = room.moves || [];
    this.gameState.gameOver = room.status === 'ended';
    this.gameState.winner = room.winner;
    this.gameState.winningStones = room.winningStones || [];
    this.gameState.p1UndoCount = room.p1UndoCount || 0;
    this.gameState.p2UndoCount = room.p2UndoCount || 0;
    this.gameState.maxUndoPerPlayer = room.maxUndo != null ? room.maxUndo : 1;

    const oppPlayer = room.players.find(p => p.side !== this.data.mySide);
    const oppName = oppPlayer && oppPlayer.nickName ? oppPlayer.nickName : '对手';
    this.setData({ opponentName: room.status === 'waiting' ? '等待对手...' : oppName });

    this.refreshUI();
    if (this.data.roomMode === 'game') {
      this.canvasInited = false;
      this.ctx = null;
      this.canvasNode = null;
      this._cr = 0;
      setTimeout(() => {
        this.initCanvas();
      }, 300);
    }
  },

  // =========== 房间轮询监听 ===========
  startWatching() {
    this.stopWatching();
    if (!this.data.gameId) return;
    this._pollRoom();
  },

  stopWatching() {
    if (this._watchTimer) { clearInterval(this._watchTimer); this._watchTimer = null; }
    if (this.roomWatcher) { try { this.roomWatcher.close(); } catch (e) {} this.roomWatcher = null; }
    this._stopTimer();
  },

  _pollRoom() {
    if (this._watchTimer) return;
    const that = this;
    this._watchTimer = setInterval(() => {
      if (!that.data.gameId) { clearInterval(that._watchTimer); that._watchTimer = null; return; }
      wx.cloud.database().collection('rooms').doc(that.data.gameId).get().then(res => {
        that._onRoomChange({ docs: [res.data] });
      }).catch(() => {});
    }, 500);
  },

  _onRoomChange(snapshot) {
    if (!snapshot || !snapshot.docs || !snapshot.docs.length) return;
    const now = Date.now();
    if (now - (this._lastRoomChange || 0) < 200) {
      this._lastRoomChange = now;
      return;
    }
    this._lastRoomChange = now;
    const room = snapshot.docs[0];
    const that = this;

    // 对手加入房间，切换对战模式【重点修复：对手进来后强制初始化画布】
    if (room.status === 'playing' && this.data.roomWaiting) {
      const selfPlayer = room.players.find(p => p.openid === getApp().globalData.openid);
      const mySide = selfPlayer.side;
      const oppPlayer = room.players.find(p => p.side !== mySide);
      const oppName = oppPlayer && oppPlayer.nickName ? oppPlayer.nickName : '对手';
      this.setData({
        roomMode: 'game',
        roomWaiting: false,
        mySide: mySide,
        opponentName: oppName
      });
      wx.hideTabBar({ animation: false });
      that.canvasInited = false;
      that.ctx = null;
      that.canvasNode = null;
      that._cr = 0;
      setTimeout(() => {
        that.initCanvas();
      }, 300);
    }

    // 悔棋请求弹窗防重复锁
    if (room.undoRequested && room.undoRequested.by !== this.data.mySide) {
      if (!this._undoModalLock) {
        this._undoModalLock = true;
        const requester = room.players.find(p => p.side === room.undoRequested.by);
        const name = (requester && requester.nickName) || '对手';
        wx.showModal({
          title: '悔棋请求',
          content: name + ' 提出悔棋，需要你确认',
          confirmText: '同意',
          cancelText: '拒绝',
          success: res => {
            if (res.confirm) {
              wx.cloud.callFunction({
                name: 'requestUndo',
                data: { gameId: that.data.gameId, action: 'confirm' },
                success: r => {
                  if (r.result.code !== 0) { wx.showToast({ title: r.result.msg, icon: 'none' }); return; }
                  that._onRoomChange({ docs: [r.result.room] });
                },
                complete: () => {
                  that._undoModalLock = false;
                }
              });
            } else {
              wx.cloud.callFunction({
                name: 'requestUndo',
                data: { gameId: that.data.gameId, action: 'reject' },
                complete: () => {
                  that._undoModalLock = false;
                }
              });
            }
          },
          fail: () => {
            that._undoModalLock = false;
          }
        });
      }
    }
    if (!room.undoRequested) {
      this._undoModalLock = false;
    }

    // 再来一局邀请弹窗
    if (room.rematchRequested && room.rematchRequested.by !== this.data.mySide) {
      const requester = room.players.find(p => p.side === room.rematchRequested.by);
      this.setData({ showRematchModal: true, rematchRequester: (requester && requester.nickName) || '对方' });
    }
    if (!room.rematchRequested) {
      this.setData({ showRematchModal: false });
    }

    // 回合计时器 - 双方同步显示
    const isMyTurn = room.currentPlayer === this.data.mySide;
    this.setData({ isMyTurn: isMyTurn });
    
    if (room.status === 'playing') {
      this._startTimerLogic(room);
    } else {
      this._stopTimer();
    }

    // 棋盘数据更新
    const gs = this.gameState;
    const remoteMovesLen = (room.moves || []).length;
    const localMovesLen = gs.moves.length;
    if (this._movePending && remoteMovesLen < localMovesLen) {
      return;
    }

    const changed = JSON.stringify(gs.board) !== JSON.stringify(room.board)
      || gs.currentPlayer !== room.currentPlayer
      || localMovesLen !== remoteMovesLen
      || gs.gameOver !== (room.status === 'ended')
      || (room.undoRequested ? JSON.stringify(gs.undoRequested) !== JSON.stringify(room.undoRequested) : !!gs.undoRequested);

    if (changed) {
      const wasEnded = gs.gameOver;
      gs.board = room.board;
      gs.currentPlayer = room.currentPlayer;
      gs.moves = room.moves || [];
      gs.gameOver = room.status === 'ended';
      gs.winner = room.winner;
      gs.winningStones = room.winningStones || [];
      gs.p1UndoCount = room.p1UndoCount || 0;
      gs.p2UndoCount = room.p2UndoCount || 0;
      gs.maxUndoPerPlayer = room.maxUndo != null ? room.maxUndo : 1;

      this._previewStone = null;

      if (wasEnded && !gs.gameOver && room.status === 'playing') {
        this._startNewGame(room);
        return;
      }

      this.refreshUI();

      if (gs.gameOver && !this._gameOverShown) {
        this._gameOverShown = true;
        this._recordLocal(room);

        const myName = this.data.myName || '我';
        const oppName = this.data.opponentName || '对手';
        const mySide = this.data.mySide;

        if (room.endedBy) {
          // 主动结束或超时 → toast + 回主页
          const endedByMe = room.players.find(p => p.openid === room.endedBy)?.side === mySide;
          const msg = endedByMe
            ? myName + '主动结束，' + oppName + '胜利'
            : oppName + '超时，' + myName + '胜利';
          wx.showToast({ title: msg, icon: 'none', duration: 2000 });
          setTimeout(() => {
            this.canvasInited = false; this.ctx = null; this._lastFP = null;
            this.setData({ roomMode: '', gameId: '', mySide: '', roomCode: '', opponentName: '' });
            this.stopWatching();
            wx.showTabBar({ animation: false });
          }, 2000);
        } else {
          // 正常获胜/平局 → 弹窗选择再来一局或回主页
          let title = '', desc = '';
          if (gs.winner === mySide) {
            title = '你赢了！';
          } else if (gs.winner && gs.winner !== 'draw') {
            title = oppName + ' 获胜';
          } else {
            title = '平局';
          }
          this.setData({ showResultModal: true, resultTitle: title, resultDesc: desc });
        }
      }
      if (!gs.gameOver) this._gameOverShown = false;
    }
  },

  // =========== 落子触摸逻辑 ===========
  onBoardTouch(e) {
    if (this.gameState.gameOver || this.data.roomMode !== 'game') return;
    if (this._movePending) return;
    const touch = e.touches[0]; if (!touch) return;

    const that = this;
    wx.createSelectorQuery().in(this).select('#boardCanvas').fields({ rect: true }).exec(res => {
      if (!res || !res[0]) return;
      const rect = res[0];
      if (!rect.left && rect.left !== 0) return;
      const relX = (touch.pageX || touch.x || 0) - rect.left;
      const relY = (touch.pageY || touch.y || 0) - rect.top;

      const col = Math.round((relX - PADDING) / CELL_SIZE);
      const row = Math.round((relY - PADDING) / CELL_SIZE);
      if (col < 0 || col >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) return;
      const cx = PADDING + col * CELL_SIZE, cy = PADDING + row * CELL_SIZE;
      if (Math.sqrt((relX - cx) ** 2 + (relY - cy) ** 2) > STONE_RADIUS + 4) return;
      if (that.gameState.board[row][col] !== null) return;
      if (that.gameState.currentPlayer !== that.data.mySide) {
        wx.showToast({ title: '还没轮到你', icon: 'none' }); return;
      }

      if (that._previewStone && that._previewStone.row === row && that._previewStone.col === col) {
        that._previewStone = null;
        that._doPlaceStoneDirect(row, col);
      } else {
        that._previewStone = { row, col };
        that.drawBoard();
      }
    });
  },

  _doPlaceStone(touch) {
    const that = this;
    wx.createSelectorQuery().in(this).select('#boardCanvas').fields({ rect: true }).exec(res => {
      if (!res || !res[0]) return;
      const rect = res[0];
      if (!rect.left && rect.left !== 0) return;
      const relX = (touch.pageX || touch.x || 0) - rect.left;
      const relY = (touch.pageY || touch.y || 0) - rect.top;

      const col = Math.round((relX - PADDING) / CELL_SIZE);
      const row = Math.round((relY - PADDING) / CELL_SIZE);
      if (col < 0 || col >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) return;
      const cx = PADDING + col * CELL_SIZE, cy = PADDING + row * CELL_SIZE;
      if (Math.sqrt((relX - cx) ** 2 + (relY - cy) ** 2) > STONE_RADIUS + 4) return;
      that._doPlaceStoneDirect(row, col);
    });
  },

  _doPlaceStoneDirect(row, col) {
    const that = this;
    if (that.gameState.board[row][col] !== null) return;
    if (that.gameState.currentPlayer !== that.data.mySide) {
      wx.showToast({ title: '还没轮到你', icon: 'none' }); return;
    }

    that._movePending = true;
    const savedBoard = JSON.parse(JSON.stringify(that.gameState.board));
    const savedPlayer = that.gameState.currentPlayer;
    const savedMoves = that.gameState.moves.slice();

    that.gameState.board[row][col] = that.gameState.currentPlayer;
    that.gameState.moves.push({ row, col, player: that.gameState.currentPlayer });
    that.gameState.currentPlayer = that.gameState.currentPlayer === 'black' ? 'white' : 'black';
    that.refreshUI();

    wx.cloud.callFunction({
      name: 'makeMove',
      data: { gameId: that.data.gameId, row, col },
      success: res => {
        that._movePending = false;
        if (res.result.code !== 0) {
          that.gameState.board = savedBoard;
          that.gameState.currentPlayer = savedPlayer;
          that.gameState.moves = savedMoves;
          that.refreshUI();
          wx.showToast({ title: res.result.msg, icon: 'none' });
        }
      },
      fail: () => {
        that._movePending = false;
        that.gameState.board = savedBoard;
        that.gameState.currentPlayer = savedPlayer;
        that.gameState.moves = savedMoves;
        that.refreshUI();
        wx.showToast({ title: '网络错误', icon: 'none' });
      }
    });
  },

  // =========== 悔棋按钮逻辑 ===========
  onUndo() {
    const gs = this.gameState;
    if (gs.gameOver || gs.moves.length === 0) return;
    const myUndo = this.data.mySide === 'black' ? gs.p1UndoCount : gs.p2UndoCount;
    if (myUndo >= gs.maxUndoPerPlayer) return;
    if (!this.data.gameId) { wx.showToast({ title: '房间状态异常', icon: 'none' }); return; }

    const that = this;
    wx.cloud.callFunction({
      name: 'requestUndo',
      data: { gameId: that.data.gameId, action: 'request' },
      success: res => {
        if (res.result.code !== 0) { wx.showToast({ title: res.result.msg, icon: 'none', duration: 2500 }); return; }
        wx.showToast({ title: '已发送悔棋请求', icon: 'none' });
      },
      fail: err => {
        console.error('[onUndo] fail:', err);
        wx.showModal({ title: '悔棋失败', content: (err && err.errMsg) || '网络错误，请重试', showCancel: false });
      }
    });
  },

  onUndoConfirm() {
    this.setData({ showUndoModal: false });
    const that = this;
    wx.cloud.callFunction({
      name: 'requestUndo',
      data: { gameId: that.data.gameId, action: 'confirm' },
      success: res => {
        if (res.result.code !== 0) { wx.showToast({ title: res.result.msg, icon: 'none' }); return; }
        that._onRoomChange({ docs: [res.result.room] });
      }
    });
  },

  onUndoReject() {
    this.setData({ showUndoModal: false });
    wx.cloud.callFunction({
      name: 'requestUndo',
      data: { gameId: this.data.gameId, action: 'reject' }
    });
  },

  // =========== 计时器工具 ===========
  _startTimer() {
    this._stopTimer();
    this.setData({ timer: 60, timerRunning: true });
    const that = this;
    this._timerInterval = setInterval(() => {
      if (that.data.timer <= 1) {
        that._stopTimer();
        wx.cloud.callFunction({
          name: 'endGame',
          data: { gameId: that.data.gameId, endType: 'timeout' },
          success: res => {
            if (res.result.code === 0) that._onRoomChange({ docs: [res.result.room] });
          }
        });
      } else {
        that.setData({ timer: that.data.timer - 1 });
      }
    }, 1000);
  },

  _stopTimer() {
    if (this._timerInterval) { clearInterval(this._timerInterval); this._timerInterval = null; }
    if (this.data.timerRunning) this.setData({ timerRunning: false });
  },

  _startTimerLogic(room) {
    const isMyTurn = room.currentPlayer === this.data.mySide;
    const moveCount = (room.moves || []).length;
    
    if (this._lastMoveCount !== moveCount) {
      this._lastMoveCount = moveCount;
      this._stopTimer();
      this.setData({ timer: 60, timerRunning: true });
      
      const that = this;
      this._timerInterval = setInterval(() => {
        that.setData({ timer: that.data.timer - 1 });
        
        if (that.data.timer <= 0) {
          that._stopTimer();
          if (isMyTurn) {
            wx.cloud.callFunction({
              name: 'endGame',
              data: { gameId: that.data.gameId, endType: 'timeout' },
              success: res => {
                if (res.result.code === 0) that._onRoomChange({ docs: [res.result.room] });
              }
            });
          }
        }
      }, 1000);
    } else if (!this._timerInterval) {
      this.setData({ timerRunning: true });
      
      const that = this;
      this._timerInterval = setInterval(() => {
        that.setData({ timer: that.data.timer - 1 });
        
        if (that.data.timer <= 0) {
          that._stopTimer();
          if (isMyTurn) {
            wx.cloud.callFunction({
              name: 'endGame',
              data: { gameId: that.data.gameId, endType: 'timeout' },
              success: res => {
                if (res.result.code === 0) that._onRoomChange({ docs: [res.result.room] });
              }
            });
          }
        }
      }, 1000);
    }
  },

  // =========== 再来一局 ===========
  onRematch() {
    const that = this;
    wx.cloud.callFunction({
      name: 'requestUndo',
      data: { gameId: that.data.gameId, action: 'requestRematch' },
      success: res => {
        if (res.result.code !== 0) { wx.showToast({ title: res.result.msg, icon: 'none' }); return; }
        wx.showToast({ title: '已发送再来一局邀请', icon: 'none' });
      }
    });
  },

  onRematchConfirm() {
    this.setData({ showRematchModal: false });
    const that = this;
    wx.cloud.callFunction({
      name: 'requestUndo',
      data: { gameId: that.data.gameId, action: 'confirmRematch' },
      success: res => {
        if (res.result.code !== 0) { wx.showToast({ title: res.result.msg, icon: 'none' }); return; }
        that._startNewGame(res.result.room);
      }
    });
  },

  onRematchReject() {
    this.setData({ showRematchModal: false });
    wx.cloud.callFunction({
      name: 'requestUndo',
      data: { gameId: this.data.gameId, action: 'rejectRematch' }
    });
  },

  _startNewGame(room) {
    this.setData({ showGameOver: false, showRematchModal: false, showResultModal: false });
    this._lastFP = null;
    const selfPlayer = room.players.find(p => p.openid === getApp().globalData.openid);
    const myNewSide = selfPlayer.side || 'black';
    const oppPlayer = room.players.find(p => p.side !== myNewSide);
    const oppName = oppPlayer && oppPlayer.nickName ? oppPlayer.nickName : '对手';
    this.setData({ mySide: myNewSide, opponentName: oppName });
    this._stopTimer();
    this._initFromRoom(room);
    this._gameOverShown = false;
  },

  // =========== 结束对局 ===========
  onEnd() {
    if (this.gameState.gameOver || this.data.roomMode !== 'game') return;
    this.setData({ showEndModal: true });
  },

  onEndConfirm() {
    this.setData({ showEndModal: false });
    const that = this;
    wx.cloud.callFunction({
      name: 'endGame',
      data: { gameId: that.data.gameId, endType: 'surrender' },
      success: res => {
        if (res.result.code !== 0) return;
        that._onRoomChange({ docs: [res.result.room] });
      }
    });
  },

  onEndReject() { this.setData({ showEndModal: false }); },

  // =========== 结算弹窗与本地存储 ===========
  showGameOverModal() {
    const gs = this.gameState;
    const blackStones = gs.moves.filter(m => m.player === 'black').length;
    const whiteStones = gs.moves.filter(m => m.player === 'white').length;
    let title, desc;
    if (gs.winner === this.data.mySide) { title = '你赢了！'; desc = '黑子' + blackStones + '颗 vs 白子' + whiteStones + '颗'; }
    else if (gs.winner && gs.winner !== 'draw') { title = '对手赢了'; desc = '黑子' + blackStones + '颗 vs 白子' + whiteStones + '颗'; }
    else { title = '平局'; desc = '旗鼓相当！'; }
    this.setData({ showGameOver: true, gameOverTitle: title, gameOverDesc: desc });
  },

  onResultHome() {
    this.setData({ showResultModal: false });
    this._gameOverShown = false;
    this.canvasInited = false;
    this.ctx = null;
    this._lastFP = null;
    this.setData({ roomMode: '', gameId: '', mySide: '', roomCode: '', opponentName: '' });
    this.stopWatching();
    this._stopTimer();
    wx.showTabBar({ animation: false });
  },

  onResultRematch() {
    this.setData({ showResultModal: false });
    this._gameOverShown = false;
    this.onRematch();
  },

  onGameOverClose() { this.setData({ showGameOver: false }); this.ensureCanvas(); },
  onGameOverNew() {
    this.setData({ showGameOver: false });
    this.onRematch();
  },

  _recordLocal(room) {
    const gs = this.gameState;
    const blackStones = gs.moves.filter(m => m.player === 'black').length;
    const whiteStones = gs.moves.filter(m => m.player === 'white').length;
    const blackP = (room.players.find(p => p.side === 'black') || {}).nickName || '我';
    const whiteP = (room.players.find(p => p.side === 'white') || {}).nickName || '我';
    const myName = this.data.myName || '我';
    const oppName = this.data.mySide === 'black' ? whiteP : blackP;
    const isMyWin = room.winner === this.data.mySide;
    const isDraw = room.winner === 'draw';
    const winnerName = isDraw ? 'draw' : (isMyWin ? myName : oppName);

    const myUndoCount = this.data.mySide === 'black' ? gs.p1UndoCount : gs.p2UndoCount;
    const oppUndoCount = this.data.mySide === 'black' ? gs.p2UndoCount : gs.p1UndoCount;
    
    const game = {
      id: Date.now(),
      player1: myName,
      player2: oppName,
      winner: winnerName,
      blackStones, whiteStones,
      p1UndoCount: myUndoCount,
      p2UndoCount: oppUndoCount,
      endedBy: room.endedBy === this.data.myName ? myName : (room.endedBy ? oppName : null),
      endType: room.endType || (room.endedBy ? 'surrender' : 'normal'),
      date: (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); })()
    };
    let all = wx.getStorageSync('gomoku_games') || [];
    all.push(game);
    wx.setStorageSync('gomoku_games', all);
  },

  refreshUI() {
    if (this.data.roomMode === 'game') {
      this.drawBoard();
    }
    const gs = this.gameState;
    const max = gs.maxUndoPerPlayer;
    const mySide = this.data.mySide;
    const myUndoUsed = mySide === 'black' ? gs.p1UndoCount : gs.p2UndoCount;
    const oppUndoUsed = mySide === 'black' ? gs.p2UndoCount : gs.p1UndoCount;
    const canUndo = !gs.gameOver && gs.moves.length > 0 && myUndoUsed < max && gs.currentPlayer !== mySide;
    const isMyTurn = gs.currentPlayer === mySide;

    this.setData({
      currentPlayer: gs.currentPlayer,
      gameOver: gs.gameOver,
      isMyTurn: isMyTurn,
      maxUndo: max,
      p1UndoLeft: max - (mySide === 'black' ? myUndoUsed : oppUndoUsed),
      p2UndoLeft: max - (mySide === 'black' ? oppUndoUsed : myUndoUsed),
      undoDisabled: !canUndo,
      endDisabled: !(!gs.gameOver && this.data.roomMode === 'game'),
      undoBtnShow: max > 0
    });
  }
});