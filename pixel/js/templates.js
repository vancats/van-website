/* 预设模板：字符串网格 + 调色板压缩定义（'.' = 透明）。多帧通过 edit() 在基础帧上覆盖指定行。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PixelTemplates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function edit(base, patch) {
    var rows = base.slice();
    for (var k in patch) rows[+k] = patch[k];
    return rows;
  }

  var cat = [
    '................',
    '..KK........KK..',
    '..KPK......KPK..',
    '..KKKKKKKKKKKK..',
    '..KGGGGGGGGGGK..',
    '..KKKKKKKKKKKK..',
    '..KKCCKKKKCCKK..',
    '..KKKKKKKKKKKK..',
    '..KKKKKPPKKKKK..',
    '...KKKKKKKKKK...',
    '....KKKKKKKK....',
    '...CCCCCCCCCC...',
    '..KKKKKKKKKKKK..',
    '..KKGKKKKKKGKK..',
    '..KKKK....KKKK..',
    '..KKKK....KKKK..'
  ];
  // 眼睛带高光 / 眨眼两帧
  var catOpen = edit(cat, { 5: '..KKCCKKKKCCKK..', 6: '..KKCWKKKKCWKK..' });
  var catBlink = edit(cat, { 5: '..KKKKKKKKKKKK..', 6: '..KKCCKKKKCCKK..' });

  var balloon = [
    '................',
    '.....RRRRRR.....',
    '...RRWWRRWWRR...',
    '..RRWWRRRRWWRR..',
    '..RWWTTRRTTWWR..',
    '..RWWTTRRTTWWR..',
    '..RWWTTRRTTWWR..',
    '..RRWTTRRTTWRR..',
    '...RRWTRRTWRR...',
    '....RRRRRRRR....',
    '.M...B....B.....',
    '.M....B..B......',
    '.M...BBBBBB..MM.',
    '.M...BDBBDB.MMMM',
    'MMM..BBBBBB.MMMM',
    'MMMMMMMMMMMMMMMM'
  ];

  var arcade = [
    '................',
    '......RRRR......',
    '.....RRRRRR.....',
    '.....RWRRRR.....',
    '.....RRRRRR.....',
    '......RRRR......',
    '.......SS.......',
    '.......SS.......',
    '.......SS.......',
    '..BBBBBBBBBBBB..',
    '.BPPPPPPPPPPPPB.',
    '.BPPPPPPPPPPPPB.',
    '.BPPCPPPPYPGPPB.',
    '.BPPPPPPPPPPPPB.',
    '..BBBBBBBBBBBB..',
    '...DD......DD...'
  ];

  var coffee0 = [
    '................',
    '................',
    '......S..S......',
    '.....S..S.......',
    '......S..S......',
    '................',
    '..WWWWWWWWWW....',
    '..WBBBBBBBBW....',
    '..WWWWWWWWWW.HH.',
    '..WWWWWWWWwW...H',
    '..WWWWWWWWww...H',
    '...WWWWWWWww.HH.',
    '....WWWWWwww....',
    '..PPPPPPPPPPPP..',
    '...PPPPPPPPPP...',
    '................'
  ];
  var coffee1 = edit(coffee0, {
    1: '......S..S......', 2: '.....S..S.......', 3: '......S..S......', 4: '.....S..S.......'
  });

  var rocket0 = [
    '................',
    '..*...WWWW...*..',
    '.....WWWWWW.....',
    '.....WWCCWW.....',
    '.....WCCCCW.....',
    '.....WWCCWW.....',
    '*....WWWWWW....*',
    '....RWWWWWWR....',
    '...RRWWWWWWRR...',
    '..RRRWWWWWWRRR..',
    '..RR.WWWWWW.RR..',
    '.....DDDDDD.....',
    '......OOOO......',
    '......OYYO......',
    '.......YY.......',
    '................'
  ];
  var rocket1 = edit(rocket0, {
    1: '.*....WWWW...*..', 12: '......OOOO......', 13: '.....OOYYOO.....', 14: '......OYYO......', 15: '.......OO.......'
  });

  var lucky = [
    '................',
    '...WW......WW...',
    '...WPW....WPW...',
    '...WWWWWWWWWW...',
    '...WKWWWWWWKW...',
    '...WWWWPPWWWW...',
    '....WWWWWWWW....',
    '....RRRRYYRR....',
    '...WWWWWWWWWW...',
    '...WWWWGGWWWW...',
    '...WWWWGGWWWW...',
    '...WWWWWWWWWW...',
    '...WWWWWWWWWW...',
    '...WWWW..WWWW...',
    '..WWWWW..WWWWW..',
    '................'
  ];
  var luckyUp = edit(lucky, {
    1: 'PP.WW......WW...', 2: 'WW.WPW....WPW...', 3: 'WW.WWWWWWWWWW...', 4: 'WW.WKWWWWWWKW...',
    5: 'WW.WWWWPPWWWW...', 6: '.WW.WWWWWWWW....'
  });
  var luckyDown = edit(lucky, {
    3: 'PP.WWWWWWWWWW...', 4: 'WW.WKWWWWWWKW...', 5: 'WW.WWWWPPWWWW...', 6: 'WW..WWWWWWWW....'
  });

  var templates = [
    {
      id: 'cyber-cat', name: '赛博黑猫', desc: '霓虹项圈 · 眨眼动画', size: 16, fps: 2,
      palette: { K: '#40377a', G: '#6a5cc0', P: '#ff2bd6', C: '#00f0ff', W: '#ffffff' },
      frames: [catOpen, catOpen, catOpen, catBlink]
    },
    {
      id: 'istanbul-balloon', name: '伊斯坦布尔热气球', desc: '卡帕多奇亚的清晨天际线', size: 16, fps: 4,
      palette: { R: '#ff2d55', W: '#fff1dd', T: '#19c3b4', B: '#c28a4a', D: '#7a4a1e', M: '#3a3466' },
      frames: [balloon]
    },
    {
      id: 'neon-arcade', name: '霓虹街机手柄', desc: '红色球头摇杆 + 三枚按键', size: 16, fps: 4,
      palette: { R: '#ff2d6f', W: '#ffd1e0', S: '#c9c9d9', B: '#6c4cff', P: '#2a2450', C: '#00f0ff', Y: '#ffe14d', G: '#39ff88', D: '#6c4cff' },
      frames: [arcade]
    },
    {
      id: 'pixel-coffee', name: '像素咖啡', desc: '热气袅袅的午后拿铁', size: 16, fps: 3,
      palette: { W: '#ffe9f3', w: '#e0b6cc', B: '#7a4326', H: '#ffe9f3', S: '#bcb8d8', P: '#6c4cff' },
      frames: [coffee0, coffee1]
    },
    {
      id: 'space-rocket', name: '太空火箭', desc: '尾焰闪烁，星星点灯', size: 16, fps: 6,
      palette: { R: '#ff2d6f', W: '#e8ecff', C: '#00f0ff', D: '#6c4cff', O: '#ff8a1f', Y: '#ffe14d', '*': '#ffffff' },
      frames: [rocket0, rocket1]
    },
    {
      id: 'lucky-cat', name: '招财猫', desc: '一下一下招手，好运来', size: 16, fps: 3,
      palette: { W: '#fff6e8', P: '#ff7aa8', K: '#1b1530', R: '#ff2d55', Y: '#ffd23f', G: '#ffd23f' },
      frames: [luckyUp, luckyDown]
    }
  ];

  return { templates: templates, edit: edit };
});
